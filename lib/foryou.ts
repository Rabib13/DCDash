/**
 * The content of a visitor's own page, worked out from their answers and the sourced data.
 * Pure functions, so every section can be tested without a browser.
 */
import type { Job } from "./jobfeeds";
import { jobLevel, fitsProfile, type Level } from "./jobtags";
import { coverageFor, distanceMiles, nearby, type Coverage } from "./places";
import type { ForYouSection, Profile, WorkKind } from "./profile";
import { CITY_CENTER, sitePosition } from "./sites";
import type { Fact, Pathway, Site } from "./types";

/** Every city we know is in the Bay Area, California. */
const STATE = "CA";

/** A Bay Area city's center as a point, or null if we don't know it. */
export function cityPoint(city: string): { lat: number; lon: number; state: string } | null {
  const c = CITY_CENTER[city];
  return c ? { lat: c[1], lon: c[0], state: STATE } : null;
}

/**
 * Where a program, vote or rule is: its own coordinates and state when the data gives them (anywhere in the US), else a
 * Bay Area city we know. An entry with no state is in California.
 */
export function locateEntry(x: { city: string; state?: string; lat?: number; lon?: number }): { lat: number; lon: number; state: string } | null {
  if (typeof x.lat === "number" && typeof x.lon === "number" && x.state) return { lat: x.lat, lon: x.lon, state: x.state };
  return (x.state ?? STATE) === STATE ? cityPoint(x.city) : null;
}

const LEVEL_RANK: Record<Level, number> = { trade: 0, entry: 1, student: 2, unknown: 3, degree: 4 };

export type JobMatch = { job: Job; miles: number; level: Level };

/**
 * Jobs in the visitor's range that fit their answers: nearest first, and for someone without a degree, trade
 * and entry jobs before the rest. `covered` is false where we don't read local jobs yet.
 */
export function jobsFor(p: Profile, jobs: Job[]): { covered: boolean; matches: JobMatch[]; beyond: JobMatch[] } {
  // We read the big employers' boards across the US, so any US place is covered; a place with no state isn't.
  if (!p.place || !p.place.state) return { covered: false, matches: [], beyond: [] };
  const home = p.place;
  const matches: JobMatch[] = [];
  const beyond: JobMatch[] = [];
  for (const job of jobs) {
    const pt = job.city ? cityPoint(job.city) : job.place ?? null;
    if (!pt || !fitsProfile(job, p)) continue;
    const miles = distanceMiles([home.lat, home.lon], [pt.lat, pt.lon]);
    const m = { job, miles, level: jobLevel(job.title) };
    if (p.radius === "state") {
      if (pt.state === home.state) matches.push(m);
      continue;
    }
    // "A bit farther away" stays within reach: 30 miles, or three times the visitor's distance, at most 60 miles.
    if (miles > p.radius) {
      if (miles <= Math.min(Math.max(p.radius * 3, 30), 60)) beyond.push(m);
    } else matches.push(m);
  }
  const byLevel = p.education && p.education !== "degree";
  matches.sort((a, b) => (byLevel ? LEVEL_RANK[a.level] - LEVEL_RANK[b.level] : 0) || a.miles - b.miles || a.job.title.localeCompare(b.job.title));
  // When nothing fits inside the radius, the closest fitting jobs just outside it are worth showing.
  beyond.sort((a, b) => a.miles - b.miles || a.job.title.localeCompare(b.job.title));
  return { covered: true, matches, beyond: matches.length ? [] : beyond.slice(0, 3) };
}

/** Training programs in range, nearest first. */
export function trainingFor(p: Profile, pathways: Pathway[]): { item: Pathway & { lat: number; lon: number; state: string }; miles: number }[] {
  if (!p.place) return [];
  const located = pathways.flatMap((pw) => {
    const pt = locateEntry(pw);
    return pt ? [{ ...pw, ...pt }] : [];
  });
  return nearby(p.place, located, p.radius);
}

/** Data centers in range, nearest first. */
export function nearbySites(p: Profile, sites: Site[]): { site: Site; miles: number }[] {
  if (!p.place) return [];
  const located = sites.map((site) => {
    const [lon, lat] = sitePosition(site, sites).lngLat;
    return { site, lat, lon, state: site.state ?? STATE };
  });
  return nearby(p.place, located, p.radius).map(({ item, miles }) => ({ site: item.site, miles }));
}

/** How far we'll look for "nearest" sites when none are within the visitor's distance. Past this, they aren't near. */
const FALLBACK_MILES: number = 50;

export type SiteNear = { site: Site; miles: number };

const listWords = (parts: string[]) =>
  parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;

/** "Nearest data centers: 4 in Hayward and 1 in Fremont, about 17 mi away" */
export function nearestLabel(list: SiteNear[]): string {
  const byCity = new Map<string, number>();
  for (const { site } of list) byCity.set(site.city, (byCity.get(site.city) ?? 0) + 1);
  return `Nearest data centers: ${listWords([...byCity].map(([c, n]) => `${n} in ${c}`))}, about ${Math.round(list[0].miles)} mi away`;
}

/**
 * The sites the visitor's page talks about: those within their distance, or, when there are none, the nearest
 * cluster (within 5 miles of the nearest one, up to 6), labeled with where and how far. Never sites far away.
 */
export function sitesForPage(p: Profile, sites: Site[]): { list: SiteNear[]; within: boolean; label: string | null } {
  const within = nearbySites(p, sites);
  if (within.length || !p.place) return { list: within, within: true, label: null };
  const all = nearbySites({ ...p, radius: FALLBACK_MILES as Profile["radius"] }, sites); // a wider look than any radius the visitor picks
  if (!all.length) return { list: [], within: false, label: null };
  const list = all.filter((n) => n.miles <= all[0].miles + 5).slice(0, 6);
  return { list, within: false, label: nearestLabel(list) };
}

/** The badge at the top of the visitor's page, true to what is actually within their distance. */
export function coverageHere(
  p: Profile,
  have: { sitesWithin: number; jobs: number | null; training: number; nearest: string | null },
): Coverage {
  const base = coverageFor(p.place!);
  if (base.level === "early" || have.sitesWithin > 0) return base;
  const present = [have.jobs ? "Jobs" : null, have.training ? "training" : null].filter(Boolean) as string[];
  const label = present.length ? `${listWords(present).replace(/^./, (c) => c.toUpperCase())} here` : "Some coverage here";
  const within = p.radius === "state" ? "in your state" : `within ${p.radius} mi`;
  return { level: "partial", label, detail: `No data centers on our map ${within}.${have.nearest ? ` ${have.nearest}.` : ""}` };
}

type MoreSource = { publisher: string; url: string; published: string; quote: string };
export type LocalBenefit = { id: string; place: string; state?: string; value: string; quote: string; quotes?: string[]; url: string; publisher: string; published?: string; status?: string; more?: MoreSource[]; checked: string };
export type DealItem = {
  value: string;
  where: string;
  siteId?: string;
  quote?: string;
  note?: string;
  status?: string;
  source: { label: string; url: string } | null;
  more?: { label: string; url: string }[];
  items?: { label: string; amount: number; quote: string }[];
  /** More quotes from the same source, e.g. a fund's grant size. */
  quotes?: string[];
};
export type TakesOnItem = { site: string; siteId?: string; value: string; quote?: string; source?: { label: string; url: string } | null };
export type TakesOn = { topic: "backup" | "water" | "power" | "rates"; label: string; status: "disclosed" | "not_disclosed"; items: TakesOnItem[] };

const factSource = (site: Site, fact: Fact, sources: Record<string, { publisher: string; url: string; published?: string }>) => {
  const s = sources[fact.sources[0]];
  return s ? { label: `${s.publisher}${s.published ? `, ${s.published}` : ""}`, url: s.url } : null;
};

/** What the visitor's area gets from nearby data centers, and what it takes on. Unknowns are marked, never guessed. */
export function dealFor(
  p: Profile,
  sites: Site[],
  local: LocalBenefit[],
  sources: Record<string, { publisher: string; url: string; published?: string }> = {},
): { sites: Site[]; gets: DealItem[]; takesOn: TakesOn[]; within: boolean; label: string | null } {
  const forPage = sitesForPage(p, sites);
  const near = forPage.list.map((n) => n.site);
  // Citywide items count for the cities of the sites in play and the visitor's own city, matched by state too.
  const cities = new Set(near.map((s) => `${s.city}|${s.state ?? STATE}`));
  if (p.place) cities.add(`${p.place.city}|${p.place.state}`);
  const gets: DealItem[] = [
    ...near
      .filter((s) => s.facts.community_benefits)
      .map((s) => {
        const f = s.facts.community_benefits!;
        return { value: String(f.value), where: `${s.name}, ${s.city}`, siteId: s.id, quote: f.quote, quotes: f.quotes, note: f.note, items: f.items, source: factSource(s, f, sources) };
      }),
    ...local
      .filter((b) => cities.has(`${b.place}|${b.state ?? STATE}`))
      .map((b) => ({
        value: b.value,
        where: b.place,
        quote: b.quote,
        quotes: b.quotes,
        status: b.status,
        source: { label: `${b.publisher}${b.published ? `, ${b.published}` : ""}`, url: b.url },
        more: b.more?.map((m) => ({ label: `${m.publisher}, ${m.published}`, url: m.url })),
      })),
  ];
  // Every site-level fact on a topic, each with its site, words and source. A fact repeated across sites (a
  // city-wide rate figure) shows once, naming every site.
  type Pick = { key: string; label?: string; when?: (v: string) => boolean };
  const collect = (label: TakesOn["label"], topic: TakesOn["topic"], picks: Pick[]): TakesOn => {
    const items: TakesOnItem[] = [];
    for (const s of near) {
      for (const pk of picks) {
        const f = s.facts[pk.key];
        if (!f || (pk.when && !pk.when(String(f.value)))) continue;
        const value = `${pk.label ? `${pk.label}: ` : ""}${f.value}`;
        const same = items.find((i) => i.value === value);
        if (same) same.site = `${same.site}, ${s.name}`;
        else items.push({ site: s.name, siteId: s.id, value, quote: f.quote, source: factSource(s, f, sources) });
      }
    }
    return { topic, label, status: items.length ? "disclosed" : "not_disclosed", items };
  };
  const generators = (v: string) => /generator|backup/i.test(v);
  const takesOn = [
    collect("Backup generators", "backup", [
      { key: "power_source", when: generators },
      { key: "air_permit", label: "Air permit", when: generators },
      { key: "energy_commission", label: "Energy Commission generator filing" },
    ]),
    collect("Water", "water", [{ key: "water" }]),
    collect("Power and the grid", "power", [
      { key: "utility", label: "Utility" },
      { key: "grid_upgrades", label: "Grid upgrades" },
      { key: "power_source", label: "Power", when: (v) => !generators(v) },
    ]),
    collect("Electric rates", "rates", [{ key: "local_rates" }]),
  ];
  return { sites: near, gets, takesOn, within: forPage.within, label: forPage.label };
}

/** One line on the visitor's page about their area's deal. Never "from 0 data centers". */
export function dealSummary(deal: { sites: Site[]; gets: DealItem[]; within?: boolean; label?: string | null }, p: Profile): string {
  const within = p.radius === "state" ? "in your state" : `within ${p.radius} miles`;
  const benefits = deal.gets.length > 0 ? `${deal.gets.length} documented benefit${deal.gets.length === 1 ? "" : "s"}` : "No documented benefits yet";
  if (deal.within === false && deal.sites.length > 0 && deal.label) {
    return `No data centers on our map ${within}. ${deal.label}, with ${benefits.replace(/^No/, "no")}.`;
  }
  if (deal.sites.length === 0) {
    return `No data centers on our map ${within}${deal.gets.length ? `, but ${benefits.toLowerCase()} from your city's own rules` : ""}.`;
  }
  return `${benefits} from ${deal.sites.length} data center${deal.sites.length === 1 ? "" : "s"} ${within}, and what the area takes on.`;
}

export type Vote = {
  id: string;
  city: string;
  /** Outside California, the vote's state and coordinates. */
  state?: string;
  lat?: number;
  lon?: number;
  date: string;
  body: string;
  title: string;
  how?: string;
  agendaUrl?: string;
  url: string;
  publisher: string;
  quote: string;
  checked: string;
};

/** Votes coming up in the visitor's range, soonest first. Past votes drop off. */
export function upcomingVotes(p: Profile, votes: Vote[], now: Date = new Date()): Vote[] {
  if (!p.place) return [];
  const today = now.toISOString().slice(0, 10);
  const located = votes.flatMap((v) => {
    const pt = locateEntry(v);
    return pt && v.date >= today ? [{ ...v, ...pt }] : [];
  });
  return nearby(p.place, located, p.radius)
    .map(({ item }) => item)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(({ lat, lon, state, ...v }) => v); // eslint-disable-line @typescript-eslint/no-unused-vars
}

/** Benefit items that name small businesses, for the "local business" answer. */
export function businessItems(deal: { gets: DealItem[] }): DealItem[] {
  const BUSINESS = /small business|local business|contract/i;
  return deal.gets.flatMap((g): DealItem[] => {
    // A package with quoted line items: only its business lines, each in the document's own words.
    if (g.items?.length)
      return g.items
        .filter((i) => BUSINESS.test(i.label))
        .map((i) => ({ ...g, value: `${i.label}: $${i.amount.toLocaleString("en-US")}`, quote: i.quote, note: undefined, items: undefined }));
    return BUSINESS.test(`${g.value} ${g.note ?? ""}`) ? [g] : [];
  });
}

/** What each "takes on" topic is called when it isn't on record. */
const GAP_NAME: Record<TakesOn["topic"], string> = {
  water: "water use",
  backup: "backup generator details",
  power: "which utility powers them",
  rates: "effect on electric rates",
};
const SECTION_TOPICS: Partial<Record<ForYouSection, TakesOn["topic"][]>> = { environment: ["water", "backup"], bill: ["power", "rates"] };

/**
 * Which sections have something real to show, and one plain list of what isn't on record yet. A section that
 * would only say "not disclosed" is left out and named in that list instead, the visitor's picked topics first.
 */
export function pageGaps(
  p: Profile,
  d: { deal: { gets: DealItem[]; takesOn: TakesOn[] }; sites: SiteNear[]; votes: Vote[]; business: DealItem[]; covered: boolean; regional?: number },
): { show: Record<ForYouSection, boolean>; notOnRecord: string[] } {
  const disclosed = (t: TakesOn["topic"]) => d.deal.takesOn.find((x) => x.topic === t)?.status === "disclosed";
  const missing: Record<ForYouSection, string[]> = {
    jobs: [],
    training: [],
    deal: d.deal.gets.length || d.deal.takesOn.some((t) => t.status === "disclosed") ? [] : ["community benefits"],
    nearby: d.sites.length ? [] : ["data centers near you"],
    environment: SECTION_TOPICS.environment!.filter((t) => !disclosed(t)).map((t) => GAP_NAME[t]),
    bill: SECTION_TOPICS.bill!.filter((t) => !disclosed(t)).map((t) => GAP_NAME[t]),
    say: d.votes.length ? [] : ["upcoming votes"],
    business: d.business.length ? [] : ["business grants"],
  };
  const show = {} as Record<ForYouSection, boolean>;
  for (const s of Object.keys(missing) as ForYouSection[]) {
    const parts = SECTION_TOPICS[s]?.length ?? 1;
    show[s] = s === "jobs" || s === "training" ? true : missing[s].length < parts;
  }
  if (d.regional) show.bill = true;
  // Early coverage: the deal section explains we haven't researched the area, which is worth saying.
  if (!d.covered) show.deal = true;
  const order = [...new Set([...p.cares.map((c) => (c === "money" ? "deal" : c) as ForYouSection), ...(Object.keys(missing) as ForYouSection[])])];
  return { show, notOnRecord: order.flatMap((s) => missing[s]) };
}

/** A site's size and sourced job counts in one line, e.g. "48 MW · 300 construction jobs". Unknowns are left out. */
export function siteLine(site: Site): string {
  const f = site.facts;
  const num = (x: Fact | undefined) => (x ? `${x.value}${x.upTo ? `–${x.upTo}` : ""}` : null);
  return [
    num(f.capacity_mw) && `${num(f.capacity_mw)} MW`,
    num(f.construction_jobs) && `${num(f.construction_jobs)} construction jobs`,
    num(f.permanent_jobs) && `${num(f.permanent_jobs)} permanent jobs`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export type RegionalFact = {
  id: string;
  /** "PG&E", "SVP" (Silicon Valley Power), or "CA" for all of California. */
  utility: string;
  topic: string;
  status?: "decided" | "disputed" | "not_decided";
  value: string;
  quotes: string[];
  note?: string;
  publisher: string;
  url: string;
  published: string;
  checked: string;
  /** For a disputed claim: who challenged it, and where. */
  challenge?: { value: string; quote: string; publisher: string; url: string; published: string };
};

/** Cities in our area with their own city-owned utility, so PG&E's rules don't reach their bills. */
const CITY_UTILITY: Record<string, string> = {
  "Santa Clara": "Silicon Valley Power",
  "Palo Alto": "City of Palo Alto Utilities",
  Alameda: "Alameda Municipal Power",
  Pittsburg: "Pittsburg Power Company",
};

/** The utility that serves the visitor's city: "PG&E", "SVP", another city-owned utility, or null outside our area. */
export function utilityFor(p: Profile): string | null {
  if (!p.place || coverageFor(p.place).level !== "full" || p.place.state !== "CA") return null;
  const own = CITY_UTILITY[p.place.city];
  return own === "Silicon Valley Power" ? "SVP" : own ?? "PG&E";
}

/** Region-wide facts that reach the visitor's bill: their utility's, plus California-wide ones. */
export function regionalFor(p: Profile, facts: RegionalFact[]): RegionalFact[] {
  const utility = utilityFor(p);
  if (!utility) return [];
  return facts.filter((f) => f.utility === utility || f.utility === "CA");
}

/** The bill card: what's decided, what's disputed, and what isn't decided yet, for the visitor's utility. */
export function billFacts(p: Profile, facts: RegionalFact[]): { decided: RegionalFact[]; disputed: RegionalFact[]; notDecided: RegionalFact[] } {
  const mine = regionalFor(p, facts);
  return {
    decided: mine.filter((f) => (f.status ?? "decided") === "decided"),
    disputed: mine.filter((f) => f.status === "disputed"),
    notDecided: mine.filter((f) => f.status === "not_decided"),
  };
}

export type CityRule = { id: string; city: string; state?: string; status: "in_place" | "proposed"; vote?: string; value: string; quotes: string[]; publisher: string; url: string; published: string; checked: string };

/** The visitor's city's rules on data centers: in place, and proposed ones labeled with their vote ("Proposed, vote Dec 8"). */
export function cityRulesFor(p: Profile, rules: CityRule[]): { inPlace: CityRule[]; proposed: (CityRule & { label: string })[] } {
  // The same city name in another state is another place: Hayward, WI never gets Hayward, California's rules.
  const mine = rules.filter((r) => p.place && r.city === p.place.city && (r.state ?? STATE) === p.place.state);
  return {
    inPlace: mine.filter((r) => r.status === "in_place"),
    proposed: mine
      .filter((r) => r.status === "proposed")
      .map((r) => {
        const [, m, d] = (r.vote ?? "").split("-").map(Number);
        return { ...r, label: r.vote ? `Proposed, vote ${MONTH_NAME[m - 1]} ${d}` : "Proposed" };
      }),
  };
}

type Range = { low: number; high: number };
const rangeText = (r: Range) => (r.high > r.low ? `${r.low}–${r.high}` : `${r.low}`);

/**
 * Jobs the data centers within the visitor's distance say they'll bring, from their filings: each site's permanent
 * and construction jobs with its source, and the totals. Never the "nearest" sites shown when none are in range.
 */
export function filingJobs(
  p: Profile,
  sites: Site[],
  sources: Record<string, { publisher: string; url: string; published?: string }>,
): { items: { siteId: string; site: string; text: string; source: { label: string; url: string } | null }[]; totals: { permanent: Range; construction: Range }; label: string } {
  const totals = { permanent: { low: 0, high: 0 }, construction: { low: 0, high: 0 } };
  const items = nearbySites(p, sites).flatMap(({ site }) => {
    const parts: string[] = [];
    let source: { label: string; url: string } | null = null;
    for (const [key, word, total] of [["permanent_jobs", "permanent", totals.permanent], ["construction_jobs", "during construction", totals.construction]] as const) {
      const f = site.facts[key];
      const low = Number(f?.value);
      if (!f || !Number.isFinite(low)) continue;
      const r = { low, high: f.upTo ?? low };
      total.low += r.low;
      total.high += r.high;
      parts.push(`${rangeText(r)} ${word}`);
      source ??= factSource(site, f, sources);
    }
    return parts.length ? [{ siteId: site.id, site: site.name, text: parts.join(", "), source }] : [];
  });
  const label = items.length
    ? `From filings: ${rangeText(totals.permanent)} permanent and ${rangeText(totals.construction)} construction jobs at ${items.length} site${items.length === 1 ? "" : "s"} near you`
    : "";
  return { items, totals, label };
}

/** The kinds of work a program leads to, read from its name. Used to put programs for the visitor's picks first. */
const WORK_WORDS: [WorkKind, RegExp][] = [
  ["electrical", /wireman|electric|electrician|lineworker|lineman/i],
  ["mechanical", /hvac|air condition|refrigeration|pipe|plumb|sheet metal|mechanical|environmental control/i],
  ["network", /network|it support|sound and communication|low-voltage|fiber|cabling|comptia|data cent(er|re) tech/i],
  ["operations", /facilit|maintenance|data cent(er|re)|operations|building automation|critical/i],
  ["construction", /trades|construction|pre-apprentice|build/i],
  ["planning", /project manage|planning|scheduling/i],
  ["office", /office|administrat|business/i],
];
export function pathwayWork(p: { name: string }): WorkKind[] {
  return WORK_WORDS.filter(([, re]) => re.test(p.name)).map(([k]) => k);
}

/**
 * Programs with no fixed place (online, statewide, or wherever a company has openings), for "Anywhere / online".
 * Never sorted by distance: a veteran sees veterans' programs first, someone starting out no-experience programs
 * first, then programs for the work they picked.
 */
export function anywhereWays(p: Profile, pathways: Pathway[]): Pathway[] {
  const starting = p.education === "hs" || p.education === "some";
  const score = (w: Pathway) =>
    (p.situation === "veteran" && w.kind === "veterans" ? 4 : 0) +
    (starting && w.noExperience ? 2 : 0) +
    (p.work.length > 0 && pathwayWork(w).some((k) => p.work.includes(k)) ? 1 : 0);
  // Job centers and workforce boards serve one state; every one we list so far is California's.
  const inReach = (w: Pathway) => w.kind !== "workforce" || p.place?.state === "CA";
  return pathways.filter((w) => cityPoint(w.city) === null && inReach(w)).sort((a, b) => score(b) - score(a));
}

const KIND_ORDER: Pathway["kind"][] = ["apprenticeship", "pre-apprenticeship", "college", "training", "certificate", "company", "workforce", "veterans"];

/**
 * Ways in for the visitor: one of each kind first, nearest within each kind, then the rest. Programs for the kinds
 * of work they picked come first; a veteran sees veterans' programs first, someone just starting sees no-experience
 * programs first, and someone with a trade license skips pre-apprenticeships.
 */
export function waysFor(p: Profile, pathways: Pathway[]): { item: Pathway & { lat: number; lon: number; state: string }; miles: number }[] {
  const located = trainingFor(p, pathways).filter(({ item }) => !(p.education === "trade" && item.kind === "pre-apprenticeship"));
  const matches = (w: Pathway) => p.work.length > 0 && pathwayWork(w).some((k) => p.work.includes(k));
  const starting = p.education === "hs" || p.education === "some";
  const boosted = (w: Pathway) => (p.situation === "veteran" && w.kind === "veterans") || (starting && (w.kind === "pre-apprenticeship" || w.noExperience === true));
  const firsts = KIND_ORDER.flatMap((kind) => {
    const ofKind = located.filter(({ item }) => item.kind === kind);
    if (!ofKind.length) return [];
    return [ofKind.find(({ item }) => matches(item)) ?? ofKind[0]];
  }).sort(
    (a, b) =>
      Number(boosted(b.item)) - Number(boosted(a.item)) ||
      Number(matches(b.item)) - Number(matches(a.item)) ||
      KIND_ORDER.indexOf(a.item.kind) - KIND_ORDER.indexOf(b.item.kind),
  );
  const rest = located.filter((w) => !firsts.includes(w)).sort((a, b) => Number(matches(b.item)) - Number(matches(a.item)) || a.miles - b.miles);
  return [...firsts, ...rest];
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_NAME = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * The date a program's status line gives for acting on it: a deadline ("close November 30, 2026", "apply by Feb 8,
 * 2027"), or else a start date ("starts Feb 22, 2027"). Only full dates count; "June 2027" is too vague to show.
 */
export function statusDate(status: string | undefined): { date: string; label: string } | null {
  if (!status) return null;
  const DATE = "([A-Z][a-z]+)\\.? (\\d{1,2}), (\\d{4})";
  const find = (cue: string, verb: string) => {
    const m = new RegExp(`${cue}[^.;]*?${DATE}`, "i").exec(status);
    if (!m) return null;
    const month = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    if (month < 0) return null;
    return { date: `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`, label: `${verb} ${MONTH_NAME[month]} ${Number(m[2])}` };
  };
  return find("apply by", "Apply by") ?? find("(?:close|closes|deadline|due)", "Closes") ?? find("(?:start|starts|begins)", "Starts");
}

/** How well a program fits the visitor's answers, for ordering. */
function wayFit(p: Profile, w: Pathway): number {
  const starting = p.education === "hs" || p.education === "some";
  return (
    (p.situation === "veteran" && w.kind === "veterans" ? 4 : 0) +
    (starting && (w.noExperience || w.kind === "pre-apprenticeship") ? 2 : 0) +
    (p.work.length > 0 && pathwayWork(w).some((k) => p.work.includes(k)) ? 1 : 0)
  );
}

export type OpenNow = { item: Pathway; date: string; label: string };

/**
 * "Open now": programs with a deadline or start date still ahead, nearby or with no fixed place. At most 2, the
 * best fit for the visitor first, then the soonest. A program drops off the day after its date.
 */
export function openNow(p: Profile, pathways: Pathway[], now: Date = new Date()): OpenNow[] {
  const today = now.toISOString().slice(0, 10);
  const reachable = new Set([...trainingFor(p, pathways).map((w) => w.item.id), ...anywhereWays(p, pathways).map((w) => w.id)]);
  return pathways
    // Veterans' programs are offered as open now only to veterans.
    .filter((w) => reachable.has(w.id) && (w.kind !== "veterans" || p.situation === "veteran"))
    .flatMap((item) => {
      const d = statusDate(item.status);
      return d && d.date >= today ? [{ item, ...d }] : [];
    })
    .sort((a, b) => wayFit(p, b.item) - wayFit(p, a.item) || a.date.localeCompare(b.date))
    .slice(0, 2);
}

export type RouteGroup = {
  kind: Pathway["kind"];
  label: string;
  /** Only when the nearest program's page gives one. Never made up. */
  length: string | null;
  free: boolean;
  count: number;
  items: { item: Pathway & { lat: number; lon: number; state: string }; miles: number }[];
};

const ROUTE_LABEL: Record<Pathway["kind"], string> = {
  apprenticeship: "Apprenticeship",
  "pre-apprenticeship": "Pre-apprenticeship",
  college: "Community college program",
  training: "Short training course",
  certificate: "Certificate",
  company: "Company program",
  veterans: "For veterans",
  workforce: "Workforce / job center",
};
const ROUTE_ORDER_START: Pathway["kind"][] = ["apprenticeship", "pre-apprenticeship", "college", "training", "workforce", "certificate", "company", "veterans"];
const ROUTE_ORDER_DEGREE: Pathway["kind"][] = ["certificate", "company", "college", "training", "workforce", "apprenticeship", "pre-apprenticeship", "veterans"];

/**
 * "Long-term routes": nearby programs grouped by type of route, up to 4 rows, each with its 3 nearest programs.
 * Someone with a diploma or less sees apprenticeships, pre-apprenticeships and college first; someone with a degree
 * sees certificates and company programs first; a veteran sees veterans' programs first.
 */
export function routeGroups(p: Profile, pathways: Pathway[]): RouteGroup[] {
  const located = trainingFor(p, pathways).filter(({ item }) => !(p.education === "trade" && item.kind === "pre-apprenticeship"));
  const order = [...(p.education === "degree" ? ROUTE_ORDER_DEGREE : ROUTE_ORDER_START)];
  if (p.situation === "veteran") order.unshift(...order.splice(order.indexOf("veterans"), 1));
  return order
    .flatMap((kind): RouteGroup[] => {
      const all = located.filter(({ item }) => item.kind === kind);
      if (!all.length) return [];
      const paid = all.every(({ item }) => item.paid);
      return [
        {
          kind,
          label: kind === "apprenticeship" && paid ? "Apprenticeship · paid while you learn" : ROUTE_LABEL[kind],
          length: all[0].item.length ?? null,
          free: all.every(({ item }) => item.free),
          count: all.length,
          items: all.slice(0, 3),
        },
      ];
    })
    .slice(0, 4);
}

export type ShareInput = {
  radius: Profile["radius"];
  city: string;
  /** null while jobs load. */
  jobs: { covered: boolean; count: number } | null;
  openNow: number;
  sitesWithin: number;
  benefits: number;
  bill: "decided" | "disputed" | "not_decided" | "none";
};

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * "Your share": the visitor's answer in one line, before any section. Each part names the section it sums up,
 * so it can link there. Zeros are said plainly, never hidden.
 */
export function yourShare(s: ShareInput): { lead: string; parts: { text: string; section: ForYouSection }[] } {
  const jobs = !s.jobs
    ? "Jobs loading…"
    : !s.jobs.covered
      ? "Local jobs not read here yet"
      : s.jobs.count
        ? `${count(s.jobs.count, "job", "jobs")} you could apply for`
        : "No open jobs that fit you";
  const BILL = { decided: "see what's decided", disputed: "effect disputed", not_decided: "not decided yet", none: "nothing on record" };
  return {
    lead: s.radius === "state" ? "In your state:" : `Within ${s.radius} mi:`,
    parts: [
      { text: jobs, section: "jobs" },
      { text: s.openNow ? `${count(s.openNow, "program", "programs")} open now` : "No programs open now", section: "training" },
      { text: s.sitesWithin ? count(s.sitesWithin, "data center", "data centers") : "No data centers on our map", section: "nearby" },
      { text: s.benefits ? `${count(s.benefits, "documented benefit", "documented benefits")} to ${s.city}` : "No documented benefits yet", section: "deal" },
      { text: `Your bill: ${BILL[s.bill]}`, section: "bill" },
    ],
  };
}

/**
 * The next thing to do about a program, in the program's own terms: its upcoming date, or its own status words,
 * or a plain "No dates posted" when its page gives none (or only dates that have passed).
 */
export function nextStep(w: Pathway, now: Date = new Date()): string {
  const d = statusDate(w.status);
  if (d) return d.date >= now.toISOString().slice(0, 10) ? d.label : "No dates posted; check the program's page";
  return w.status ?? "No dates posted; check the program's page";
}
