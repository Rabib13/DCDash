/**
 * What a job likely asks for, read from its title alone. It's a guess, so the app labels it as one
 * ("Likely no degree") and links to the posting for the real requirements.
 */
import type { Category, Job } from "./jobfeeds";
import type { Profile, WorkKind } from "./profile";

export type Level = "trade" | "entry" | "student" | "degree" | "unknown";

export const LEVEL_LABEL: Record<Level, string> = {
  trade: "Trade or technician",
  entry: "Likely no degree",
  student: "For students",
  degree: "Degree or experience",
  unknown: "Check the posting",
};

/** Titles that usually call for a degree or several years of professional experience. Checked first. */
const DEGREE =
  /\b(engineer|engineering|architect|scientist|researcher|postdoc|counsel|attorney|paralegal|analyst|director|manager|head of|vp\b|vice president|principal|lead\b|strategist|economist|accountant|accounting|designer|developer|programmer|recruiter|superintendent|estimator|mgr|leader|executive|auditor|planner|scheduler|modeler)\b/i;
/** Trades and technician jobs, learned through apprenticeship or on the job. */
const TRADE =
  /\b(technician|technologist|tech\b|electrician|lineworker|lineman|wireman|mechanic|foreperson|foreman|apprentice|journey\w*|installer|operator|welder|pipefitter|plumber|hvac|crew)\b/i;
/** Entry jobs that often need no degree. */
const ENTRY = /\b(specialist|aide|assistant|coordinator|administrator|clerk|representative|helper|laborer|driver|intern)\b/i;

/** Internships usually ask that you're enrolled in school. */
const INTERN = /\bintern(ship)?s?\b/i;

export function jobLevel(title: string): Level {
  if (INTERN.test(title)) return "student";
  // "Tech Lead" is a senior role, not a technician; an executive assistant is an office job, not an executive.
  if (/\btech lead\b/i.test(title)) return "degree";
  if (/\bexecutive assistant\b/i.test(title)) return "entry";
  // A technician title that also says "engineer" is still a technician job ("Engineering Operations Technician").
  if (TRADE.test(title) && !/\bengineer\b/i.test(title.replace(/engineering operations technician/i, ""))) return "trade";
  if (DEGREE.test(title)) return "degree";
  if (TRADE.test(title)) return "trade";
  // An "associate" is a professional role in an office ("Commercial Associate"), an entry job on a floor ("Warehouse Associate").
  if (/\bassociate\b/i.test(title)) return /\b(warehouse|fulfillment|retail|store)\b/i.test(title) ? "entry" : "degree";
  // "Senior Associate" or "Sr Specialist" is an experienced role, not an entry job.
  if (ENTRY.test(title)) return /\b(senior|sr\.?)\b/i.test(title) ? "degree" : "entry";
  return "unknown";
}

const KIND_CATEGORIES: Record<WorkKind, Category[]> = {
  electrical: ["electrical"],
  construction: ["construction"],
  mechanical: ["mechanical", "facilities"],
  operations: ["operations", "facilities", "security"],
  network: ["network", "systems"],
  planning: ["planning", "systems"],
  office: ["other"],
};

export function workKindsFor(kinds: WorkKind[]): Set<Category> {
  return new Set(kinds.flatMap((k) => KIND_CATEGORIES[k]));
}

/** Whether a job suits the visitor's education and the kinds of work they picked. No answers: every job fits. */
export function fitsProfile(job: Job, p: Profile): boolean {
  if (p.work.length > 0 && !workKindsFor(p.work).has(job.category)) return false;
  const level = jobLevel(job.title);
  if ((p.education === "hs" || p.education === "some" || p.education === "trade") && level === "degree") return false;
  // Internships are for people in school: shown to students and people in college, not to someone done with school.
  if (level === "student" && (p.education === "hs" || p.education === "trade") && p.situation !== "student") return false;
  return true;
}
