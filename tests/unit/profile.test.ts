import { describe, expect, it } from "vitest";
import {
  CARE_LABEL,
  clearProfile,
  EMPTY_PROFILE,
  loadProfile,
  markSkipped,
  parseProfile,
  profileChips,
  saveProfile,
  sectionOrder,
  shouldShowSetup,
  type Profile,
} from "@/lib/profile";

const hayward = { label: "Hayward, CA", city: "Hayward", state: "CA", lat: 37.668, lon: -122.081 };
const full: Profile = {
  ...EMPTY_PROFILE,
  place: hayward,
  relation: "live",
  radius: 15,
  cares: ["jobs", "training", "bill"],
  situation: "looking",
  education: "hs",
  work: ["electrical", "operations"],
  home: "rent",
  language: "en",
};

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  };
}

describe("parseProfile", () => {
  it("round-trips a full profile", () => {
    expect(parseProfile(JSON.stringify(full))).toEqual(full);
  });

  it("drops unknown answers instead of trusting stored text", () => {
    const p = parseProfile(JSON.stringify({ ...full, cares: ["jobs", "hack", "bill"], education: "phd", work: ["electrical", "x"], radius: 999 }))!;
    expect(p.cares).toEqual(["jobs", "bill"]);
    expect(p.education).toBeUndefined();
    expect(p.work).toEqual(["electrical"]);
    expect(p.radius).toBe(15);
  });

  it("keeps a picked care only once, in the order first picked", () => {
    expect(parseProfile(JSON.stringify({ ...full, cares: ["bill", "jobs", "bill"] }))!.cares).toEqual(["bill", "jobs"]);
  });

  it("rejects a place without real coordinates", () => {
    expect(parseProfile(JSON.stringify({ ...full, place: { ...hayward, lat: "x" } }))!.place).toBeNull();
    expect(parseProfile(JSON.stringify({ ...full, place: { ...hayward, lat: 120 } }))!.place).toBeNull();
  });

  it("returns null for garbage", () => {
    expect(parseProfile("not json")).toBeNull();
    expect(parseProfile("[]")).toBeNull();
    expect(parseProfile(null)).toBeNull();
  });
});

describe("saving answers on this device", () => {
  it("saves and loads a profile", () => {
    const s = memoryStorage();
    saveProfile(full, s);
    expect(loadProfile(s)).toEqual(full);
  });

  it("clears the profile and the skip choice together", () => {
    const s = memoryStorage();
    saveProfile(full, s);
    markSkipped(s);
    clearProfile(s);
    expect(loadProfile(s)).toBeNull();
    expect(shouldShowSetup(s)).toBe(true);
  });

  it("shows the setup only on a first visit: not after answering, not after skipping", () => {
    const s = memoryStorage();
    expect(shouldShowSetup(s)).toBe(true);
    markSkipped(s);
    expect(shouldShowSetup(s)).toBe(false);
    const t = memoryStorage();
    saveProfile(full, t);
    expect(shouldShowSetup(t)).toBe(false);
  });

  it("works when storage is blocked", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(() => saveProfile(full, broken)).not.toThrow();
    expect(loadProfile(broken)).toBeNull();
    expect(shouldShowSetup(broken)).toBe(true);
  });
});

describe("sectionOrder", () => {
  it("puts the picked sections first, in the order picked, then everything else", () => {
    const order = sectionOrder(full);
    expect(order.primary).toEqual(["jobs", "training", "bill"]);
    expect(order.also).toEqual(["deal", "nearby", "environment", "say", "business"]);
  });

  it("never drops the city's deal or what's nearby, even when nothing is picked", () => {
    const order = sectionOrder({ ...full, cares: [] });
    expect(order.primary).toEqual([]);
    expect(order.also).toContain("deal");
    expect(order.also).toContain("nearby");
  });

  it("covers every care exactly once", () => {
    const all = sectionOrder({ ...full, cares: ["say"] });
    const every = [...all.primary, ...all.also];
    expect(new Set(every).size).toBe(every.length);
    expect(every.sort()).toEqual(Object.keys(CARE_LABEL).map((c) => (c === "money" ? "deal" : c)).sort());
  });
});

describe("profileChips", () => {
  it("lists what the visitor told us, in plain words", () => {
    expect(profileChips(full)).toEqual([
      "Hayward, CA · 15 mi",
      "Finding a job",
      "Training",
      "Electric bill",
      "High school / GED",
      "Electrical",
      "Data center technician",
      "Looking for work",
      "Renter",
    ]);
  });

  it("says when the radius is the whole state", () => {
    expect(profileChips({ ...EMPTY_PROFILE, place: hayward, radius: "state" })[0]).toBe("Hayward, CA · whole state");
  });
});

describe("section order with nothing picked", () => {
  it("leads with jobs and ways in, the visitor's piece of the pie", () => {
    const o = sectionOrder({ ...EMPTY_PROFILE, cares: [] });
    expect(o.primary).toEqual([]);
    expect(o.also.slice(0, 2)).toEqual(["jobs", "training"]);
  });
});
