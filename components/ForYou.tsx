"use client";

import { useEffect, useState } from "react";
import { briefing as makeBriefing, shareTiles, type BriefingInput, type Story } from "@/lib/briefing";
import pathwaysData from "@/data/pathways.json";
import votesData from "@/data/votes.json";
import regionalData from "@/data/regional-facts.json";
import cityRulesData from "@/data/city-rules.json";
import localBenefits from "@/data/local-benefits.json";
import { anywhereWays, businessItems, coverageHere, openNow, routeGroups, waysFor, billFacts, nextStep, cityRulesFor, filingJobs, type CityRule, type RegionalFact, type TakesOnItem, dealFor, dealSummary, jobsFor, pageGaps, siteLine, sitesForPage, upcomingVotes, type DealItem, type LocalBenefit, type Vote } from "@/lib/foryou";
import { LEVEL_LABEL } from "@/lib/jobtags";
import type { JobsSnapshot } from "@/lib/jobfeeds";
import { profileChips, sectionOrder, type ForYouSection, type Profile } from "@/lib/profile";
import { CITY_CENTER, dataset, onMap, stageGroup, STAGE_LABEL, type Section } from "@/lib/sites";
import type { JobsView } from "@/lib/jobs-view";
import type { Pathway } from "@/lib/types";

const SITES = dataset.sites.filter(onMap);
const WAY_KIND: Record<Pathway["kind"], string> = {
  apprenticeship: "Apprenticeship",
  "pre-apprenticeship": "Pre-apprenticeship",
  college: "College program",
  training: "Free training",
  certificate: "Certificate",
  company: "Company program",
  veterans: "For veterans",
  workforce: "Job center",
};
const APPRENTICESHIP_FINDER = "https://www.apprenticeship.gov/apprenticeship-job-finder";
const miles = (m: number) => (m < 1 ? "under 1 mi" : `${Math.round(m)} mi`);
const formatDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

function Source({ item }: { item: DealItem }) {
  return item.source ? (
    <a href={item.source.url} target="_blank" rel="noopener noreferrer">
      {item.source.label}
    </a>
  ) : null;
}

/** A briefing story: kicker, serif headline, sourced context, a countdown when dated, its actions and its source. */
function StoryCard({ story: st, lead, onSection }: { story: Story; lead?: boolean; onSection: (s: ForYouSection) => void }) {
  const id = `story-${st.id.replace(/[^A-Za-z0-9_-]/g, "-")}`;
  return (
    <article className={`story ${lead ? "story--lead" : "story--more"}`} aria-labelledby={id}>
      <p className="story__kicker">{st.kicker}</p>
      {lead ? <h3 id={id} className="story__headline">{st.headline}</h3> : <h4 id={id} className="story__headline">{st.headline}</h4>}
      {st.countdown && (
        <span className="story__countdown" aria-label={`${st.countdown}, ${st.kicker.toLowerCase()}`}>
          {st.countdown}
        </span>
      )}
      {st.context && <p className="story__context">{st.context}</p>}
      <div className="story__actions">
        {(lead ? st.actions : st.actions.slice(0, 1)).map((a, i) =>
          a.href ? (
            <a key={a.label} className={i === 0 ? "story__action" : "story__link"} href={a.href} target="_blank" rel="noopener noreferrer">
              {a.label}
            </a>
          ) : (
            <button key={a.label} type="button" className={i === 0 ? "story__action" : "story__link"} onClick={() => a.section && onSection(a.section)}>
              {a.label}
            </button>
          ),
        )}
      </div>
      {st.source && (
        <p className="story__source">
          Source:{" "}
          <a href={st.source.url} target="_blank" rel="noopener noreferrer">
            {st.source.label}
          </a>
        </p>
      )}
    </article>
  );
}

/** One way in: its kind, name, who runs it, where, and what the page says about pay, cost and timing. */
function WayItem({ item, where }: { item: Pathway; where: string }) {
  return (
    <li>
      <span className="way-kind">{WAY_KIND[item.kind]}</span>
      <a href={item.url} target="_blank" rel="noopener noreferrer">
        {item.name}
      </a>
      <span className="muted">
        {item.provider} · {where}
        {item.format ? ` · ${item.format}` : ""}
      </span>
      <span className="pathways__tags">
        {item.paid && <span className="tag tag--confirmed">Paid while you train</span>}
        {item.free && <span className="tag tag--confirmed">No tuition</span>}
        {item.noExperience && <span className="tag tag--confirmed">No experience needed</span>}
        {item.costTag && <span className="tag tag--confirmed">{item.costTag}</span>}
      </span>
      {item.note && <span className="muted">{item.note}</span>}
      <span className="next-step">{nextStep(item)}</span>
    </li>
  );
}

const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/** A region-wide fact about the bill: what it says, the source's words, and, if disputed, who challenged it. */
function RegionalItem({ fact: f }: { fact: RegionalFact }) {
  return (
    <div className="regional">
      <p>{f.value}</p>
      {f.note && <p className="muted">{f.note}</p>}
      {f.quotes.map((q) => (
        <q key={q} className="quote">
          {q}
        </q>
      ))}
      <a className="muted" href={f.url} target="_blank" rel="noopener noreferrer">
        {f.publisher}, {longDate(f.published)}
      </a>
      {f.challenge && (
        <div className="regional__challenge">
          <p>
            <strong>Challenged:</strong> {f.challenge.value}
          </p>
          <q className="quote">{f.challenge.quote}</q>
          <a className="muted" href={f.challenge.url} target="_blank" rel="noopener noreferrer">
            {f.challenge.publisher}, {longDate(f.challenge.published)}
          </a>
        </div>
      )}
    </div>
  );
}

/** A city rule on data centers: in place, or proposed with the date of its vote. */
function RuleItem({ rule: r, label }: { rule: CityRule; label?: string }) {
  return (
    <li>
      {label && <span className="chip chip--date">{label}</span>}
      <span>{r.value}</span>
      {r.quotes.map((q) => (
        <q key={q} className="quote">
          {q}
        </q>
      ))}
      <a href={r.url} target="_blank" rel="noopener noreferrer">
        {r.publisher}, {longDate(r.published)}
      </a>
    </li>
  );
}

/** One site fact: the site, what the source says, its words and a link to it. */
function FactItem({ item }: { item: TakesOnItem }) {
  return (
    <li>
      <strong>{item.site}</strong>
      <span>{item.value}</span>
      {item.quote && <q className="quote">{item.quote}</q>}
      {item.source && (
        <a className="muted" href={item.source.url} target="_blank" rel="noopener noreferrer">
          {item.source.label}
        </a>
      )}
    </li>
  );
}

/** The visitor's own page: their answers as chips, their sections first, then everything else. The map stays beside it. */
export default function ForYou({
  profile,
  snap,
  showDeal,
  onShowDeal,
  onEdit,
  onForget,
  onOpenSite,
  onOpenJobs,
  onClose,
}: {
  profile: Profile;
  snap: JobsSnapshot | null | undefined;
  showDeal: boolean;
  onShowDeal: (open: boolean) => void;
  onEdit: () => void;
  onForget: () => void;
  onOpenSite: (id: string, tab?: Section) => void;
  onOpenJobs: (view: Partial<JobsView>) => void;
  onClose: () => void;
}) {
  const place = profile.place!;
  const order = sectionOrder(profile);
  // Bay Area jobs and jobs elsewhere in the US, together.
  const allJobs = snap ? [...snap.jobs, ...(snap.national ?? [])] : null;
  const jobs = allJobs ? jobsFor(profile, allJobs) : null;
  const training = waysFor(profile, pathwaysData as Pathway[]);
  const open = openNow(profile, pathwaysData as Pathway[]);
  const openIds = new Set(open.map((o) => o.item.id));
  // Programs in "Open now" aren't repeated below it.
  const anywhere = anywhereWays(profile, pathwaysData as Pathway[]).filter((w) => !openIds.has(w.id));
  const routes = routeGroups(profile, pathwaysData as Pathway[]);
  const [openRoute, setOpenRoute] = useState<Pathway["kind"] | null>(null);
  // "Everything for you" starts closed and remembers the visitor's choice on this device.
  const [allOpen, setAllOpen] = useState(false);
  const [scrollTo, setScrollTo] = useState<ForYouSection | null>(null);
  useEffect(() => {
    try {
      setAllOpen(localStorage.getItem("dcdash.everythingOpen") === "1");
    } catch {
      // storage blocked: stays closed
    }
  }, []);
  const toggleAll = (open: boolean) => {
    setAllOpen(open);
    try {
      localStorage.setItem("dcdash.everythingOpen", open ? "1" : "0");
    } catch {
      // storage blocked: still works for this visit
    }
  };
  // A tile or story action opens "Everything for you" and scrolls to its section once it's shown.
  useEffect(() => {
    if (!scrollTo || !allOpen) return;
    document.getElementById(`foryou-${scrollTo}`)?.scrollIntoView({ block: "start" });
    setScrollTo(null);
  }, [scrollTo, allOpen]);
  const openSection = (section: ForYouSection) => {
    toggleAll(true);
    setScrollTo(section);
  };
  const forPage = sitesForPage(profile, SITES);
  const near = forPage.list;
  const deal = dealFor(profile, SITES, localBenefits as LocalBenefit[], dataset.sources);
  const votes = upcomingVotes(profile, votesData as Vote[]);
  const business = businessItems(deal);
  const coverage = coverageHere(profile, {
    sitesWithin: forPage.within ? near.length : 0,
    jobs: jobs ? (jobs.covered ? jobs.matches.length : null) : null,
    training: training.length,
    nearest: forPage.label,
  });
  const bill = billFacts(profile, regionalData as RegionalFact[]);
  const billCount = bill.decided.length + bill.disputed.length + bill.notDecided.length;
  const rules = cityRulesFor(profile, cityRulesData as CityRule[]);
  const filed = filingJobs(profile, SITES, dataset.sources);
  const gaps = pageGaps(profile, { deal, sites: near, votes, business, covered: coverage.level !== "early", regional: billCount });
  // A city's rules are part of its deal, even before any benefit is documented.
  if (rules.inPlace.length + rules.proposed.length > 0) gaps.show.deal = true;
  // Facts about the nearest sites are labeled as theirs when none are within the visitor's distance.
  const whose = forPage.within ? null : forPage.label;
  const area = place.city === "Near you" ? "Your area" : `${place.city} area`;
  const national = (snap?.feeds ?? []).filter((f) => f.careersUrl).slice(0, 12);


  const briefingInput: BriefingInput = {
    profile,
    jobs: allJobs,
    pathways: pathwaysData as Pathway[],
    votes: votesData as Vote[],
    local: localBenefits as LocalBenefit[],
    rules: cityRulesData as CityRule[],
    regional: regionalData as RegionalFact[],
    sites: SITES,
    sources: dataset.sources,
  };
  const brief = makeBriefing(briefingInput);
  const tiles = shareTiles(briefingInput, new Date(), brief);
  const todayLabel = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const primary = order.primary.filter((s) => gaps.show[s]);
  const also = order.also.filter((s) => gaps.show[s]);

  const sections: Record<ForYouSection, () => React.ReactNode> = {
    jobs: () => (
      <section key="jobs" id={`foryou-jobs`} className="foryou__section">
        <h3>Jobs that fit you</h3>
        {filed.items.length > 0 && (
          <div className="filed-jobs">
            <p>{filed.label}</p>
            <ul className="factlist">
              {filed.items.slice(0, 4).map((i) => (
                <li key={i.siteId}>
                  <span>
                    <strong>{i.site}</strong>: {i.text}
                  </span>
                  {i.source && (
                    <a href={i.source.url} target="_blank" rel="noopener noreferrer">
                      {i.source.label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {!snap ? (
          <p className="muted">Loading open jobs…</p>
        ) : !jobs!.covered ? (
          <>
            <p className="note">We don&apos;t read local job boards for your area yet. These employers are hiring for AI data centers across the US:</p>
            <ul className="careers">
              {national.map((f) => (
                <li key={f.employer}>
                  <a href={f.careersUrl} target="_blank" rel="noopener noreferrer">
                    {f.employer}
                  </a>
                </li>
              ))}
            </ul>
          </>
        ) : jobs!.matches.length === 0 ? (
          <>
            <p className="note">No open jobs match your answers within {profile.radius === "state" ? "your state" : `${profile.radius} miles`} right now.</p>
            {jobs!.beyond.length > 0 && (
              <>
                <p className="muted">The closest ones that fit you, a bit farther away:</p>
                <ul className="joblist">
                  {jobs!.beyond.map(({ job, miles: m, level }) => (
                    <li key={job.id}>
                      <a href={job.url} target="_blank" rel="noopener noreferrer">
                        {job.title}
                      </a>
                      <span className="muted">
                        {job.employer} · {job.city ?? (job.place ? `${job.place.city}, ${job.place.state}` : job.location)} · {miles(m)}
                      </span>
                      <span className={`level level--${level}`}>{LEVEL_LABEL[level]}</span>
                      <span className="next-step">Apply on {job.employer}&apos;s site</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        ) : (
          <>
            <ul className="joblist">
              {jobs!.matches.slice(0, 6).map(({ job, miles: m, level }) => (
                <li key={job.id}>
                  <a href={job.url} target="_blank" rel="noopener noreferrer">
                    {job.title}
                  </a>
                  <span className="muted">
                    {job.employer} · {job.city ?? (job.place ? `${job.place.city}, ${job.place.state}` : job.location)} · {miles(m)}
                  </span>
                  <span className={`level level--${level}`}>{LEVEL_LABEL[level]}</span>
                  <span className="next-step">Apply on {job.employer}&apos;s site</span>
                </li>
              ))}
            </ul>
            {jobs!.matches.length > 6 && (
              <button type="button" className="button button--quiet" onClick={() => onOpenJobs(CITY_CENTER[place.city] ? { near: place.city } : {})}>
                {CITY_CENTER[place.city] ? `See all jobs near ${place.city} on the map` : "See all jobs on the map"}
              </button>
            )}
            <p className="muted">Tags are our best guess from the job title. Check each posting for what it really asks for.</p>
          </>
        )}
      </section>
    ),
    training: () => (
      <section key="training" id={`foryou-training`} className="foryou__section">
        <h3>Ways in near you</h3>
        {open.length > 0 && (
          <div className="ways-open">
            <h4>Open now</h4>
            <ul>
              {open.map(({ item, label }) => (
                <li key={item.id} className="way-line">
                  <a href={item.url} target="_blank" rel="noopener noreferrer">
                    {item.name}
                  </a>
                  <span className="chip chip--date">{label}</span>
                  {item.free && <span className="way-line__meta">Free</span>}
                  {item.costTag && <span className="way-line__meta">{item.costTag}</span>}
                  {item.paid && <span className="way-line__meta">Paid</span>}
                  {item.length && <span className="way-line__meta">{item.length}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {routes.length > 0 ? (
          <div className="ways-routes">
            <h4>Long-term routes</h4>
            <ul className="routes">
              {routes.map((r) => {
                const isOpen = openRoute === r.kind;
                const id = `route-${r.kind}`;
                return (
                  <li key={r.kind} className="route">
                    <button type="button" aria-expanded={isOpen} aria-controls={id} onClick={() => setOpenRoute(isOpen ? null : r.kind)}>
                      <span className="route__label">{r.label}</span>
                      <span className="route__meta">
                        {[r.free ? "No tuition" : null, r.length ? `Nearest: ${r.length}` : null, `${r.count} near you`].filter(Boolean).join(" · ")}
                      </span>
                      <span className="route__chevron" aria-hidden="true">
                        {isOpen ? "−" : "+"}
                      </span>
                    </button>
                    {isOpen && (
                      <ul className="pathways" id={id}>
                        {r.items.map(({ item, miles: m }) => (
                          <WayItem key={item.id} item={item} where={`${item.city} · ${miles(m)}`} />
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <p className="note">
            We haven&apos;t listed programs near you yet. The US Department of Labor&apos;s{" "}
            <a href={APPRENTICESHIP_FINDER} target="_blank" rel="noopener noreferrer">
              Apprenticeship Job Finder
            </a>{" "}
            lists registered apprenticeships nationwide.
          </p>
        )}
        {anywhere.length > 0 && (
          <div className="ways-anywhere">
            <h4>Anywhere / online</h4>
            <ul className="pathways">
              {anywhere.slice(0, 3).map((item) => (
                <WayItem key={item.id} item={item} where={item.city} />
              ))}
            </ul>
          </div>
        )}
        <button
          type="button"
          className="button button--quiet ways-see-all"
          onClick={() => onOpenJobs({ tab: "ways", way: routes[0]?.kind ?? "", ...(CITY_CENTER[place.city] ? { near: place.city } : {}) })}
        >
          See all ways in
        </button>
      </section>
    ),
    bill: () => {
      const power = deal.takesOn.find((t) => t.topic === "power")!;
      const rates = deal.takesOn.find((t) => t.topic === "rates")!;
      return (
        <section key="bill" id={`foryou-bill`} className="foryou__section">
          <h3>Your electric bill</h3>
          {whose && <p className="muted">{whose}</p>}
          {(
            [
              ["Decided", bill.decided],
              ["Disputed", bill.disputed],
              ["Not decided yet", bill.notDecided],
            ] as const
          )
            .filter(([, list]) => list.length > 0)
            .map(([title, list]) => (
              <div key={title}>
                <h4>{title}</h4>
                {list.map((f) => (
                  <RegionalItem key={f.id} fact={f} />
                ))}
              </div>
            ))}
          {[power, rates]
            .filter((t) => t.status === "disclosed")
            .map((t) => (
              <div key={t.topic}>
                <h4>{t.label}</h4>
                <ul className="factlist">
                  {t.items.slice(0, 4).map((i) => (
                    <FactItem key={i.site + i.value} item={i} />
                  ))}
                </ul>
              </div>
            ))}
          {profile.home && <p className="muted">You said you {profile.home === "rent" ? "rent" : "own your home"}. Bill help for {profile.home === "rent" ? "renters" : "owners"} is coming.</p>}
        </section>
      );
    },
    environment: () => {
      const backup = deal.takesOn.find((t) => t.topic === "backup")!;
      const water = deal.takesOn.find((t) => t.topic === "water")!;
      return (
        <section key="environment" id={`foryou-environment`} className="foryou__section">
          <h3>Water and environment</h3>
          {whose && <p className="muted">{whose}</p>}
          {[water, backup]
            .filter((t) => t.status === "disclosed")
            .map((t) => (
              <div key={t.topic}>
                <h4>{t.label}</h4>
                <ul className="factlist">
                  {t.items.slice(0, 4).map((i) => (
                    <FactItem key={i.site + i.value} item={i} />
                  ))}
                </ul>
              </div>
            ))}
        </section>
      );
    },
    nearby: () => (
      <section key="nearby" id={`foryou-nearby`} className="foryou__section">
        <h3>Data centers near you</h3>
        {whose && <p className="muted">No data centers on our map within your distance. {whose}:</p>}
        {near.length > 0 && (
          <ul className="nearlist">
            {near.slice(0, 5).map(({ site, miles: m }) => (
              <li key={site.id}>
                <button type="button" onClick={() => onOpenSite(site.id)}>
                  {site.name}
                </button>
                <span className="muted">
                  {site.city} · {miles(m)} · <span className={`status status--${stageGroup(site.stage)}`}>{STAGE_LABEL[site.stage]}</span>
                </span>
                {siteLine(site) && <span>{siteLine(site)}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    ),
    deal: () => (
      <section key="deal" id={`foryou-deal`} className="foryou__section">
        <h3>{area}&apos;s deal</h3>
        {coverage.level === "early" && deal.sites.length === 0 ? (
          <p className="note">We haven&apos;t researched what data centers near you have promised or cost your community yet. Your area is on the list.</p>
        ) : (
          <>
            <p>{dealSummary(deal, profile)}</p>
            {rules.inPlace.length > 0 && (
              <div className="rules">
                <h4>Rules in place</h4>
                <ul className="factlist">
                  {rules.inPlace.map((r) => (
                    <RuleItem key={r.id} rule={r} />
                  ))}
                </ul>
              </div>
            )}
            {rules.proposed.length > 0 && (
              <div className="rules">
                <h4>Proposed rules</h4>
                <ul className="factlist">
                  {rules.proposed.map((r) => (
                    <RuleItem key={r.id} rule={r} label={r.label} />
                  ))}
                </ul>
              </div>
            )}
            {(deal.sites.length > 0 || deal.gets.length > 0) && (
              <button type="button" className="button" onClick={() => onShowDeal(true)}>
                See the deal
              </button>
            )}
          </>
        )}
      </section>
    ),
    say: () => (
      <section key="say" id={`foryou-say`} className="foryou__section">
        <h3>Have your say</h3>
        {votes.length === 0 ? (
          <p className="note">No upcoming votes on data centers near you that we know of.</p>
        ) : (
          <ul className="votes">
            {votes.map((v) => (
              <li key={v.id}>
                <strong>
                  {formatDate(v.date)} · {v.body}
                </strong>
                <span>{v.title}</span>
                {v.how && <span className="muted">{v.how}</span>}
                <span className="muted">
                  {v.agendaUrl && (
                    <>
                      <a href={v.agendaUrl} target="_blank" rel="noopener noreferrer">
                        Agenda and how to comment
                      </a>
                      {" · "}
                    </>
                  )}
                  <a href={v.url} target="_blank" rel="noopener noreferrer">
                    {v.publisher}
                  </a>
                  {(v as Vote & { also?: { publisher: string; url: string }[] }).also?.map((a) => (
                    <span key={a.url}>
                      {" · "}
                      <a href={a.url} target="_blank" rel="noopener noreferrer">
                        {a.publisher}
                      </a>
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    ),
    business: () => {
      const items = business;
      return (
        <section key="business" id={`foryou-business`} className="foryou__section">
          <h3>For local businesses</h3>
          {items.length === 0 ? (
            <p className="note">No small business grants or contracts tied to data centers near you are on record yet.</p>
          ) : (
            <ul className="benefits">
              {items.map((i) => (
                <li key={i.where + i.value}>
                  <span>
                    {i.where}: {i.value}
                  </span>
                  {i.quote && <q className="quote">{i.quote}</q>}
                  {i.note && <span className="muted">{i.note}</span>}
                  <span className="muted">
                    <Source item={i} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      );
    },
  };

  return (
    <aside className="panel panel--left foryou" aria-label="Your page">
      <div className="panel__head">
        {showDeal ? (
          <div>
            <h2>{area}&apos;s deal</h2>
            <p className="muted">What the area gets and what it takes on, from public records.</p>
          </div>
        ) : (
          <div className="briefing__head">
            <h2>{brief.title}</h2>
            <p className="muted">
              {todayLabel} · {brief.count} {brief.count === 1 ? "thing" : "things"} for you
            </p>
          </div>
        )}
        <button type="button" className="close" onClick={onClose} aria-label="Close your page">
          ×
        </button>
      </div>
      <div className="panel__body">
        {showDeal ? (
          <>
            <button type="button" className="button button--quiet" onClick={() => onShowDeal(false)}>
              ← Back to your page
            </button>
            {whose && <p className="muted">No data centers on our map within your distance. {whose}.</p>}
            <section className="foryou__section">
              <h3>What the area gets</h3>
              {deal.gets.length === 0 ? (
                <p className="note">No community benefits from data centers near you are documented yet.</p>
              ) : (
                <ul className="benefits">
                  {deal.gets.map((g) => (
                    <li key={g.where + g.value}>
                      {g.siteId ? (
                        <button type="button" className="benefits__site" onClick={() => onOpenSite(g.siteId!, "community")}>
                          {g.where}
                        </button>
                      ) : (
                        <strong>{g.where}</strong>
                      )}
                      <span>
                        {g.value.replace(/^./, (c) => c.toUpperCase())}
                        {/[.!?]$/.test(g.value) ? "" : "."}
                      </span>
                      {g.status && <span className="muted">{g.status}</span>}
                      {g.note && <span className="muted">{g.note}</span>}
                      {g.quote && <q className="quote">{g.quote}</q>}
                      {g.quotes?.map((q) => (
                        <q key={q} className="quote">
                          {q}
                        </q>
                      ))}
                      {g.items && (
                        <ul className="package">
                          {g.items.map((i) => (
                            <li key={i.label}>
                              <span>
                                {i.label}: ${i.amount.toLocaleString("en-US")}
                              </span>
                              <q className="quote">{i.quote}</q>
                            </li>
                          ))}
                        </ul>
                      )}
                      <span className="muted">
                        <Source item={g} />
                        {g.more?.map((m) => (
                          <span key={m.url}>
                            {" · "}
                            <a href={m.url} target="_blank" rel="noopener noreferrer">
                              {m.label}
                            </a>
                          </span>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="foryou__section">
              <h3>What the area takes on</h3>
              {deal.takesOn.map((t) => (
                <div key={t.topic}>
                  <h4>{t.label}</h4>
                  {t.status === "disclosed" ? (
                    <ul className="factlist">
                      {t.items.slice(0, 6).map((i) => (
                        <FactItem key={i.site + i.value} item={i} />
                      ))}
                    </ul>
                  ) : (
                    <span className="tag tag--not_disclosed">Not on record yet</span>
                  )}
                </div>
              ))}
            </section>
          </>
        ) : (
          <>
            <div className="briefing">
              {brief.note && <p className="briefing__note">{brief.note}</p>}
              <StoryCard story={brief.lead} lead onSection={openSection} />
              <div className="share-tiles" role="list" aria-label="Your share">
                {tiles.map((t) => (
                  <a
                    key={t.label}
                    role="listitem"
                    className="share-tile"
                    href={`#foryou-${t.section}`}
                    onClick={(e) => {
                      e.preventDefault();
                      openSection(t.section);
                    }}
                  >
                    <span className="share-tile__value">{t.value}</span>
                    <span className="share-tile__label">{t.label}</span>
                  </a>
                ))}
              </div>
              {brief.more.length > 0 && (
                <div className="briefing__more">
                  {brief.more.map((st) => (
                    <StoryCard key={st.id} story={st} onSection={openSection} />
                  ))}
                </div>
              )}
            </div>
            <div className="everything">
              <button type="button" className="everything__toggle" aria-expanded={allOpen} aria-controls="foryou-everything" onClick={() => toggleAll(!allOpen)}>
                <span>Everything for you</span>
                <span aria-hidden="true">{allOpen ? "−" : "›"}</span>
              </button>
              {allOpen && (
                <div id="foryou-everything" className="everything__body">
                  <div className="chips foryou__chips">
                    {profileChips(profile).map((c) => (
                      <span key={c} className="chip chip--static">
                        {c}
                      </span>
                    ))}
                    <button type="button" className="chip chip--edit" onClick={onEdit}>
                      Edit answers
                    </button>
                    <button type="button" className="chip chip--edit chip--quiet" onClick={onForget}>
                      Forget my answers
                    </button>
                  </div>
                  <p className={`coverage coverage--${coverage.level}`}>
                    <strong>{coverage.label}</strong> <span>{coverage.detail}</span>
                  </p>
                  {primary.map((x) => sections[x]())}
                  {primary.length > 0 && also.length > 0 && <h2 className="foryou__also">Also near you</h2>}
                  {also.map((x) => sections[x]())}
                  {gaps.notOnRecord.length > 0 && (
                    <p className="foryou__gaps">
                      <strong>Not on record yet:</strong> {gaps.notOnRecord.join(", ")}. We add facts only when a public source states them.
                    </p>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
