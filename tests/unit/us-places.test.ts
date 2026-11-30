import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nearestPlace, searchPlaces, type PlaceRecord } from "@/lib/places";

// The nationwide list built from the 2024 Census Gazetteer by scripts/build-places.mjs.
const file = new URL("../../data/us-places.json", import.meta.url);

describe("the nationwide place and ZIP list", () => {
  it("exists", () => {
    expect(existsSync(file)).toBe(true);
  });

  const all = (): PlaceRecord[] => JSON.parse(readFileSync(file, "utf8"));

  it("covers the whole country: tens of thousands of places and ZIP codes", () => {
    const list = all();
    expect(list.filter((p) => !p.zip).length).toBeGreaterThan(25000);
    expect(list.filter((p) => p.zip).length).toBeGreaterThan(30000);
  });

  it("finds Rabib's ZIP, 94158, in San Francisco", () => {
    expect(searchPlaces(all(), "94158")[0].label).toBe("94158 (San Francisco, CA)");
  });

  it("finds ZIPs and cities anywhere in the US", () => {
    expect(searchPlaces(all(), "10001")[0].city).toBe("New York");
    expect(searchPlaces(all(), "79601")[0].city).toBe("Abilene");
    expect(searchPlaces(all(), "Austin, TX")[0].label).toBe("Austin, TX");
    expect(searchPlaces(all(), "Ashburn, VA")[0].label).toBe("Ashburn, VA");
  });

  it("asks which Fremont: it lists several states", () => {
    const states = new Set(searchPlaces(all(), "Fremont", 20).filter((p) => p.city === "Fremont").map((p) => p.state));
    expect(states.has("CA")).toBe(true);
    expect(states.has("NE")).toBe(true);
    expect(states.size).toBeGreaterThan(3);
  });

  it("names a located visitor's town anywhere, not just in the Bay Area", () => {
    expect(nearestPlace(all(), 32.45, -99.74)?.city).toBe("Abilene");
  });
});
