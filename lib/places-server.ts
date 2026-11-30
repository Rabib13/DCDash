/**
 * The places a visitor can choose, looked up on our own server so typed locations never go to an outside service.
 * Today: every Bay Area city we know. A nationwide list (US Census Gazetteer places and ZIPs) can be added as
 * data/us-places.json in the same shape, and is picked up automatically.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { PlaceRecord } from "./places";
import { CITY_CENTER } from "./sites";

let cache: PlaceRecord[] | null = null;

export function allPlaces(): PlaceRecord[] {
  if (cache) return cache;
  const bay: PlaceRecord[] = Object.entries(CITY_CENTER).map(([city, [lon, lat]]) => ({ label: `${city}, CA`, city, state: "CA", lat, lon }));
  const file = path.join(process.cwd(), "data", "us-places.json");
  let national: PlaceRecord[] = [];
  if (existsSync(file)) {
    try {
      national = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      national = [];
    }
  }
  const seen = new Set(bay.map((p) => p.label));
  cache = [...bay, ...national.filter((p) => !seen.has(p.label))];
  return cache;
}
