/**
 * The visitor's briefing: one lead story, two more, and four "Your share" tiles, chosen from the sourced data.
 * Headlines are built from data fields only, in the sources' own terms; nothing is claimed that a source doesn't say.
 *
 * Ranking: anything dated in the next 7 days (a vote, a deadline, a class start) beats everything, soonest first;
 * then what fits the visitor's answers; then what's biggest.
 */
import type { Job } from "./jobfeeds";
import {
  anywhereWays,
  billFacts,
  cityRulesFor,
  dealFor,
  filingJobs,
  jobsFor,
  openNow,
  sitesForPage,
  upcomingVotes,
  type CityRule,
  type LocalBenefit,
  type RegionalFact,
  type Vote,
} from "./foryou";
import { coverageFor } from "./places";
import type { ForYouSection, Profile } from "./profile";
import type { Pathway, Site } from "./types";

export type BriefingInput = {
  profile: Profile;
  /** null while jobs load. */
  jobs: Job[] | null;
  pathways: Pathway[];
  votes: Vote[];
  local: LocalBenefit[];
  rules: CityRule[];
  regional: RegionalFact[];
  sites: Site[];
  sources: Record<string, { publisher: string; url: string; published?: string }>;
};

export type StoryAction = { label: string; href?: string; section?: ForYouSection };
export type Story = {
  id: string;
  kind: "vote" | "deadline" | "jobs" | "filed" | "rule" | "benefit" | "program";
  /** Topic and date, in capitals: "VOTE · DEC 1". */
  kicker: string;
  headline: string;
  context: string;
  date?: string;
  /** "Today", "Tomorrow", "In 3 days", when dated. */
  countdown?: string;
  actions: StoryAction[];
  source: { label: string; url: string } | null;
  score: number;
};

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDate = (iso: string) => {
  const [, m, d] = iso.split("-").map(Number);
  return `${MONTH[m - 1]} ${d}`;
};
const today = (now: Date) => now.toISOString().slice(0, 10);

/** Whole days from today to an ISO date (0 = today). */
export function daysUntil(iso: string, now: Date): number {
  return Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${today(now)}T00:00:00Z`)) / 86_400_000);
}
/** A program's story text: its own quote, then plain tags. Never a note-like field such as "who". */
const programText = (w: Pathway) =>
  [`“${w.quote}”`, w.paid ? "Paid" : null, w.costTag ?? (w.free ? "No tuition" : null), w.noExperience ? "No experience needed" : null].filter(Boolean).join(" · ");

const countdownText = (days: number) => (days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`);

/** Dollar amounts in a text, as numbers: "$1.5 million" and "$1,500,000.00" are both 1500000. */
function amounts(text: string): number[] {
  return [...text.matchAll(/\$([\d,]+(?:\.\d+)?)\s*(million|billion)?/gi)].map((m) => {
    const n = Number(m[1].replace(/,/g, ""));
    return Math.round(n * (m[2]?.toLowerCase() === "million" ? 1e6 : m[2]?.toLowerCase() === "billion" ? 1e9 : 1));
  });
}

/** Whether every dollar amount in `text` appears in the quotes. A story never states a figure its source doesn't. */
export function amountsBacked(text: string, quotes: string[]): boolean {
  const backed = new Set(quotes.flatMap(amounts));
  return amounts(text).every((a) => backed.has(a));
}

const FIT: Record<Story["kind"], ForYouSection[]> = {
  vote: ["say"],
  deadline: ["training", "jobs"],
  jobs: ["jobs"],
  filed: ["jobs"],
  rule: ["deal"],
  benefit: ["deal", "business"],
  program: ["training"],
};

function rank(s: Omit<Story, "score" | "countdown">, p: Profile, now: Date, size: number): Story {
  const cares = p.cares.map((c) => (c === "money" ? "deal" : c)) as ForYouSection[];
  const days = s.date ? daysUntil(s.date, now) : null;
  const soon = days !== null && days >= 0 && days <= 7;
  const score = (soon ? 10_000 - days * 100 : 0) + (FIT[s.kind].some((k) => cares.includes(k)) ? 500 : 0) + Math.min(size, 100);
  return { ...s, score, ...(days !== null && days >= 0 ? { countdown: countdownText(days) } : {}) };
}

/** Every story the data supports for the visitor, best first. */
function stories(input: BriefingInput, now: Date): Story[] {
  const p = input.profile;
  const place = p.place!;
  const out: Story[] = [];

  for (const v of upcomingVotes(p, input.votes, now)) {
    out.push(
      rank(
        {
          id: `vote:${v.id}`,
          kind: "vote",
          kicker: `VOTE · ${shortDate(v.date).toUpperCase()}`,
          headline: `${v.body}, ${shortDate(v.date)}: ${v.title}`,
          context: `“${v.quote}”`,
          date: v.date,
          // The source line below already links the source, so a vote with an agenda gets just that one button.
          actions: v.agendaUrl ? [{ label: "Agenda and how to comment", href: v.agendaUrl }] : [{ label: "Read the source", href: v.url }],
          source: { label: v.publisher, url: v.url },
        },
        p,
        now,
        40,
      ),
    );
  }

  for (const o of openNow(p, input.pathways, now)) {
    const starts = o.label.startsWith("Starts");
    out.push(
      rank(
        {
          id: `deadline:${o.item.id}`,
          kind: "deadline",
          kicker: `${starts ? "CLASS STARTS" : "DEADLINE"} · ${shortDate(o.date).toUpperCase()}`,
          headline: `${o.item.name}: ${o.label}`,
          context: programText(o.item),
          date: o.date,
          actions: [{ label: "See the program", href: o.item.url }],
          source: { label: o.item.provider, url: o.item.url },
        },
        p,
        now,
        30,
      ),
    );
  }

  const jobs = input.jobs ? jobsFor(p, input.jobs) : null;
  if (jobs?.covered && jobs.matches.length) {
    const top = jobs.matches[0];
    const n = jobs.matches.length;
    out.push(
      rank(
        {
          id: "jobs",
          kind: "jobs",
          kicker: "JOBS THAT FIT YOU",
          headline: n === 1 ? `1 open job near you fits your answers: ${top.job.title}` : `${n} open jobs near you fit your answers`,
          context: `${top.job.title} at ${top.job.employer}, ${top.job.city ?? (top.job.place ? `${top.job.place.city}, ${top.job.place.state}` : top.job.location)}.`,
          actions: [
            { label: n === 1 ? "See the posting" : "See the closest", href: top.job.url },
            { label: "All jobs that fit", section: "jobs" },
          ],
          source: { label: `${top.job.employer} job board`, url: top.job.url },
        },
        p,
        now,
        n * 5,
      ),
    );
  }

  const filed = filingJobs(p, input.sites, input.sources);
  for (const f of filed.items.filter((i) => i.source).slice(0, 2)) {
    out.push(
      rank(
        {
          id: `filed:${f.siteId}`,
          kind: "filed",
          kicker: "JOBS · FROM FILINGS",
          headline: `${f.site}'s filing: ${f.text}`,
          context: filed.label,
          actions: [{ label: "Jobs near you", section: "jobs" }],
          source: f.source,
        },
        p,
        now,
        Number(f.text.match(/\d+/)?.[0] ?? 0) / 5,
      ),
    );
  }

  for (const r of cityRulesFor(p, input.rules).inPlace) {
    out.push(
      rank(
        {
          id: `rule:${r.id}`,
          kind: "rule",
          kicker: `RULE · ${r.city.toUpperCase()}`,
          headline: r.value.split(/(?<=\.)\s/)[0],
          context: `“${r.quotes[0]}”`,
          actions: [{ label: "Read the source", href: r.url }],
          source: { label: r.publisher, url: r.url },
        },
        p,
        now,
        35,
      ),
    );
  }

  const deal = dealFor(p, input.sites, input.local, input.sources);
  for (const g of deal.gets) {
    const quotes = [g.quote, ...(g.quotes ?? []), ...(g.items ?? []).map((i) => i.quote)].filter(Boolean) as string[];
    if (!g.source || !quotes.length || !amountsBacked(g.value, quotes)) continue;
    const biggest = Math.max(0, ...amounts(g.value));
    out.push(
      rank(
        {
          id: `benefit:${g.where}:${g.value}`,
          kind: "benefit",
          kicker: "YOUR CITY'S DEAL",
          headline: `${g.where}: ${g.value.replace(/^./, (c) => c.toUpperCase())}`,
          context: `“${quotes[0]}”`,
          actions: [{ label: "See the deal", section: "deal" }],
          source: g.source,
        },
        p,
        now,
        biggest ? Math.log10(biggest) * 8 : 10,
      ),
    );
  }

  // Programs anyone can join: the honest lead where we haven't covered the area, and filler elsewhere.
  for (const w of anywhereWays(p, input.pathways)
    .filter((x) => x.kind !== "veterans" || p.situation === "veteran")
    .slice(0, 2)) {
    if (out.some((s) => s.id === `deadline:${w.id}`)) continue;
    out.push(
      rank(
        {
          id: `program:${w.id}`,
          kind: "program",
          kicker: "A WAY IN, ANYWHERE",
          headline: w.name,
          context: programText(w),
          actions: [{ label: "See the program", href: w.url }],
          source: { label: w.provider, url: w.url },
        },
        p,
        now,
        coverageFor(place).level === "early" ? 60 : 0,
      ),
    );
  }

  return out.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

export type Briefing = { title: string; count: number; lead: Story; more: Story[]; rest: Story[]; note: string | null };

/** The briefing: a title, one lead, at most two more stories (different kinds where possible), and the rest. */
export function briefing(input: BriefingInput, now: Date = new Date()): Briefing {
  const place = input.profile.place!;
  const city = place.city === "Near you" ? "local" : place.city;
  const all = stories(input, now);
  const [lead, ...others] = all;
  const more = [...others.filter((s) => s.kind !== lead.kind), ...others.filter((s) => s.kind === lead.kind)].slice(0, 2);
  const early = coverageFor(place).level === "early";
  return {
    title: `Your ${city} briefing`,
    count: all.length,
    lead,
    more,
    rest: all.filter((s) => s !== lead && !more.includes(s)),
    note: early ? `We haven't researched data centers near ${place.city} yet, so this starts with programs anyone in the US can join.` : null,
  };
}

export type ShareTile = { value: string; label: string; section: ForYouSection };

/** "Your share" as four tiles: jobs that fit, programs open now, filed jobs (or benefits), and the bill. */
export function shareTiles(input: BriefingInput, now: Date = new Date(), shown?: Pick<Briefing, "lead" | "more">): ShareTile[] {
  const p = input.profile;
  const jobs = input.jobs ? jobsFor(p, input.jobs) : null;
  const n = jobs?.matches.length ?? 0;
  const jobTile: ShareTile = !jobs
    ? { value: "…", label: "jobs loading", section: "jobs" }
    : !jobs.covered
      ? { value: "—", label: "local jobs not read here yet", section: "jobs" }
      : n
        ? { value: String(n), label: n === 1 ? "job that fits you" : "jobs that fit you", section: "jobs" }
        : { value: "None", label: "jobs that fit you yet", section: "jobs" };
  const open = openNow(p, input.pathways, now).length;
  const openTile: ShareTile = { value: open ? String(open) : "None", label: open === 1 ? "program open now" : "programs open now", section: "training" };
  const filed = filingJobs(p, input.sites, input.sources);
  const perm = filed.totals.permanent;
  let third: ShareTile;
  // Never repeat a fact: when a filings story is on show, this tile counts benefits instead.
  const filedStory = shown ? [shown.lead, ...shown.more].some((st) => st.kind === "filed") : false;
  if (filed.items.length && perm.low > 0 && !filedStory) {
    third = { value: perm.high > perm.low ? `${perm.low}–${perm.high}` : String(perm.low), label: "permanent jobs in filings", section: "jobs" };
  } else {
    const forPage = sitesForPage(p, input.sites);
    const deal = dealFor(p, input.sites, input.local, input.sources);
    const b = forPage.within ? deal.gets.length : deal.gets.filter((g) => g.where === p.place?.city).length;
    third = { value: b ? String(b) : "None", label: b === 1 ? "documented benefit" : "documented benefits", section: "deal" };
  }
  const bill = billFacts(p, input.regional);
  const billValue = bill.disputed.length ? "Disputed" : bill.notDecided.length ? "Not decided" : bill.decided.length ? "Decided" : "No record";
  return [jobTile, openTile, third, { value: billValue, label: "effect on your bill", section: "bill" }];
}
