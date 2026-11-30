/**
 * A visitor's answers to the three setup questions, kept only in their own browser (no account, nothing sent to us).
 * The answers decide which sections of their page come first; nothing is ever hidden.
 */

export type Care = "jobs" | "training" | "bill" | "environment" | "nearby" | "money" | "say" | "business";
export type Situation = "working" | "looking" | "student" | "veteran" | "retired";
export type Education = "hs" | "some" | "degree" | "trade";
export type WorkKind = "electrical" | "construction" | "mechanical" | "operations" | "network" | "planning" | "office";
export type Radius = 5 | 15 | 30 | "state";
export type Relation = "live" | "work" | "both";
export type Home = "rent" | "own";
export type Language = "en" | "es" | "zh" | "vi" | "tl";

export type Place = { label: string; city: string; state: string; lat: number; lon: number; zip?: string };

export type Profile = {
  place: Place | null;
  relation: Relation;
  radius: Radius;
  /** What the visitor cares about, in the order they picked. */
  cares: Care[];
  situation?: Situation;
  education?: Education;
  work: WorkKind[];
  home?: Home;
  language: Language;
};

/** A section of the visitor's page. "deal" is the city's deal (the "money" answer). */
export type ForYouSection = "jobs" | "training" | "bill" | "environment" | "nearby" | "deal" | "say" | "business";

export const CARE_LABEL: Record<Care, string> = {
  jobs: "Finding a job",
  training: "Training or switching careers",
  bill: "My electric bill",
  environment: "Water and environment",
  nearby: "What's being built near my home",
  money: "My city's money and benefits",
  say: "Having a say",
  business: "Starting or growing a local business",
};

export const CARE_HINT: Record<Care, string> = {
  jobs: "Openings near you that fit your background",
  training: "Paid apprenticeships and free programs",
  bill: "Your utility and what data centers mean for rates",
  environment: "Water use, backup diesel generators, air permits",
  nearby: "Nearest sites, what stage they're in, construction",
  money: "Benefit packages, taxes and fees your city gets",
  say: "Upcoming council votes and how to comment",
  business: "Small business grants and contracts tied to projects",
};

/** Short chip words for each care. */
const CARE_CHIP: Record<Care, string> = {
  jobs: "Finding a job",
  training: "Training",
  bill: "Electric bill",
  environment: "Water and environment",
  nearby: "Building near me",
  money: "City's money",
  say: "Having a say",
  business: "Local business",
};

export const SITUATION_LABEL: Record<Situation, string> = {
  working: "Working",
  looking: "Looking for work",
  student: "Student",
  veteran: "Veteran",
  retired: "Retired",
};

export const EDUCATION_LABEL: Record<Education, string> = {
  hs: "High school / GED",
  some: "Some college or a certificate",
  degree: "College degree",
  trade: "Trade license or union member",
};

export const WORK_LABEL: Record<WorkKind, string> = {
  electrical: "Electrical",
  construction: "Construction",
  mechanical: "Cooling and HVAC",
  operations: "Data center technician",
  network: "Network and hardware",
  planning: "Engineering and planning",
  office: "Office and business",
};

export const HOME_LABEL: Record<Home, string> = { rent: "Renter", own: "Homeowner" };
export const LANGUAGE_LABEL: Record<Language, string> = { en: "English", es: "Español", zh: "中文", vi: "Tiếng Việt", tl: "Tagalog" };
export const RADII: Radius[] = [5, 15, 30, "state"];
export const radiusLabel = (r: Radius) => (r === "state" ? "My whole state" : `${r} mi`);

export const EMPTY_PROFILE: Profile = { place: null, relation: "live", radius: 15, cares: [], work: [], language: "en" };

/** The order of the "also near you" sections when the visitor didn't pick them. */
const DEFAULT_ORDER: ForYouSection[] = ["jobs", "training", "deal", "nearby", "environment", "bill", "say", "business"];
const CARE_SECTION: Record<Care, ForYouSection> = {
  jobs: "jobs",
  training: "training",
  bill: "bill",
  environment: "environment",
  nearby: "nearby",
  money: "deal",
  say: "say",
  business: "business",
};

const pick = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
const pickAll = <T extends string>(value: unknown, allowed: readonly T[]): T[] =>
  Array.isArray(value) ? [...new Set(value.map((v) => pick(v, allowed)).filter((v): v is T => v !== undefined))] : [];

function parsePlace(value: unknown): Place | null {
  if (!value || typeof value !== "object") return null;
  const p = value as Record<string, unknown>;
  const lat = p.lat;
  const lon = p.lon;
  if (typeof lat !== "number" || typeof lon !== "number" || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  if (typeof p.label !== "string" || typeof p.city !== "string" || typeof p.state !== "string") return null;
  return { label: p.label, city: p.city, state: p.state, lat, lon, ...(typeof p.zip === "string" ? { zip: p.zip } : {}) };
}

/** Reads stored answers, keeping only values the app knows. Anything else is dropped, never trusted. */
export function parseProfile(text: string | null | undefined): Profile | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const radius = RADII.includes(r.radius as Radius) ? (r.radius as Radius) : EMPTY_PROFILE.radius;
  const profile: Profile = {
    place: parsePlace(r.place),
    relation: pick(r.relation, ["live", "work", "both"] as const) ?? "live",
    radius,
    cares: pickAll(r.cares, Object.keys(CARE_LABEL) as Care[]),
    work: pickAll(r.work, Object.keys(WORK_LABEL) as WorkKind[]),
    language: pick(r.language, Object.keys(LANGUAGE_LABEL) as Language[]) ?? "en",
  };
  const situation = pick(r.situation, Object.keys(SITUATION_LABEL) as Situation[]);
  const education = pick(r.education, Object.keys(EDUCATION_LABEL) as Education[]);
  const home = pick(r.home, ["rent", "own"] as const);
  if (situation) profile.situation = situation;
  if (education) profile.education = education;
  if (home) profile.home = home;
  return profile;
}

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;
const PROFILE_KEY = "dcdash.profile.v1";
const SKIP_KEY = "dcdash.setupSkipped";

const safely = <T>(fn: () => T, fallback: T): T => {
  try {
    return fn();
  } catch {
    // Storage can be blocked (private mode, settings). The app then just asks again next visit.
    return fallback;
  }
};

export const loadProfile = (s: Storage): Profile | null => safely(() => parseProfile(s.getItem(PROFILE_KEY)), null);
export const saveProfile = (p: Profile, s: Storage) => safely(() => s.setItem(PROFILE_KEY, JSON.stringify(p)), undefined);
export const markSkipped = (s: Storage) => safely(() => s.setItem(SKIP_KEY, "1"), undefined);
export const clearProfile = (s: Storage) =>
  safely(() => {
    s.removeItem(PROFILE_KEY);
    s.removeItem(SKIP_KEY);
  }, undefined);

/** The setup shows on a first visit only: not once the visitor has answered or chosen to skip. */
export const shouldShowSetup = (s: Storage): boolean =>
  safely(() => !s.getItem(SKIP_KEY) && !parseProfile(s.getItem(PROFILE_KEY)), true);

/** The visitor's sections: what they picked first, in their order, then every other section. Nothing is dropped. */
export function sectionOrder(p: Profile): { primary: ForYouSection[]; also: ForYouSection[] } {
  const primary = [...new Set(p.cares.map((c) => CARE_SECTION[c]))];
  return { primary, also: DEFAULT_ORDER.filter((s) => !primary.includes(s)) };
}

/** What the visitor told us, as short chips for the top of their page. */
export function profileChips(p: Profile): string[] {
  const chips: string[] = [];
  if (p.place) chips.push(`${p.place.label} · ${p.radius === "state" ? "whole state" : `${p.radius} mi`}`);
  chips.push(...p.cares.map((c) => CARE_CHIP[c]));
  if (p.education) chips.push(EDUCATION_LABEL[p.education]);
  chips.push(...p.work.map((w) => WORK_LABEL[w]));
  if (p.situation) chips.push(SITUATION_LABEL[p.situation]);
  if (p.home) chips.push(HOME_LABEL[p.home]);
  return chips;
}
