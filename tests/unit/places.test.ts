import { describe, expect, it } from "vitest";
import { circleAround, coverageFor, regionFor, distanceMiles, nearby, nearestPlace, placeIndex, searchPlaces, usPlace, withinRadius, type PlaceRecord } from "@/lib/places";

const places: PlaceRecord[] = [
  { label: "Hayward, CA", city: "Hayward", state: "CA", lat: 37.668, lon: -122.081 },
  { label: "Santa Clara, CA", city: "Santa Clara", state: "CA", lat: 37.354, lon: -121.955 },
  { label: "Ashburn, VA", city: "Ashburn", state: "VA", lat: 39.044, lon: -77.487 },
  { label: "Abilene, TX", city: "Abilene", state: "TX", lat: 32.449, lon: -99.733 },
  { label: "94545 (Hayward, CA)", zip: "94545", city: "Hayward", state: "CA", lat: 37.633, lon: -122.11 },
];

describe("searchPlaces", () => {
  it("finds a city by its start, ignoring case", () => {
    expect(searchPlaces(places, "hay")[0].label).toBe("Hayward, CA");
  });

  it("narrows by state when typed as 'City, ST'", () => {
    expect(searchPlaces(places, "Ashburn, VA").map((p) => p.label)).toEqual(["Ashburn, VA"]);
    expect(searchPlaces(places, "Ashburn, CA")).toEqual([]);
  });

  it("finds a ZIP", () => {
    expect(searchPlaces(places, "94545")[0].zip).toBe("94545");
  });

  it("returns nothing for an empty query and caps the list", () => {
    expect(searchPlaces(places, "  ")).toEqual([]);
    expect(searchPlaces(places, "a", 2)).toHaveLength(2);
  });
});

describe("distance", () => {
  it("measures miles between two points", () => {
    // Hayward to Santa Clara is about 24 miles in a straight line.
    expect(Math.round(distanceMiles([37.668, -122.081], [37.354, -121.955]))).toBe(23);
  });

  it("keeps points inside the radius, or anywhere in the same state for 'whole state'", () => {
    const home = places[0];
    expect(withinRadius(home, { lat: 37.354, lon: -121.955, state: "CA" }, 15)).toBe(false);
    expect(withinRadius(home, { lat: 37.354, lon: -121.955, state: "CA" }, 30)).toBe(true);
    expect(withinRadius(home, { lat: 39.0, lon: -77.4, state: "VA" }, "state")).toBe(false);
    expect(withinRadius(home, { lat: 34.0, lon: -118.2, state: "CA" }, "state")).toBe(true);
  });

  it("sorts things by distance and keeps the ones in range", () => {
    const things = [
      { id: "far", lat: 37.354, lon: -121.955 },
      { id: "near", lat: 37.63, lon: -122.11 },
    ];
    expect(nearby(places[0], things, 30).map((t) => t.item.id)).toEqual(["near", "far"]);
    expect(nearby(places[0], things, 5).map((t) => t.item.id)).toEqual(["near"]);
  });
});

describe("circleAround", () => {
  it("draws a closed ring at the given radius around a point", () => {
    const ring = circleAround(37.668, -122.081, 15, 32);
    expect(ring).toHaveLength(33);
    expect(ring[0]).toEqual(ring[32]);
    for (const [lon, lat] of ring) expect(Math.round(distanceMiles([37.668, -122.081], [lat, lon]))).toBe(15);
  });
});

describe("coverageFor", () => {
  it("is full in the Bay Area, where we have sites, filings and city deals", () => {
    expect(coverageFor(places[0]).level).toBe("full");
  });

  it("is early elsewhere, and says plainly what that means", () => {
    const c = coverageFor(places[3]);
    expect(c.level).toBe("early");
    expect(c.label).toMatch(/early coverage/i);
    expect(c.detail).toMatch(/training/i);
  });
});

describe("nearestPlace", () => {
  it("names the city a located visitor is in, so their page says 'Hayward' and not 'Near you'", () => {
    expect(nearestPlace(places, 37.65, -122.09)?.label).toBe("Hayward, CA");
  });

  it("skips ZIP entries and gives up when nothing we know is close", () => {
    expect(nearestPlace(places, 37.633, -122.11)?.zip).toBeUndefined();
    expect(nearestPlace(places, 47.6, -122.3)).toBeNull();
  });
});

describe("searchPlaces with typos", () => {
  it("suggests the closest name when nothing starts with or contains what was typed", () => {
    expect(searchPlaces(places, "Haywrd").map((p) => p.label)).toEqual(["Hayward, CA"]);
    expect(searchPlaces(places, "santa clra")[0].label).toBe("Santa Clara, CA");
  });

  it("doesn't invent matches for something unlike any place", () => {
    expect(searchPlaces(places, "Qwxz")).toEqual([]);
  });
});

// Jobs everywhere: a job board's location text, placed on the national town list.
describe("usPlace", () => {
  const index = placeIndex([
    ...places,
    { label: "Dallas, TX", city: "Dallas", state: "TX", lat: 32.78, lon: -96.8 },
    { label: "Austin, TX", city: "Austin", state: "TX", lat: 30.27, lon: -97.74 },
    { label: "Newark, NJ", city: "Newark", state: "NJ", lat: 40.73, lon: -74.17 },
  ]);
  it.each([
    ["Ashburn, VA", "Ashburn, VA"],
    ["Ashburn, Virginia, United States", "Ashburn, VA"],
    ["Ashburn, VA, US", "Ashburn, VA"],
    ["US-VA-Ashburn", "Ashburn, VA"],
    ["US, VA, Ashburn", "Ashburn, VA"],
    ["Dallas, Texas, USA", "Dallas, TX"],
    ["Dallas, TX; Austin, TX", "Dallas, TX"],
    ["Hayward, CA", "Hayward, CA"],
    ["newark, nj", "Newark, NJ"],
  ])("places %s at %s", (text, label) => {
    expect(usPlace(text, index)?.label).toBe(label);
  });

  it.each(["Remote", "Toronto, ON", "3 Locations", "", "Springfield"])("doesn't guess for %s", (text) => {
    expect(usPlace(text, index)).toBeNull();
  });
});

// Nationwide, step 3: coverage by region, from data/regions.json, instead of one Bay Area box.
describe("coverage by region", () => {
  const ashburn = { label: "Ashburn, VA", city: "Ashburn", state: "VA", lat: 39.044, lon: -77.487 };
  const hayward = { label: "Hayward, CA", city: "Hayward", state: "CA", lat: 37.668, lon: -122.081 };
  const nova = { id: "northern-virginia", name: "Northern Virginia", bounds: [[-78.2, 38.5], [-77.0, 39.4]] as [[number, number], [number, number]], coverage: "full" as const };

  it("names the region a place is in", () => {
    expect(regionFor(hayward)?.name).toBe("San Francisco Bay Area");
    expect(regionFor(ashburn)).toBeNull();
    expect(regionFor(ashburn, [nova])?.id).toBe("northern-virginia");
  });

  it("is full coverage inside a researched region, and early elsewhere", () => {
    expect(coverageFor(hayward).level).toBe("full");
    expect(coverageFor(ashburn).level).toBe("early");
    expect(coverageFor(ashburn, [nova]).level).toBe("full");
  });
});
