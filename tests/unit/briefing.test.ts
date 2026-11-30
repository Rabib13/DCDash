import { describe, expect, it } from "vitest";
import pathwaysData from "@/data/pathways.json";
import votesData from "@/data/votes.json";
import localBenefits from "@/data/local-benefits.json";
import cityRulesData from "@/data/city-rules.json";
import regionalData from "@/data/regional-facts.json";
import { dataset, onMap } from "@/lib/sites";
import { amountsBacked, briefing, daysUntil, shareTiles, type BriefingInput } from "@/lib/briefing";
import { EMPTY_PROFILE, type Profile } from "@/lib/profile";
import type { Job } from "@/lib/jobfeeds";
import type { Pathway } from "@/lib/types";

const SITES = dataset.sites.filter(onMap);
const hayward = { label: "Hayward, CA", city: "Hayward", state: "CA", lat: 37.668, lon: -122.081 };
const abilene = { label: "Abilene, TX", city: "Abilene", state: "TX", lat: 32.449, lon: -99.733 };
const me = (p: Partial<Profile> = {}): Profile => ({ ...EMPTY_PROFILE, place: hayward, radius: 15, ...p });
const job = (title: string, city: string): Job => ({ id: `${title}@${city}`, employer: "Acme", title, location: city, city, url: "https://jobs.example/1", category: "operations" });
const input = (p: Profile, jobs: Job[] | null = [job("Logistics Specialist", "Hayward")]): BriefingInput => ({
  profile: p,
  jobs,
  pathways: pathwaysData as Pathway[],
  votes: votesData as BriefingInput["votes"],
  local: localBenefits as BriefingInput["local"],
  rules: cityRulesData as BriefingInput["rules"],
  regional: regionalData as BriefingInput["regional"],
  sites: SITES,
  sources: dataset.sources,
});
const nov29 = new Date("2026-11-29T20:00:00Z");

describe("daysUntil", () => {
  it("counts whole days from today", () => {
    expect(daysUntil("2026-11-30", nov29)).toBe(1);
    expect(daysUntil("2026-11-29", nov29)).toBe(0);
    expect(daysUntil("2026-12-08", nov29)).toBe(9);
  });
});

describe("briefing: the lead story and two more", () => {
  it("leads with the soonest dated item in the next 7 days", () => {
    const b = briefing(input(me({ situation: "veteran" })), nov29);
    expect(b.lead.kind).toBe("deadline");
    expect(b.lead.headline).toMatch(/Microsoft Software & Systems Academy/);
    expect(b.lead.countdown).toBe("Tomorrow");
  });

  it("doesn't lead with a veterans-only program for someone who isn't a veteran", () => {
    const b = briefing(input(me()), nov29);
    expect(b.lead.headline).not.toMatch(/Microsoft Software/);
    expect(b.lead.kind).toBe("vote");
    expect(b.lead.countdown).toBe("In 2 days");
  });

  it("moves on once that date passes: on Dec 1, MSSA is gone and Hayward's vote that day leads", () => {
    const b = briefing(input(me({ situation: "veteran" })), new Date("2026-12-01T08:00:00Z"));
    expect(b.lead.kind).toBe("vote");
    expect(b.lead.headline).toMatch(/Hayward City Council/);
    expect(b.lead.countdown).toBe("Today");
    expect([b.lead, ...b.more, ...b.rest].filter((s) => s.kind === "deadline").map((s) => s.headline).join()).not.toMatch(/Microsoft Software/);
  });

  it("has exactly one lead and at most two more stories, each with a source", () => {
    const b = briefing(input(me()), nov29);
    expect(b.more.length).toBeLessThanOrEqual(2);
    for (const s of [b.lead, ...b.more]) {
      expect(s.source?.url, s.id).toMatch(/^https:/);
      expect(s.kicker, s.id).toBe(s.kicker.toUpperCase());
      expect(s.actions.length, s.id).toBeGreaterThanOrEqual(1);
      expect(s.actions.length, s.id).toBeLessThanOrEqual(2);
    }
    expect(new Set([b.lead.id, ...b.more.map((s) => s.id)]).size).toBe(1 + b.more.length);
  });

  it("counts every story it has for the visitor", () => {
    const b = briefing(input(me()), nov29);
    expect(b.count).toBeGreaterThanOrEqual(1 + b.more.length);
    expect(b.title).toBe("Your Hayward briefing");
  });

  it("follows the source's words: Hayward's moratorium is on new data centers, and says no more", () => {
    const b = briefing(input(me()), new Date("2027-03-01T20:00:00Z"));
    const rule = [b.lead, ...b.more, ...b.rest].find((s) => s.kind === "rule");
    expect(rule?.headline).toMatch(/new data centers/);
    expect(rule?.headline).not.toMatch(/existing/i);
  });

  it("includes the Clawiter Road benefits now that every amount is quoted: $49,400 for bicycle projects, not \"$50,000 for bike lanes\"", () => {
    const all = briefing(input(me({ radius: 5 })), nov29);
    const text = [all.lead, ...all.more, ...all.rest].map((s) => s.headline + s.context).join(" | ");
    expect(text).toMatch(/\$49,400 for bicycle projects on Clawiter Road/);
    expect(text).not.toMatch(/\$50,000|bike lanes/);
    expect(text).toMatch(/\$1\.5 million|\$1,500,000/);
  });

  it("would leave out a benefit whose amounts aren't all quoted", () => {
    expect(amountsBacked("$500,000 toward the interchange and about $50,000 for bike lanes", ["a financial contribution of $500,000.00"])).toBe(false);
  });

  it("in an early-coverage town, leads with a national program and says honestly what we haven't covered", () => {
    const b = briefing(input(me({ place: abilene }), []), nov29);
    // A national program: MSSA's deadline, or a program anyone can join.
    expect(b.lead.kind).toMatch(/^(deadline|program)$/);
    expect(b.lead.source?.url).toMatch(/^https:/);
    expect(b.note).toMatch(/haven't researched data centers near Abilene/i);
  });
});

describe("amountsBacked", () => {
  it("needs every dollar amount in the text to appear in the quotes, in any form", () => {
    expect(amountsBacked("a $1.5 million public benefits package", ["Package worth $1,500,000"])).toBe(true);
    expect(amountsBacked("$500,000 for the interchange and about $50,000 for bike lanes", ["contribution of $500,000.00"])).toBe(false);
    expect(amountsBacked("every new application must include a plan", ["a plan"])).toBe(true);
  });
});

describe("shareTiles", () => {
  it("gives four tiles, each linking to its section, saying small numbers plainly", () => {
    const t = shareTiles(input(me({ radius: 5 })), nov29);
    expect(t.map((x) => x.section)).toEqual(["jobs", "training", "jobs", "bill"]);
    expect(t[0]).toMatchObject({ value: "1", label: "job that fits you" });
    expect(t[2]).toMatchObject({ value: "45", label: "permanent jobs in filings" });
    expect(t[3]).toMatchObject({ value: "Disputed", label: "effect on your bill" });
  });

  it("says None, not a big zero, and is honest while jobs load", () => {
    const none = shareTiles(input(me(), []), new Date("2027-03-01T20:00:00Z"));
    expect(none[0]).toMatchObject({ value: "None", label: "jobs that fit you yet" });
    expect(none[1]).toMatchObject({ value: "None", label: "programs open now" });
    expect(shareTiles(input(me(), null), nov29)[0]).toMatchObject({ value: "…", label: "jobs loading" });
  });

  it("uses documented benefits when no site in range has filings", () => {
    const sf = { label: "San Francisco, CA", city: "San Francisco", state: "CA", lat: 37.7749, lon: -122.4194 };
    const t = shareTiles(input(me({ place: sf, radius: 5 })), nov29);
    expect(t[2].section).toBe("deal");
    expect(t[2].label).toMatch(/documented benefits?/);
  });
});

describe("the briefing doesn't say the same thing twice", () => {
  it("when a filings story is shown, the third tile shows benefits instead of the same job count", () => {
    let sawFiled = false;
    for (const p of [me({ radius: 5, cares: ["jobs"] }), me({ radius: 15, cares: ["jobs"] }), me({ radius: 30, cares: ["jobs"] })]) {
      const b = briefing(input(p), nov29);
      const tiles = shareTiles(input(p), nov29, b);
      const filedShown = [b.lead, ...b.more].some((st) => st.kind === "filed");
      sawFiled ||= filedShown;
      if (filedShown) expect(tiles[2].label).not.toMatch(/jobs in filings/);
      expect(tiles[2].section === "deal" || !filedShown).toBe(true);
    }
    expect(sawFiled).toBe(true);
  });
});

describe("story text", () => {
  it("uses a program's quote and plain tags, never a note-like 'who' field", () => {
    const b = briefing(input(me({ place: abilene }), []), nov29);
    const aws = [b.lead, ...b.more, ...b.rest].find((st) => st.id === "program:aws-wblp")!;
    expect(aws.context).toBe("“12-month paid training program” · Paid · No experience needed");
    expect(aws.context).not.toMatch(/section features/);
  });
});

describe("story actions", () => {
  it("a vote with an agenda link has just that button: the source line already links the source", () => {
    const b = briefing(input(me({ situation: "veteran" })), new Date("2026-12-01T08:00:00Z"));
    expect(b.lead.kind).toBe("vote");
    expect(b.lead.actions.map((a) => a.label)).toEqual(["Agenda and how to comment"]);
  });
});
