/** Places a visitor can pick, distances between points, and how much we know about each area. */
import { MAP_BOUNDS } from "./sites";
import type { Place, Radius } from "./profile";

export type PlaceRecord = Place;

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/** Places matching what the visitor typed: a ZIP, a city, or "City, ST". Starts-with matches first. */
export function searchPlaces(places: PlaceRecord[], query: string, limit = 8): PlaceRecord[] {
  const q = fold(query);
  if (!q) return [];
  if (/^\d{3,5}$/.test(q)) return places.filter((p) => p.zip?.startsWith(q)).slice(0, limit);
  const [cityPart, statePart] = q.split(",").map((s) => s.trim());
  const inState = (p: PlaceRecord) => !statePart || fold(p.state) === statePart;
  const cities = places.filter((p) => !p.zip && inState(p));
  const starts = cities.filter((p) => fold(p.city).startsWith(cityPart));
  const contains = cities.filter((p) => !starts.includes(p) && fold(p.city).includes(cityPart));
  if (starts.length || contains.length || cityPart.length < 4) return [...starts, ...contains].slice(0, limit);
  // Nothing matched: allow a typo or two ("Haywrd"), checked against the whole name and its start.
  const most = cityPart.length <= 5 ? 1 : 2;
  return cities
    .map((p) => {
      const name = fold(p.city);
      return { p, d: Math.min(editDistance(cityPart, name), editDistance(cityPart, name.slice(0, cityPart.length))) };
    })
    .filter(({ d }) => d <= most)
    .sort((a, b) => a.d - b.d || a.p.city.localeCompare(b.p.city))
    .slice(0, limit)
    .map(({ p }) => p);
}

/** Letters to add, drop or change to turn one string into the other. */
function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

const EARTH_MILES = 3958.8;

/** Straight-line miles between two [lat, lon] points. */
export function distanceMiles(a: [number, number], b: [number, number]): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b[0] - a[0]);
  const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_MILES * Math.asin(Math.sqrt(h));
}

/** A closed ring of [lon, lat] points `radius` miles around a point, for drawing the visitor's area on the map. */
export function circleAround(lat: number, lon: number, radius: number, steps = 64): [number, number][] {
  const d = radius / EARTH_MILES;
  const φ1 = (lat * Math.PI) / 180;
  const λ1 = (lon * Math.PI) / 180;
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const θ = ((i % steps) / steps) * 2 * Math.PI;
    const φ2 = Math.asin(Math.sin(φ1) * Math.cos(d) + Math.cos(φ1) * Math.sin(d) * Math.cos(θ));
    const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(d) * Math.cos(φ1), Math.cos(d) - Math.sin(φ1) * Math.sin(φ2));
    ring.push([(λ2 * 180) / Math.PI, (φ2 * 180) / Math.PI]);
  }
  return ring;
}

/** The known city closest to a located visitor, if one is within `maxMiles`. ZIP entries are skipped. */
export function nearestPlace(places: PlaceRecord[], lat: number, lon: number, maxMiles = 10): PlaceRecord | null {
  let best: PlaceRecord | null = null;
  let bestMiles = maxMiles;
  for (const p of places) {
    if (p.zip) continue;
    const m = distanceMiles([lat, lon], [p.lat, p.lon]);
    if (m <= bestMiles) {
      best = p;
      bestMiles = m;
    }
  }
  return best;
}

type Point = { lat: number; lon: number; state?: string };

/** Within the visitor's radius, or anywhere in their state for "whole state". */
export function withinRadius(home: Place, point: Point, radius: Radius): boolean {
  if (radius === "state") return point.state === home.state;
  return distanceMiles([home.lat, home.lon], [point.lat, point.lon]) <= radius;
}

/** Things in range, nearest first, each with its distance in miles. */
export function nearby<T extends Point>(home: Place, things: T[], radius: Radius): { item: T; miles: number }[] {
  return things
    .map((item) => ({ item, miles: distanceMiles([home.lat, home.lon], [item.lat, item.lon]) }))
    .filter(({ item, miles }) => (radius === "state" ? (item.state ?? home.state) === home.state : miles <= radius))
    .sort((a, b) => a.miles - b.miles);
}

export type Coverage = { level: "full" | "partial" | "early"; label: string; detail: string };

/** Full where we have researched sites, filings and city deals (the Bay Area today); early everywhere else. */
export function coverageFor(place: Place): Coverage {
  const [[w, s], [e, n]] = MAP_BOUNDS;
  if (place.lon >= w && place.lon <= e && place.lat >= s && place.lat <= n) {
    return { level: "full", label: "Full coverage here", detail: "Data centers, open jobs, training and city deals, each with its source." };
  }
  return {
    level: "early",
    label: "Early coverage here",
    detail:
      "We haven't researched the data centers near you yet. You can still find national training programs and the big employers' job boards. Sites and city deals are added region by region.",
  };
}
