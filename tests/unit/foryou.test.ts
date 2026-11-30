import { describe, expect, it } from "vitest";
import pathwaysData from "@/data/pathways.json";
import votesData from "@/data/votes.json";
import localBenefits from "@/data/local-benefits.json";
import { dataset, onMap } from "@/lib/sites";
import { anywhereWays, billFacts, businessItems, nextStep, yourShare, cityPoint, cityRulesFor, filingJobs, openNow, routeGroups, statusDate, coverageHere, pathwayWork, regionalFor, siteLine, waysFor, dealFor, dealSummary, pageGaps, sitesForPage, jobsFor, nearbySites, trainingFor, upcomingVotes, type Vote } from "@/lib/foryou";
import { EMPTY_PROFILE, type Profile } from "@/lib/profile";
import type { Job } from "@/lib/jobfeeds";
import type { Fact, Pathway } from "@/lib/types";
import regionalData from "@/data/regional-facts.json";
import cityRulesData from "@/data/city-rules.json";
// @ts-expect-error plain JS module shared with the build script
import { checkCityRules, checkRegionalFacts, checkVotes } from "../../scripts/check-data.mjs";

const SITES = dataset.sites.filter(onMap);
const hayward = { label: "Hayward, CA", city: "Hayward", state: "CA", lat: 37.668, lon: -122.081 };
const abilene = { label: "Abilene, TX", city: "Abilene", state: "TX", lat: 32.449, lon: -99.733 };
const me = (p: Partial<Profile>): Profile => ({ ...EMPTY_PROFILE, place: hayward, ...p });
const job = (title: string, city: string | null, category: Job["category"] = "electrical", alsoElsewhere = false): Job => ({
  id: `${title}@${city}`,
  employer: "E",
  title,
  location: city ?? "Remote",
  city,
  url: "https://example.com",
  category,
  alsoElsewhere,
});

describe("cityPoint", () => {
  it("places every training program on the map or in 'Anywhere / online', so none drop off the list", () => {
    const all = pathwaysData as Pathway[];
    const anywhere = anywhereWays(me({}), all).map((w) => w.id);
    for (const p of all) expect(cityPoint(p.city) !== null || anywhere.includes(p.id), p.id).toBe(true);
  });
});

describe("jobsFor", () => {
  const jobs = [
    job("Journey Lineworker", "Santa Clara"),
    job("Electrician II", "Livermore"),
    job("Software Engineer", "San Francisco", "systems"),
    job("Data Center Technician", "Hayward", "operations"),
    job("Mystery", null),
  ];

  it("keeps jobs in range that fit the visitor, nearest first, trades before degree jobs", () => {
    const r = jobsFor(me({ radius: 30, education: "hs" }), jobs);
    expect(r.matches.map((m) => m.job.title)).toEqual(["Data Center Technician", "Electrician II", "Journey Lineworker"]);
  });

  it("shrinks with the radius", () => {
    expect(jobsFor(me({ radius: 5 }), jobs).matches.map((m) => m.job.title)).toEqual(["Data Center Technician"]);
  });

  it("filters by the kinds of work picked", () => {
    expect(jobsFor(me({ radius: 30, work: ["electrical"] }), jobs).matches.map((m) => m.job.title)).toEqual(["Electrician II", "Journey Lineworker"]);
  });

  it("offers the closest fitting jobs just outside the radius when none are inside it", () => {
    const r = jobsFor(me({ radius: 5, work: ["electrical"] }), jobs);
    expect(r.matches).toEqual([]);
    expect(r.beyond.map((m) => m.job.title)).toEqual(["Electrician II", "Journey Lineworker"]);
  });

  it("never offers jobs 1,000 miles away as 'a bit farther away'", () => {
    expect(jobsFor(me({ place: abilene, radius: 15 }), jobs).beyond).toEqual([]);
  });

  it("'My whole state' means the visitor's own state, not the whole country", () => {
    const ashburn = { label: "Ashburn, VA", city: "Ashburn", state: "VA", lat: 39.044, lon: -77.487 };
    const va: Job = { ...job("Data Center Technician", null, "operations"), id: "va", place: { city: "Richmond", state: "VA", lat: 37.54, lon: -77.43 } };
    const r = jobsFor(me({ place: ashburn, radius: "state" }), [...jobs, va]);
    expect(r.matches.map((m) => m.job.id)).toEqual(["va"]);
  });

  it("finds jobs near a visitor anywhere in the US, from where the job is placed", () => {
    const ashburn = { label: "Ashburn, VA", city: "Ashburn", state: "VA", lat: 39.044, lon: -77.487 };
    const va: Job = { ...job("Data Center Technician", null, "operations"), id: "va", place: { city: "Ashburn", state: "VA", lat: 39.05, lon: -77.49 } };
    const r = jobsFor(me({ place: ashburn, radius: 15 }), [...jobs, va]);
    expect(r.covered).toBe(true);
    expect(r.matches.map((m) => m.job.id)).toEqual(["va"]);
  });

  it("reads jobs everywhere in the US now, so a town with none nearby gets an honest zero, not 'not covered'", () => {
    const r = jobsFor(me({ place: abilene }), jobs);
    expect(r.covered).toBe(true);
    expect(r.matches).toEqual([]);
  });

  it("still says 'not covered' for a located visitor we can't place in a US state", () => {
    expect(jobsFor(me({ place: { label: "Near you", city: "Near you", state: "", lat: 51.5, lon: -0.12 } }), jobs).covered).toBe(false);
  });
});

describe("trainingFor", () => {
  it("lists programs near Hayward, nearest first", () => {
    const list = trainingFor(me({ radius: 15 }), pathwaysData as Pathway[]);
    expect(list.length).toBeGreaterThan(0);
    // Alameda County's workforce board is in Hayward itself; the nearest school before it was in San Leandro.
    expect(list[0].item.city).toBe("Hayward");
    for (let i = 1; i < list.length; i++) expect(list[i].miles).toBeGreaterThanOrEqual(list[i - 1].miles);
  });

  it("finds nothing local in Abilene", () => {
    expect(trainingFor(me({ place: abilene }), pathwaysData as Pathway[])).toEqual([]);
  });
});

describe("nearbySites", () => {
  it("finds Hayward's data centers within 5 miles", () => {
    const names = nearbySites(me({ radius: 5 }), SITES).map((n) => n.site.city);
    expect(names.length).toBeGreaterThan(0);
    expect(new Set(names)).toEqual(new Set(["Hayward"]));
  });
});

describe("dealFor", () => {
  it("collects documented benefits for sites in range and citywide items for the visitor's city", () => {
    const deal = dealFor(me({ radius: 5 }), SITES, localBenefits);
    expect(deal.sites.length).toBeGreaterThan(0);
    expect(deal.gets.some((g) => /\$1\.5 million/i.test(g.value))).toBe(true);
  });

  it("lists what the city takes on, and marks unknowns as not disclosed", () => {
    const deal = dealFor(me({ radius: 5 }), SITES, localBenefits);
    const water = deal.takesOn.find((t) => t.topic === "water")!;
    expect(water).toBeDefined();
    expect(["disclosed", "not_disclosed"]).toContain(water.status);
  });
});

describe("dealSummary", () => {
  it("counts benefits and data centers in plain words", () => {
    const deal = dealFor(me({ radius: 5 }), SITES, localBenefits);
    expect(dealSummary(deal, me({ radius: 5 }))).toMatch(/^\d+ documented benefits? from \d+ data centers? within 5 miles/);
  });

  it("never says 'from 0 data centers': it says none are on the map within the distance", () => {
    const martinez = { label: "Martinez, CA", city: "Martinez", state: "CA", lat: 38.019, lon: -122.134 };
    const p = me({ place: martinez, radius: 5 });
    const text = dealSummary(dealFor(p, SITES, []), p);
    expect(text).not.toMatch(/\b0 data centers/);
    expect(text).toMatch(/no data centers on our map within 5 miles/i);
  });
});

describe("upcomingVotes", () => {
  const votes = votesData as Vote[];
  it("has well-formed, sourced votes", () => {
    expect(checkVotes(votes)).toEqual([]);
  });

  it("shows future votes in range, soonest first, and hides past ones", () => {
    const list = upcomingVotes(me({ radius: 30 }), votes, new Date("2026-11-29T12:00:00Z"));
    // Hayward's Dec 1 moratorium extension meeting is back: its quote is verbatim on the city's page.
    expect(list.map((v) => v.city)).toEqual(["Hayward", "San Jose"]);
    expect(list[0].url).toBe("https://hayward-ca.gov/business/for-developers/data-center-development-applications");
    expect(upcomingVotes(me({ radius: 30 }), votes, new Date("2026-12-02T12:00:00Z")).map((v) => v.city)).toEqual(["San Jose"]);
    expect(upcomingVotes(me({ radius: 30 }), votes, new Date("2026-12-20T12:00:00Z"))).toEqual([]);
  });

  it("catches a vote with no source", () => {
    expect(checkVotes([{ ...votes[0], url: "http://x" }]).join()).toMatch(/https/);
    expect(checkVotes([{ ...votes[0], quote: "" }]).join()).toMatch(/quote/);
    expect(checkVotes([{ ...votes[0], date: "Dec 1" }]).join()).toMatch(/date/);
  });
});

// Rabib, San Francisco at 15 mi: "very information poor". No site is within 15 mi, so every section was a gray
// "not disclosed" box under a "Full coverage here" badge.
const sf = { label: "San Francisco, CA", city: "San Francisco", state: "CA", lat: 37.7749, lon: -122.4194 };
// Since the two sourced San Francisco sites were added, Vallejo at 5 mi is the case with no site in range.
const vallejo = { label: "Vallejo, CA", city: "Vallejo", state: "CA", lat: 38.104, lon: -122.256 };

describe("San Francisco, 15 mi, after the 5 MW change", () => {
  it("lists both sourced San Francisco sites", () => {
    const names = nearbySites(me({ place: sf, radius: 15 }), SITES).map((n) => n.site.id);
    expect(names).toEqual(expect.arrayContaining(["dlr-sfo12", "novva-sf-400-paul"]));
  });

  it("names PG&E as Novva's utility, from its source", () => {
    const power = dealFor(me({ place: sf, radius: 15 }), SITES, localBenefits, dataset.sources).takesOn.find((t) => t.topic === "power")!;
    const novva = power.items.find((i) => i.siteId === "novva-sf-400-paul")!;
    expect(novva.value).toBe("Utility: PG&E");
    expect(novva.source?.url).toMatch(/datacenterdynamics/);
  });

  it("takes the backup generators from Novva's air permit", () => {
    const backup = dealFor(me({ place: sf, radius: 15 }), SITES, localBenefits).takesOn.find((t) => t.topic === "backup")!;
    expect(backup.status).toBe("disclosed");
    expect(backup.items.map((i) => i.value).join()).toMatch(/18 backup generators/);
  });
});

describe("sitesForPage", () => {
  it("uses the sites within the visitor's distance when there are any", () => {
    const r = sitesForPage(me({ radius: 5 }), SITES);
    expect(r.within).toBe(true);
    expect(r.list.length).toBeGreaterThan(0);
    expect(r.label).toBeNull();
  });

  it("falls back to the nearest sites, labeled with where and how far, when none are within the distance", () => {
    const r = sitesForPage(me({ place: vallejo, radius: 5 }), SITES);
    expect(r.within).toBe(false);
    expect(r.list.length).toBeGreaterThan(0);
    expect(r.list[0].miles).toBeGreaterThan(5);
    expect(r.label).toMatch(/^Nearest data centers: \d+ in [A-Z][a-z]+.*, about \d+ mi away$/);
    // Nearest first, and only the nearest cluster, not the whole map.
    for (let i = 1; i < r.list.length; i++) expect(r.list[i].miles).toBeGreaterThanOrEqual(r.list[i - 1].miles);
    expect(r.list.at(-1)!.miles - r.list[0].miles).toBeLessThanOrEqual(5);
  });

  it("doesn't pretend sites 1,000 miles away are 'nearest' for a town we haven't researched", () => {
    expect(sitesForPage(me({ place: abilene }), SITES).list).toEqual([]);
  });
});

describe("the deal and the badge for a visitor with no sites within their distance", () => {
  it("shows the nearest sites' real, sourced deal instead of nothing", () => {
    const p = me({ place: vallejo, radius: 5 });
    const deal = dealFor(p, SITES, localBenefits);
    expect(deal.within).toBe(false);
    expect(deal.sites.length).toBeGreaterThan(0);
    expect(deal.gets.length + deal.takesOn.filter((t) => t.status === "disclosed").length).toBeGreaterThan(0);
    expect(dealSummary(deal, p)).toMatch(/no data centers on our map within 5 miles\. Nearest data centers: 1 in Fairfield/i);
  });

  it("never says 'Full coverage here' when no data center is within the distance", () => {
    const p = me({ place: vallejo, radius: 5 });
    const c = coverageHere(p, { sitesWithin: 0, jobs: 12, training: 3, nearest: sitesForPage(p, SITES).label });
    expect(c.label).not.toMatch(/full coverage/i);
    expect(c.label).toBe("Jobs and training here");
    expect(c.detail).toMatch(/no data centers on our map within 5 mi/i);
    expect(c.detail).toMatch(/Nearest data centers/);
  });

  it("says full coverage only when there are sites within the distance", () => {
    expect(coverageHere(me({ radius: 5 }), { sitesWithin: 3, jobs: 4, training: 1, nearest: null }).label).toBe("Full coverage here");
  });

  it("keeps the early-coverage message outside the areas we've researched", () => {
    expect(coverageHere(me({ place: abilene }), { sitesWithin: 0, jobs: null, training: 0, nearest: null }).label).toBe("Early coverage here");
  });

  it("names only what's really there", () => {
    expect(coverageHere(me({ place: sf, radius: 5 }), { sitesWithin: 0, jobs: 0, training: 2, nearest: null }).label).toBe("Training here");
    expect(coverageHere(me({ place: sf, radius: 5 }), { sitesWithin: 0, jobs: 5, training: 0, nearest: null }).label).toBe("Jobs here");
  });
});

describe("pageGaps", () => {
  const empty = { gets: [], takesOn: (["backup", "water", "power", "rates"] as const).map((topic) => ({ topic, label: topic, status: "not_disclosed" as const, items: [] })) };

  it("hides a section that would only say 'not disclosed', and names it in one line instead", () => {
    const g = pageGaps(me({ cares: [] }), { deal: empty, sites: [], votes: [], business: [], covered: true });
    for (const s of ["environment", "bill", "say", "business", "deal"] as const) expect(g.show[s], s).toBe(false);
    expect(g.show.jobs).toBe(true);
    expect(g.show.training).toBe(true);
    expect(g.notOnRecord).toEqual(expect.arrayContaining(["water use", "backup generator details", "which utility powers them", "effect on electric rates", "upcoming votes", "business grants"]));
  });

  it("puts the visitor's own picked topics first in that line, so nothing they asked for silently vanishes", () => {
    const g = pageGaps(me({ cares: ["business", "say"] }), { deal: empty, sites: [], votes: [], business: [], covered: true });
    expect(g.notOnRecord.slice(0, 2)).toEqual(["business grants", "upcoming votes"]);
  });

  it("shows the bill section when a regional fact reaches the visitor's bill, even with no site facts", () => {
    const g = pageGaps(me({}), { deal: empty, sites: [], votes: [], business: [], covered: true, regional: 1 });
    expect(g.show.bill).toBe(true);
  });

  it("keeps a section that has any real fact, and lists only its missing parts", () => {
    const deal = { ...empty, takesOn: empty.takesOn.map((t) => (t.topic === "water" ? { ...t, status: "disclosed" as const, items: [{ site: "A", value: "recycled water" }] } : t)) };
    const g = pageGaps(me({}), { deal, sites: [], votes: [], business: [], covered: true });
    expect(g.show.environment).toBe(true);
    expect(g.notOnRecord).toContain("backup generator details");
    expect(g.notOnRecord).not.toContain("water use");
  });
});

describe("siteLine", () => {
  const f = (value: string | number, upTo?: number) => ({ value, upTo, sources: ["a"] });
  it("gives a site's size and sourced jobs in one line", () => {
    const s = { ...SITES[0], facts: { capacity_mw: f(48), construction_jobs: f(300), permanent_jobs: f(25) } };
    expect(siteLine(s)).toBe("48 MW · 300 construction jobs · 25 permanent jobs");
  });
  it("shows a range and leaves out what isn't on record", () => {
    const s = { ...SITES[0], facts: { capacity_mw: f(19, 21) } };
    expect(siteLine(s)).toBe("19–21 MW");
  });
});

describe("Oakland's sourced site", () => {
  const oakland = { label: "Oakland, CA", city: "Oakland", state: "CA", lat: 37.804, lon: -122.271 };
  it("shows the proposed 415 20th Street AI campus for Oakland, even at 5 mi", () => {
    const ids = nearbySites(me({ place: oakland, radius: 5 }), SITES).map((n) => n.site.id);
    expect(ids).toContain("behring-oakland-415-20th");
  });
});

describe("a size the sources disagree on", () => {
  it("says so on the Hayward AWS site, with both other sources cited, and keeps the listed value", () => {
    const cap = SITES.find((s) => s.id === "aws-sf011")!.facts.capacity_mw;
    expect(cap.value).toBe(35);
    expect(cap.note).toMatch(/Sources differ.*20 to 25 MW/);
    expect(cap.sources).toEqual(expect.arrayContaining(["dcd-hayward-sf011-sale", "baxtel-prime-hayward"]));
  });
});

// The bill and environment sections use every site-level fact we have, each with its site, words and source.
describe("what the area takes on, from the site facts", () => {
  const santaClara = { label: "Santa Clara, CA", city: "Santa Clara", state: "CA", lat: 37.354, lon: -121.955 };
  const take = (p: Profile, topic: string) => dealFor(p, SITES, localBenefits, dataset.sources).takesOn.find((t) => t.topic === topic)!;

  it("gives each item its site, value and source link", () => {
    const water = take(me({ place: santaClara, radius: 5 }), "water");
    expect(water.status).toBe("disclosed");
    for (const i of water.items) {
      expect(i.site).toBeTruthy();
      expect(i.source?.url).toMatch(/^https:/);
    }
  });

  it("counts Energy Commission generator filings as backup generator facts", () => {
    const backup = take(me({ place: santaClara, radius: 5 }), "backup");
    expect(backup.items.map((i) => i.value).join(" | ")).toMatch(/Energy Commission/);
  });

  it("uses utility, grid upgrades and non-backup power sources for power and the grid", () => {
    const power = take(me({ place: santaClara, radius: 5 }), "power");
    const text = power.items.map((i) => i.value).join(" | ");
    expect(text).toMatch(/Silicon Valley Power/);
    expect(text).toMatch(/grid/i);
    expect(text).not.toMatch(/^Backup:/m);
  });

  it("shows a fact repeated across sites once, naming every site", () => {
    const rates = take(me({ place: santaClara, radius: 5 }), "rates");
    const values = rates.items.map((i) => i.value);
    expect(new Set(values).size).toBe(values.length);
    expect(rates.items[0].site).toMatch(/,/);
  });

  it("falls back to the nearest sites' facts when none are within the distance", () => {
    const vallejo = { label: "Vallejo, CA", city: "Vallejo", state: "CA", lat: 38.104, lon: -122.256 };
    expect(take(me({ place: vallejo, radius: 5 }), "power").items.map((i) => i.value).join()).toMatch(/PG&E/);
  });
});

describe("regional facts: what's decided, disputed and not decided about the bill", () => {
  const facts = regionalData as Parameters<typeof billFacts>[1];
  const hayward = me({});
  const santaClara = me({ place: { label: "Santa Clara, CA", city: "Santa Clara", state: "CA", lat: 37.354, lon: -121.955 } });

  it("are well formed and sourced, with a status and the utility they apply to", () => {
    expect(checkRegionalFacts(regionalData)).toEqual([]);
    const f = regionalData[0];
    expect(checkRegionalFacts([{ ...f, url: "http://x" }]).join()).toMatch(/https/);
    expect(checkRegionalFacts([{ ...f, quotes: [] }]).join()).toMatch(/quote/);
    expect(checkRegionalFacts([{ ...f, published: "July 2025" }]).join()).toMatch(/published/);
    expect(checkRegionalFacts([{ ...f, status: "maybe" }]).join()).toMatch(/status/);
    expect(checkRegionalFacts([{ ...f, utility: "Acme" }]).join()).toMatch(/utility/);
  });

  it("gives a PG&E city the Rule 30 decision, PG&E's disputed bill claim with the CPUC's challenge, and SB 57 as not decided", () => {
    const b = billFacts(hayward, facts);
    expect(b.decided.map((f) => f.id)).toEqual(["cpuc-pge-rule-30-interim"]);
    expect(b.disputed.map((f) => f.id)).toEqual(["pge-bill-claim"]);
    expect(b.disputed[0].note).toBe("Based on a study Amazon commissioned");
    expect(b.disputed[0].challenge?.url).toBe("https://www.calregulatory.com/wednesday-aggregate-10/");
    expect(b.notDecided.map((f) => f.id)).toEqual(["ca-sb57-study"]);
  });

  it("gives Santa Clara Silicon Valley Power's own rate news, not PG&E's", () => {
    const b = billFacts(santaClara, facts);
    expect(b.decided.map((f) => f.id)).toEqual(["svp-rate-2026"]);
    expect(b.disputed).toEqual([]);
    expect(b.notDecided.map((f) => f.id)).toEqual(["ca-sb57-study"]);
  });

  it("gives cities with other city-owned utilities only the statewide study, and nothing outside California", () => {
    for (const [city, lat, lon] of [["Palo Alto", 37.442, -122.143], ["Alameda", 37.765, -122.242], ["Pittsburg", 38.028, -121.885]] as const) {
      const b = billFacts(me({ place: { label: `${city}, CA`, city, state: "CA", lat, lon } }), facts);
      expect([...b.decided, ...b.disputed].map((f) => f.id), city).toEqual([]);
      expect(b.notDecided.map((f) => f.id), city).toEqual(["ca-sb57-study"]);
    }
    const tx = billFacts(me({ place: abilene }), facts);
    expect([...tx.decided, ...tx.disputed, ...tx.notDecided]).toEqual([]);
  });
});


// Rabib: "why are ways to get in just these apprenticeship programs?" The page showed the 4 nearest, which in
// San Francisco were all apprenticeships.
describe("waysFor", () => {
  const way = (id: string, kind: Pathway["kind"], city: string, name = id, extra: Partial<Pathway> = {}): Pathway => ({
    id, name, provider: "P", kind, city, url: "https://x.example", quote: "q", checked: "2026-11-29", ...extra,
  });
  const list = [
    way("app-sf", "apprenticeship", "San Francisco", "Inside Wireman apprenticeship"),
    way("app-sf2", "apprenticeship", "San Francisco", "Plumbing and pipefitting apprenticeship"),
    way("col-oak", "college", "Oakland", "Electrical and Electronics Technology"),
    way("col-sc", "college", "Santa Clara", "Computer Network Technology"),
    way("free-mp", "training", "Menlo Park", "AI-Enabled IT Support"),
    way("pre-sf", "pre-apprenticeship", "San Francisco", "CityBuild Academy", { noExperience: true }),
    way("vet-sf", "veterans", "San Francisco", "Veterans program"),
  ];
  const sfp = (p: Partial<Profile> = {}) => me({ place: sf, radius: 30, ...p });

  it("shows one of each kind first, nearest within each kind, then the rest", () => {
    const ids = waysFor(sfp(), list).map((w) => w.item.id);
    const firstKinds = ids.slice(0, 5).map((id) => list.find((w) => w.id === id)!.kind);
    expect(new Set(firstKinds).size).toBe(5);
    expect(ids).toContain("app-sf2");
    expect(ids.indexOf("app-sf2")).toBeGreaterThanOrEqual(5);
  });

  it("puts programs for the kinds of work picked first", () => {
    // Santa Clara is about 40 mi from San Francisco, so look across the state. Both the networking program and the
    // IT support training match; the college program is listed first by kind.
    const ids = waysFor(sfp({ work: ["network"], radius: "state" }), list).map((w) => w.item.id);
    expect(ids.slice(0, 2)).toEqual(["col-sc", "free-mp"]);
  });

  it("leads with veterans' programs for a veteran, and no-experience programs for someone just starting", () => {
    expect(waysFor(sfp({ situation: "veteran" }), list)[0].item.id).toBe("vet-sf");
    expect(waysFor(sfp({ education: "hs" }), list)[0].item.id).toBe("pre-sf");
  });

  it("skips pre-apprenticeships for someone who already has a trade license", () => {
    expect(waysFor(sfp({ education: "trade" }), list).map((w) => w.item.id)).not.toContain("pre-sf");
  });

  it("knows what kind of work each real program leads to", () => {
    expect(pathwayWork({ name: "Inside Wireman apprenticeship" })).toContain("electrical");
    expect(pathwayWork({ name: "HVAC apprenticeship" })).toContain("mechanical");
    expect(pathwayWork({ name: "Computer Network Technology" })).toContain("network");
    expect(pathwayWork({ name: "Facilities Maintenance Technology" })).toContain("operations");
    expect(pathwayWork({ name: "Sound and Communication (low-voltage) apprenticeship" })).toContain("network");
    // Trade and college programs always lead to some kind of work; job centers and veterans' academies are general.
    const trades = (pathwaysData as Pathway[]).filter((p) => ["apprenticeship", "pre-apprenticeship", "college", "training"].includes(p.kind));
    for (const p of trades) expect(pathwayWork(p).length, p.name).toBeGreaterThan(0);
  });
});

describe("anywhereWays", () => {
  const all = pathwaysData as Pathway[];
  it("lists programs with no fixed place, like AWS's and Microsoft's, never by distance", () => {
    const ids = anywhereWays(me({}), all).map((w) => w.id);
    expect(ids).toEqual(expect.arrayContaining(["aws-wblp", "amazon-tech-apprenticeship-military", "microsoft-mssa", "edd-etpl"]));
    expect(ids).not.toContain("alameda-county-wdb");
  });
  it("puts veterans' programs first for a veteran, and no-experience programs first for someone starting out", () => {
    expect(anywhereWays(me({ situation: "veteran" }), all)[0].kind).toBe("veterans");
    expect(anywhereWays(me({ education: "hs" }), all)[0].noExperience).toBe(true);
  });
  it("shows national programs everywhere, even where we have no local data, but California's EDD list only in California", () => {
    const ids = anywhereWays(me({ place: abilene }), all).map((w) => w.id);
    expect(ids).toEqual(expect.arrayContaining(["aws-wblp", "microsoft-mssa"]));
    expect(ids).not.toContain("edd-etpl");
  });
});

describe("pre-apprenticeships near San Francisco", () => {
  it("a San Francisco visitor with no experience sees CityBuild among the first ways in", () => {
    const ids = waysFor(me({ place: sf, radius: 15, education: "hs" }), pathwaysData as Pathway[]).slice(0, 3).map((w) => w.item.id);
    expect(ids).toContain("sf-citybuild");
  });
  it("lists Oakland's registered pre-apprenticeships as construction work", () => {
    for (const id of ["cypress-mandela", "rising-sun-mc3"]) {
      const w = (pathwaysData as Pathway[]).find((p) => p.id === id)!;
      expect(w.kind).toBe("pre-apprenticeship");
      expect(pathwayWork(w)).toContain("construction");
    }
  });
});

// Rabib approved a two-row Ways in card: "Open now" (time-limited, at most 2) and "Long-term routes" by route type.
describe("Ways in: Open now", () => {
  const all = pathwaysData as Pathway[];
  const nov29 = new Date("2026-11-29T20:00:00Z");

  it("reads a deadline or start date from a status line", () => {
    expect(statusDate("Applications for the April 5 to July 30, 2027 cohorts close November 30, 2026 at 5:00 PM Pacific")).toEqual({ date: "2026-11-30", label: "Closes Nov 30" });
    expect(statusDate("Next class starts Feb 22, 2027; apply by Feb 8, 2027.")).toEqual({ date: "2027-02-08", label: "Apply by Feb 8" });
    expect(statusDate("Next application period: June 2027.")).toBeNull();
    expect(statusDate("Not taking applications now; no date set for the next window.")).toBeNull();
    expect(statusDate(undefined)).toBeNull();
  });

  it("shows at most 2, ranked by fit: a veteran sees MSSA first", () => {
    const list = openNow(me({ place: sf, situation: "veteran" }), all, nov29);
    expect(list.length).toBeLessThanOrEqual(2);
    expect(list[0].item.id).toBe("microsoft-mssa");
    expect(list[0].label).toBe("Closes Nov 30");
  });

  it("drops a program once its date has passed", () => {
    // Per Scholas is in Menlo Park, about 25 mi from San Francisco.
    const ids = openNow(me({ place: sf, radius: 30 }), all, new Date("2026-12-01T20:00:00Z")).map((o) => o.item.id);
    expect(ids).not.toContain("microsoft-mssa");
    expect(ids).toContain("per-scholas-it");
  });

  it("is empty when nothing is time-limited", () => {
    expect(openNow(me({ place: sf, radius: 30 }), all, new Date("2027-03-01T20:00:00Z"))).toEqual([]);
  });

  it("only lists local programs within reach, plus programs with no fixed place", () => {
    expect(openNow(me({ place: abilene, situation: "veteran" }), all, nov29).map((o) => o.item.id)).toEqual(["microsoft-mssa"]);
  });

  it("offers veterans' programs as open now only to veterans", () => {
    expect(openNow(me({ place: sf, radius: 30 }), all, nov29).map((o) => o.item.id)).not.toContain("microsoft-mssa");
  });
});

describe("Ways in: Long-term routes", () => {
  const way = (id: string, kind: Pathway["kind"], city: string, extra: Partial<Pathway> = {}): Pathway => ({
    id, name: id, provider: "P", kind, city, url: "https://x.example", quote: "q", checked: "2026-11-29", ...extra,
  });
  const list = [
    way("a1", "apprenticeship", "San Francisco", { paid: true, length: "5 years" }),
    way("a2", "apprenticeship", "Oakland", { paid: true }),
    way("a3", "apprenticeship", "San Leandro", { paid: true }),
    way("a4", "apprenticeship", "Hayward", { paid: true }),
    way("p1", "pre-apprenticeship", "San Francisco"),
    way("c1", "college", "Oakland"),
    way("t1", "training", "San Francisco"),
    way("cert1", "certificate", "Oakland"),
    way("co1", "company", "San Francisco"),
    way("w1", "workforce", "Oakland"),
    way("online", "company", "Online"),
  ];
  const sfp = (p: Partial<Profile> = {}) => me({ place: sf, radius: 30, ...p });

  it("groups by route type with plain labels, up to 4 rows", () => {
    const g = routeGroups(sfp({ education: "hs" }), list);
    expect(g.length).toBe(4);
    expect(g.map((r) => r.label).slice(0, 3)).toEqual(["Apprenticeship · paid while you learn", "Pre-apprenticeship", "Community college program"]);
  });

  it("puts certificates and company programs first for someone with a degree", () => {
    expect(routeGroups(sfp({ education: "degree" }), list).map((r) => r.kind).slice(0, 2)).toEqual(["certificate", "company"]);
  });

  it("lists the 3 nearest programs of each type, and leaves out programs with no fixed place", () => {
    const app = routeGroups(sfp(), list).find((r) => r.kind === "apprenticeship")!;
    expect(app.items.map((i) => i.item.id)).toEqual(["a1", "a2", "a3"]);
    expect(app.count).toBe(4);
    expect(routeGroups(sfp({ education: "degree" }), list).flatMap((r) => r.items.map((i) => i.item.id))).not.toContain("online");
  });

  it("says 'paid while you learn' only when every program in the group is paid, and never invents a length", () => {
    const mixed = [...list.filter((w) => w.kind !== "apprenticeship"), way("a1", "apprenticeship", "San Francisco", { paid: true }), way("a2", "apprenticeship", "Oakland")];
    expect(routeGroups(sfp(), mixed).find((r) => r.kind === "apprenticeship")!.label).toBe("Apprenticeship");
    expect(routeGroups(sfp(), list).find((r) => r.kind === "college")!.length).toBeNull();
    expect(routeGroups(sfp(), list).find((r) => r.kind === "apprenticeship")!.length).toBe("5 years");
  });

  it("works on the real data: someone with a diploma in San Francisco gets apprenticeship, pre-apprenticeship, college", () => {
    const g = routeGroups(me({ place: sf, radius: 30, education: "hs" }), pathwaysData as Pathway[]);
    expect(g.map((r) => r.kind).slice(0, 3)).toEqual(["apprenticeship", "pre-apprenticeship", "college"]);
  });
});

describe("city rules on the deal card", () => {
  const rules = cityRulesData as Parameters<typeof cityRulesFor>[1];
  const sj = { label: "San Jose, CA", city: "San Jose", state: "CA", lat: 37.338, lon: -121.886 };

  it("are well formed and sourced", () => {
    expect(checkCityRules(cityRulesData)).toEqual([]);
    expect(checkCityRules([{ ...cityRulesData[0], quotes: [] }]).join()).toMatch(/quote/);
    expect(checkCityRules([{ ...cityRulesData[0], status: "rumored" }]).join()).toMatch(/status/);
  });

  it("shows Hayward's moratorium as a rule in place", () => {
    const r = cityRulesFor(me({}), rules);
    expect(r.inPlace.map((x) => x.id)).toEqual(["hayward-moratorium-2026"]);
    expect(r.inPlace[0].value).toMatch(/up to two years/);
    expect(r.proposed).toEqual([]);
  });

  it("shows San José's pause in place, and its proposed standards labeled with the Dec 8 vote", () => {
    const r = cityRulesFor(me({ place: sj }), rules);
    expect(r.inPlace.map((x) => x.id)).toEqual(["san-jose-pause-2026"]);
    expect(r.proposed.length).toBe(6);
    for (const x of r.proposed) expect(x.label).toBe("Proposed, vote Dec 8");
    expect(r.proposed.map((x) => x.value).join(" | ")).toMatch(/\$5\.20 per square foot/);
  });

  it("only the visitor's own city", () => {
    expect(cityRulesFor(me({ place: sf }), rules)).toEqual({ inPlace: [], proposed: [] });
  });
});

describe("the Hayward AWS fund", () => {
  const fund = (localBenefits as { id: string; value: string; status?: string; more?: { url: string }[] }[]).find((b) => b.id === "hayward-aws-fund")!;
  it("covers past rounds only, says so, and cites both years", () => {
    expect(fund.value).toBe("AWS InCommunities Fund: $100,000 for Hayward in 2023 and again in 2024, grants up to $10,000, for residents, groups and schools. No 2025 or 2026 round found.");
    expect(fund.more?.map((m) => m.url)).toContain("https://hayward-ca.gov/discover/news/oct24/aws-accepting-applications-grant-funding-through-its-hayward-community-fund");
  });
  it("is never offered as open now", () => {
    expect(openNow(me({ radius: 30 }), pathwaysData as Pathway[], new Date("2026-11-29T20:00:00Z")).map((o) => o.item.name).join()).not.toMatch(/AWS InCommunities/);
  });
});

describe("jobs these sites bring, from filings", () => {
  const santaClara = { label: "Santa Clara, CA", city: "Santa Clara", state: "CA", lat: 37.354, lon: -121.955 };
  it("lists Stack SVY03A's filed jobs for Hayward, with the source", () => {
    const j = filingJobs(me({ radius: 5 }), SITES, dataset.sources);
    const stack = j.items.find((i) => i.siteId === "stack-svy03a")!;
    expect(stack.text).toBe("45 permanent, 150 during construction");
    expect(stack.source?.url).toMatch(/^https:/);
  });

  it("totals only the sites within the visitor's distance, labeled as from filings", () => {
    const near = filingJobs(me({ place: santaClara, radius: 5 }), SITES, dataset.sources);
    const far = filingJobs(me({ place: santaClara, radius: 30 }), SITES, dataset.sources);
    expect(near.items.length).toBeGreaterThan(0);
    expect(far.items.length).toBeGreaterThan(near.items.length);
    expect(far.totals.construction.low).toBeGreaterThan(near.totals.construction.low);
    expect(near.label).toMatch(/^From filings: /);
  });

  it("counts nothing when no site with filings is within the distance, even if nearest sites are shown", () => {
    const j = filingJobs(me({ place: sf, radius: 15 }), SITES, dataset.sources);
    expect(j.items).toEqual([]);
  });
});

describe("votes with a second source", () => {
  it("checks the extra source like the first one", () => {
    const v = (votesData as (Vote & { also?: { url: string }[] })[]).find((x) => x.also) as Vote & { also: { url: string }[] };
    expect(v.also[0].url).toMatch(/kqed\.org/);
    expect(checkVotes([{ ...v, also: [{ ...v.also[0], url: "http://x" }] }]).join()).toMatch(/extra source #1 url must be https/);
  });
});

describe("SVY03A's $1.5M package, item by item", () => {
  const cb = SITES.find((s) => s.id === "stack-svy03a")!.facts.community_benefits as Fact & { items: { label: string; amount: number; quote: string }[] };
  it("lists the nine payments from Condition 22, each quoted, adding up to $1.5M", () => {
    expect(cb.items).toHaveLength(9);
    for (const i of cb.items) expect(i.quote, i.label).toContain(i.label.split(" (")[0]);
    expect(cb.items.reduce((n, i) => n + i.amount, 0)).toBe(1_500_000);
    expect(cb.note).toMatch(/nine payments totaling \$1\.5M \(sum of the listed items\)/i);
    expect(cb.note).toMatch(/\$2 million/);
  });

  it("puts the quoted $200,000 Small Business Grant Program under 'For local businesses'", () => {
    const deal = dealFor(me({ radius: 5 }), SITES, localBenefits, dataset.sources);
    const items = businessItems(deal);
    expect(items.map((i) => i.quote).join(" | ")).toContain("Small Business Grant Program ($200,000) – Payment made to City of Hayward");
  });
});

// "Your share": the answer to "what's in it for me?" in one line at the top of Your page.
describe("yourShare", () => {
  const base = { radius: 15 as Profile["radius"], city: "Hayward", jobs: { covered: true, count: 12 }, openNow: 2, sitesWithin: 4, benefits: 5, bill: "disputed" as const };
  it("says it in one line, each part pointing at its section", () => {
    const s = yourShare(base);
    expect(s.lead).toBe("Within 15 mi:");
    expect(s.parts.map((p) => p.text)).toEqual(["12 jobs you could apply for", "2 programs open now", "4 data centers", "5 documented benefits to Hayward", "Your bill: effect disputed"]);
    expect(s.parts.map((p) => p.section)).toEqual(["jobs", "training", "nearby", "deal", "bill"]);
  });

  it("states zeros plainly", () => {
    const s = yourShare({ ...base, jobs: { covered: true, count: 0 }, openNow: 0, sitesWithin: 0, benefits: 0, bill: "none" });
    expect(s.parts.map((p) => p.text)).toEqual(["No open jobs that fit you", "No programs open now", "No data centers on our map", "No documented benefits yet", "Your bill: nothing on record"]);
  });

  it("is honest while jobs load and where we don't read local jobs", () => {
    expect(yourShare({ ...base, jobs: null }).parts[0].text).toBe("Jobs loading…");
    expect(yourShare({ ...base, jobs: { covered: false, count: 0 } }).parts[0].text).toBe("Local jobs not read here yet");
  });

  it("uses singular words for one, and 'In your state' for the whole state", () => {
    const s = yourShare({ ...base, radius: "state", jobs: { covered: true, count: 1 }, openNow: 1, sitesWithin: 1, benefits: 1, bill: "not_decided" });
    expect(s.lead).toBe("In your state:");
    expect(s.parts.map((p) => p.text)).toEqual(["1 job you could apply for", "1 program open now", "1 data center", "1 documented benefit to Hayward", "Your bill: not decided yet"]);
  });

  it("describes the bill from the bill card", () => {
    expect(yourShare({ ...base, bill: "decided" }).parts.at(-1)!.text).toBe("Your bill: see what's decided");
  });
});

describe("nextStep for a program", () => {
  const w = (status?: string) => ({ id: "x", name: "X", provider: "P", kind: "training" as const, city: "San Jose", url: "https://x.example", quote: "q", checked: "2026-11-29", status });
  const nov29 = new Date("2026-11-29T20:00:00Z");
  it("uses the program's own date when one is ahead", () => {
    expect(nextStep(w("Next class starts Feb 22, 2027; apply by Feb 8, 2027."), nov29)).toBe("Apply by Feb 8");
  });
  it("uses the program's own words when it has no date", () => {
    expect(nextStep(w("Not taking applications now; no date set for the next window."), nov29)).toBe("Not taking applications now; no date set for the next window.");
  });
  it("says so plainly when the page posts no dates", () => {
    expect(nextStep(w(undefined), nov29)).toBe("No dates posted; check the program's page");
  });
  it("doesn't repeat a date that has passed", () => {
    expect(nextStep(w("Apply by Feb 8, 2027."), new Date("2027-03-01T20:00:00Z"))).toBe("No dates posted; check the program's page");
  });
  it("gives every real program a next step", () => {
    for (const p of pathwaysData as Pathway[]) expect(nextStep(p, nov29).length, p.id).toBeGreaterThan(0);
  });
});

// Nationwide, step 2: data for any US town. A same-named town in another state never gets California's facts.
describe("towns with the same name in different states", () => {
  const haywardWI = { label: "Hayward, WI", city: "Hayward", state: "WI", lat: 46.013, lon: -91.485 };
  const ashburn = { label: "Ashburn, VA", city: "Ashburn", state: "VA", lat: 39.044, lon: -77.487 };

  it("Hayward, WI doesn't get Hayward, California's rules, benefits or votes", () => {
    const p = me({ place: haywardWI, radius: 30 });
    expect(cityRulesFor(p, cityRulesData as Parameters<typeof cityRulesFor>[1])).toEqual({ inPlace: [], proposed: [] });
    expect(dealFor(p, SITES, localBenefits).gets).toEqual([]);
    expect(upcomingVotes(p, votesData as Vote[], new Date("2026-11-29T12:00:00Z"))).toEqual([]);
  });

  it("a program, vote or rule outside the Bay Area is placed by its own state and coordinates", () => {
    const pw = { id: "va-1", name: "Inside Wireman apprenticeship", provider: "P", kind: "apprenticeship", city: "Ashburn", state: "VA", lat: 39.04, lon: -77.49, url: "https://x.example", quote: "q", checked: "2026-11-29" } as Pathway;
    expect(trainingFor(me({ place: ashburn, radius: 15 }), [pw]).map((t) => t.item.id)).toEqual(["va-1"]);
    expect(trainingFor(me({ radius: 15 }), [pw])).toEqual([]);
    const vote = { ...(votesData as Vote[])[0], id: "loudoun", city: "Leesburg", state: "VA", lat: 39.116, lon: -77.564, date: "2026-12-10" };
    expect(upcomingVotes(me({ place: ashburn, radius: 15 }), [vote], new Date("2026-11-29T12:00:00Z")).map((v) => v.id)).toEqual(["loudoun"]);
    const rule = { ...(cityRulesData as Parameters<typeof cityRulesFor>[1])[0], id: "va-rule", city: "Ashburn", state: "VA" };
    expect(cityRulesFor(me({ place: ashburn }), [rule]).inPlace.map((r) => r.id)).toEqual(["va-rule"]);
    expect(cityRulesFor(me({ place: haywardWI }), [rule]).inPlace).toEqual([]);
  });
});
