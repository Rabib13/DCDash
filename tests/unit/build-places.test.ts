import { describe, expect, it } from "vitest";
import { searchPlaces } from "@/lib/places";
// @ts-expect-error plain JS build script
import { buildPlaces, parsePlaces, parseZips } from "../../scripts/build-places.mjs";

// Lines in the US Census Gazetteer's tab-separated layout (2024 Places and ZCTA files), trimmed to a few rows.
const PLACES = [
  "USPS\tGEOID\tANSICODE\tNAME\tLSAD\tFUNCSTAT\tALAND\tAWATER\tALAND_SQMI\tAWATER_SQMI\tINTPTLAT\tINTPTLONG",
  "CA\t0667000\t02411786\tSan Francisco city\t25\tA\t121485107\t479190317\t46.906\t185.016\t37.727239\t-123.032229",
  "CA\t0626000\t02410545\tFremont city\t25\tA\t200617000\t12276000\t77.459\t4.740\t37.527\t-121.984",
  "NE\t3117670\t02394810\tFremont city\t25\tA\t30000000\t500000\t11.6\t0.2\t41.441\t-96.492",
  "OH\t3928826\t02394811\tFremont city\t25\tA\t20000000\t400000\t7.7\t0.15\t41.351\t-83.119",
  "TX\t4801000\t02409669\tAbilene city\t25\tA\t287000000\t11000000\t110.8\t4.3\t32.454\t-99.738",
  "CA\t0699999\t09999999\tFremont CDP\t57\tS\t1000\t0\t0.1\t0\t36.0\t-120.0",
  "TN\t4752006\t02405092\tNashville-Davidson metropolitan government (balance)\t00\tF\t1\t1\t1\t1\t36.17\t-86.78",
].join("\n");
const ZIPS = [
  "GEOID\tALAND\tAWATER\tALAND_SQMI\tAWATER_SQMI\tINTPTLAT\tINTPTLONG                                                                                                               ",
  "94158\t1900000\t300000\t0.73\t0.12\t37.770\t-122.391",
  "79601\t50000000\t1000000\t19.3\t0.4\t32.476\t-99.716",
].join("\n");

describe("building the nationwide place list from the Census Gazetteer", () => {
  it("names a ZIP after the place it sits in, judged by each place's size, not just the nearest center point", () => {
    // New York's Census center point is in Brooklyn; Manhattan's 10001 is closer to Hoboken's, but inside New York.
    const nyc = [
      "USPS\tGEOID\tANSICODE\tNAME\tLSAD\tFUNCSTAT\tALAND\tAWATER\tALAND_SQMI\tAWATER_SQMI\tINTPTLAT\tINTPTLONG",
      "NY\t3651000\t02395220\tNew York city\t25\tA\t778000000\t429000000\t300.4\t165.8\t40.6635\t-73.9387",
      "NJ\t3432250\t00885264\tHoboken city\t25\tA\t3240000\t1100000\t1.25\t0.43\t40.7445\t-74.0324",
    ].join("\n");
    const zips = ["GEOID\tALAND\tAWATER\tALAND_SQMI\tAWATER_SQMI\tINTPTLAT\tINTPTLONG", "10001\t1\t1\t1\t1\t40.7508\t-73.9966", "07030\t1\t1\t1\t1\t40.7450\t-74.0278"].join("\n");
    const out = parseZips(zips, parsePlaces(nyc));
    expect(out.find((z: { zip: string }) => z.zip === "10001").city).toBe("New York");
    expect(out.find((z: { zip: string }) => z.zip === "07030").city).toBe("Hoboken");
  });

  it("reads places as 'City, ST' without the Census suffix, keeping the incorporated city over a same-named CDP", () => {
    const places = parsePlaces(PLACES);
    // The Census "internal point" for San Francisco is out at sea (the Farallon Islands are part of the city), so it's
    // corrected to downtown; otherwise ZIPs in the city would be named after Fremont.
    expect(places.find((p: { label: string }) => p.label === "San Francisco, CA")).toMatchObject({ city: "San Francisco", state: "CA", lat: 37.7749, lon: -122.4194 });
    expect(places.find((p: { label: string }) => p.label === "Abilene, TX")).toMatchObject({ lat: 32.454, lon: -99.738 });
    expect(places.filter((p: { label: string }) => p.label === "Fremont, CA")).toHaveLength(1);
    expect(places.find((p: { label: string }) => p.label === "Fremont, CA").lat).toBe(37.527);
    expect(places.map((p: { label: string }) => p.label)).toContain("Nashville-Davidson, TN");
  });

  it("names each ZIP after the nearest place, so 94158 reads 'San Francisco, CA'", () => {
    const places = parsePlaces(PLACES);
    const zips = parseZips(ZIPS, places);
    expect(zips.find((z: { zip: string }) => z.zip === "94158")).toMatchObject({ label: "94158 (San Francisco, CA)", city: "San Francisco", state: "CA" });
    expect(zips.find((z: { zip: string }) => z.zip === "79601")).toMatchObject({ city: "Abilene", state: "TX" });
  });

  it("makes a list the app's search can use: 94158 finds San Francisco, 'Fremont' asks which state", () => {
    const all = buildPlaces(PLACES, ZIPS);
    expect(searchPlaces(all, "94158")[0].city).toBe("San Francisco");
    expect(searchPlaces(all, "Fremont").map((p) => p.label)).toEqual(expect.arrayContaining(["Fremont, CA", "Fremont, NE", "Fremont, OH"]));
    expect(searchPlaces(all, "Fremont, NE").map((p) => p.label)).toEqual(["Fremont, NE"]);
  });
});
