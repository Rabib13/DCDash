/**
 * Builds data/us-places.json, the nationwide list behind "Where do you live or work?", from the US Census Bureau's
 * Gazetteer files (public domain): every incorporated place and census-designated place, and every ZIP code area.
 *
 *   node scripts/build-places.mjs <2024_Gaz_place_national.txt> <2024_Gaz_zcta_national.txt>
 *
 * The app looks places up on its own server (app/api/places), so a visitor's typed location never leaves it.
 */
import { readFileSync, writeFileSync } from "node:fs";

const SUFFIX =
  /\s+(city and borough|consolidated government|metropolitan government|unified government|urban county|municipality|borough|village|city|town|CDP|comunidad|zona urbana)(\s*\(balance\))?(\s.*)?$/i;

const rows = (text) => {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const head = lines[0].split("\t").map((h) => h.trim());
  return lines.slice(1).map((l) => Object.fromEntries(l.split("\t").map((v, i) => [head[i], v.trim()])));
};

const round = (n) => Math.round(n * 1e4) / 1e4;

/**
 * Corrections where the Census "internal point" isn't where people are. San Francisco's sits out at sea, because the
 * Farallon Islands are part of the city; left alone, ZIPs downtown would be named after Fremont.
 */
export const CENTER_FIX = { "San Francisco, CA": [37.7749, -122.4194] };

/** Each place's rough radius in km, from its land area, for naming ZIPs. Kept out of the output. */
const RADIUS_KM = new WeakMap();

/** Places as { label: "City, ST", city, state, lat, lon }; a city beats a same-named CDP, then the bigger one wins. */
export function parsePlaces(text) {
  const best = new Map();
  for (const r of rows(text)) {
    const city = r.NAME.replace(SUFFIX, "").trim();
    const state = r.USPS;
    const lat = Number(r.INTPTLAT);
    const lon = Number(r.INTPTLONG);
    if (!city || !state || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const cdp = /\bCDP$/.test(r.NAME);
    const label = `${city}, ${state}`;
    const [fixLat, fixLon] = CENTER_FIX[label] ?? [lat, lon];
    const place = { label, city, state, lat: round(fixLat), lon: round(fixLon) };
    const rank = (cdp ? 0 : 1e15) + Number(r.ALAND || 0);
    const prev = best.get(place.label);
    RADIUS_KM.set(place, Math.max(1, Math.sqrt(Number(r.ALAND || 0) / Math.PI) / 1000));
    if (!prev || rank > prev.rank) best.set(place.label, { place, rank });
  }
  return [...best.values()].map((v) => v.place);
}

/**
 * ZIP code areas, each named after the place it most likely sits in: { label: "94158 (San Francisco, CA)", ... }.
 * Distance is measured in each place's own radius, so Manhattan's 10001 is New York, not nearby (but tiny) Hoboken.
 */
export function parseZips(text, places) {
  // Bucket places by whole degree so each ZIP only compares against places nearby.
  const grid = new Map();
  const key = (lat, lon) => `${Math.floor(lat)},${Math.floor(lon)}`;
  for (const p of places) {
    const k = key(p.lat, p.lon);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(p);
  }
  const out = [];
  for (const r of rows(text)) {
    const zip = r.GEOID;
    const lat = Number(r.INTPTLAT);
    const lon = Number(r.INTPTLONG);
    if (!/^\d{5}$/.test(zip) || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    let near = null;
    let bestD = Infinity;
    for (let reach = 1; reach <= 3 && !near; reach++) {
      for (let a = -reach; a <= reach; a++)
        for (let b = -reach; b <= reach; b++)
          for (const p of grid.get(key(lat + a, lon + b)) ?? []) {
            const km = 111 * Math.sqrt((p.lat - lat) ** 2 + ((p.lon - lon) * Math.cos((lat * Math.PI) / 180)) ** 2);
            const d = km / (RADIUS_KM.get(p) ?? 1);
            if (d < bestD) {
              bestD = d;
              near = p;
            }
          }
    }
    if (!near) continue;
    out.push({ label: `${zip} (${near.city}, ${near.state})`, zip, city: near.city, state: near.state, lat: round(lat), lon: round(lon) });
  }
  return out;
}

export function buildPlaces(placesText, zipsText) {
  const places = parsePlaces(placesText);
  return [...places, ...parseZips(zipsText, places)];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [placesFile, zipsFile] = process.argv.slice(2);
  if (!placesFile || !zipsFile) {
    console.error("usage: node scripts/build-places.mjs <places.txt> <zcta.txt>");
    process.exit(1);
  }
  const all = buildPlaces(readFileSync(placesFile, "utf8"), readFileSync(zipsFile, "utf8"));
  writeFileSync(new URL("../data/us-places.json", import.meta.url), JSON.stringify(all));
  console.log(`Wrote data/us-places.json: ${all.filter((p) => !p.zip).length} places and ${all.filter((p) => p.zip).length} ZIP codes.`);
}
