import { describe, expect, it } from "vitest";
import { fitsProfile, jobLevel, LEVEL_LABEL, workKindsFor } from "@/lib/jobtags";
import { EMPTY_PROFILE, type Profile } from "@/lib/profile";
import type { Job } from "@/lib/jobfeeds";

describe("jobLevel", () => {
  // Real titles from the live feeds. Trades learned through apprenticeship or on the job.
  it.each([
    "Journey Lineworker",
    "Electrician II - Water Shop",
    "Standby Reliability Power Electrician",
    "Boiler & Pressure System Mechanic II",
    "Senior Electric Crew Foreperson",
    "Data Center Technician, DCC Communities",
    "Critical Operations Technician",
    "Data Center Customer Operations Technician",
    "Automation & Controls Technician, NA",
    "Datacenter Networking Technician, AI Compute Deployment - Stargate",
    "VDC Technician",
  ])("%s is a trade or technician job", (title) => {
    expect(jobLevel(title)).toBe("trade");
  });

  it.each([
    "Data Center Electrical Engineer Manager",
    "Software Engineer, Fleet Management",
    "Technical Program Manager, Compute Infrastructure",
    "Senior Data Center Electrical Engineer",
    "Director, Data Center Engineering",
    "Senior Corporate Paralegal",
    "Commercial Counsel, Hardware",
    "Computational Materials Scientist - Postdoctoral Researcher",
    "Senior FP&A Analyst - Data Center Finance",
  ])("%s usually asks for a degree or years of experience", (title) => {
    expect(jobLevel(title)).toBe("degree");
  });

  it.each(["Logistics Specialist", "Staff Aide II", "Project Coordinator", "Construction Administrator"])(
    "%s is an entry job that often needs no degree",
    (title) => {
      expect(jobLevel(title)).toBe("entry");
    },
  );

  it("doesn't call a professional 'associate' role an entry job", () => {
    expect(jobLevel("Data Center Asset Management, Commercial Associate")).not.toBe("entry");
    expect(jobLevel("Corporate Development Associate")).not.toBe("entry");
  });

  it("treats senior office roles as needing experience, not as entry jobs", () => {
    expect(jobLevel("Senior Associate - Private Capital Fundraising and Investor Relations")).toBe("degree");
    expect(jobLevel("Sr Content Knowledge Specialist")).toBe("degree");
  });

  it("knows technologists are technicians, and superintendents and estimators need experience", () => {
    expect(jobLevel("Electronics Technologist –Power Conditioning System Operations and Maintenance")).toBe("trade");
    expect(jobLevel("Superintendent")).toBe("degree");
    expect(jobLevel("Senior Estimator II - Substation & High Voltage")).toBe("degree");
  });

  it("doesn't call an engineer a technician just because the title says electrical", () => {
    expect(jobLevel("Electrical Engineer")).toBe("degree");
    expect(jobLevel("Data Center Critical Facilities Engineer")).toBe("degree");
  });

  // Bugs found clicking through as a visitor: interns showed as "Likely no degree", senior titles as unknown.
  it.each([
    "Electrical Design Intern",
    "Architecture Intern",
    "As-Needed Student Intern I/II/III",
    "General Intern",
    "Safety Internship - Summer 2027 (Multiple Locations)",
  ])("%s is for students, not an entry job anyone can take", (title) => {
    expect(jobLevel(title)).toBe("student");
  });

  it.each([
    "Tech Lead, Deployment & Operations — Custom Infrastructure",
    "Mgr - Project Controls",
    "Sr Mgr - Project Controls",
    "Leader - Data and AI",
    "Design Entities Technology Leader",
    "EHS Executive",
    "Internal Operations Review Auditor",
    "Senior Network Capacity Planner",
    "Infrastructure Capacity Planner, Demand Planning",
    "Data Center Construction Scheduler",
    "Sr Planner & Scheduler",
    "Architectural Modeler",
  ])("%s usually asks for experience", (title) => {
    expect(jobLevel(title)).toBe("degree");
  });

  it("keeps an executive assistant an entry job, and a lead technician a technician", () => {
    expect(jobLevel("Executive Assistant - Modular - Data Center")).toBe("entry");
    expect(jobLevel("Lead Manufacturing QA/QC Technician")).toBe("trade");
  });

  it("labels each level plainly, and admits it's a guess", () => {
    expect(LEVEL_LABEL.student).toMatch(/student/i);
    expect(LEVEL_LABEL.trade).toMatch(/trade|technician/i);
    expect(LEVEL_LABEL.entry).toMatch(/likely no degree/i);
    expect(LEVEL_LABEL.degree).toMatch(/degree|experience/i);
  });
});

const job = (title: string, category: Job["category"], city = "Hayward"): Job => ({
  id: title,
  employer: "E",
  title,
  location: city,
  city,
  url: "https://example.com",
  category,
});
const me = (p: Partial<Profile>): Profile => ({ ...EMPTY_PROFILE, ...p });

describe("fitsProfile", () => {
  it("hides degree jobs from someone with a high school diploma", () => {
    const hs = me({ education: "hs" });
    expect(fitsProfile(job("Journey Lineworker", "electrical"), hs)).toBe(true);
    expect(fitsProfile(job("Logistics Specialist", "other"), hs)).toBe(true);
    expect(fitsProfile(job("Software Engineer, Fleet Management", "systems"), hs)).toBe(false);
  });

  it("shows everything to someone with a degree", () => {
    expect(fitsProfile(job("Software Engineer, Fleet Management", "systems"), me({ education: "degree" }))).toBe(true);
  });

  it("keeps only the kinds of work picked", () => {
    const electrical = me({ work: ["electrical"] });
    expect(fitsProfile(job("Journey Lineworker", "electrical"), electrical)).toBe(true);
    expect(fitsProfile(job("Data Center Construction Scheduler", "construction"), electrical)).toBe(false);
  });

  it("treats data center technician work as operations and facilities", () => {
    expect(workKindsFor(["operations"])).toEqual(new Set(["operations", "facilities", "security"]));
  });

  it("shows internships to students and people in college, not to someone with only a diploma", () => {
    const intern = job("Electrical Design Intern", "electrical");
    expect(fitsProfile(intern, me({ education: "hs" }))).toBe(false);
    expect(fitsProfile(intern, me({ education: "hs", situation: "student" }))).toBe(true);
    expect(fitsProfile(intern, me({ education: "some" }))).toBe(true);
    expect(fitsProfile(intern, me({ education: "trade" }))).toBe(false);
  });

  it("with no answers, every job fits", () => {
    expect(fitsProfile(job("Anything", "other"), EMPTY_PROFILE)).toBe(true);
  });
});
