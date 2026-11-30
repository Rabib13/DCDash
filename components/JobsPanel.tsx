"use client";

import { freshnessLabel, type JobsSnapshot } from "@/lib/jobfeeds";
import { NEAR_MILES, REFRESH_HOURS, type JobsView } from "@/lib/jobs-view";
import { dataset, factValueText, jobTotals, onMap } from "@/lib/sites";
import type { Fact } from "@/lib/types";
import pathways from "@/data/pathways.json";
import type { Pathway } from "@/lib/types";
import JobsBrowser from "./JobsBrowser";
import WaysIn from "./WaysIn";
import Benefits from "./Benefits";

const SITES = dataset.sites.filter(onMap);

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function FilingJobs() {
  const totals = jobTotals(SITES);
  const rows = SITES.filter((s) => s.facts.construction_jobs || s.facts.permanent_jobs);
  const num = (f: Fact | undefined) => (f ? factValueText(f) : "Not stated");
  return (
    <section className="jobs-filings" data-testid="filing-jobs">
      <h3>Jobs the projects expect to create</h3>
      <div className="stats">
        <p>
          <strong>{totals.permanent.total.toLocaleString("en-US")}</strong> permanent jobs planned
        </p>
        <p>
          <strong>{totals.construction.total.toLocaleString("en-US")}</strong> construction workers at each project&apos;s peak
        </p>
      </div>
      <p className="muted">
        Added up, the filings plan about {totals.permanent.total.toLocaleString("en-US")} permanent jobs and about{" "}
        {totals.construction.total.toLocaleString("en-US")} construction workers in each project&apos;s busiest month, from filings for{" "}
        {rows.length} of {totals.siteCount} sites. Construction is temporary, and the projects don&apos;t all build at the same time. These are
        plans stated in each filing, not counts of who works there today. Where a filing gives a range, the total uses the low end.
      </p>
      {rows.length > 0 && (
        <details>
          <summary>See each site&apos;s filing</summary>
          <div className="table-wrap">
            <table className="filing-table">
              <thead>
                <tr>
                  <th scope="col">Site</th>
                  <th scope="col">Construction (peak)</th>
                  <th scope="col">Permanent</th>
                  <th scope="col">Filing</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  const ids = [...new Set([...(s.facts.construction_jobs?.sources ?? []), ...(s.facts.permanent_jobs?.sources ?? [])])];
                  return (
                    <tr key={s.id}>
                      <th scope="row">
                        {s.name}
                        <span className="muted">{s.city}</span>
                      </th>
                      <td>{num(s.facts.construction_jobs)}</td>
                      <td>{num(s.facts.permanent_jobs)}</td>
                      <td>
                        {ids.map((id) => (
                          <a key={id} href={dataset.sources[id].url} target="_blank" rel="noopener noreferrer">
                            {dataset.sources[id].publisher}
                            {dataset.sources[id].published ? `, ${dataset.sources[id].published!.slice(0, 4)}` : ""}
                          </a>
                        ))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}

export default function JobsPanel({
  snap,
  view,
  onChange,
  onClose,
  onOpenSite,
}: {
  snap: JobsSnapshot | null | undefined;
  view: JobsView;
  onChange: (patch: Partial<JobsView>) => void;
  onClose: () => void;
  onOpenSite: (id: string) => void;
}) {
  const place = view.city || view.near;
  const ways = view.tab === "ways";
  const community = view.tab === "community";
  const jobsTab = !ways && !community;
  const title = ways
    ? "Ways into data center work"
    : community
      ? "Community benefits"
      : view.city
      ? `Jobs in ${view.city}`
      : view.near
        ? `Jobs within ${NEAR_MILES} miles of ${view.near}`
        : "Data center jobs in the Bay Area";
  return (
    <aside className="panel panel--jobs" aria-label="Open jobs">
      <div className="panel__head">
        <div>
          <h2>{title}</h2>
          {snap && jobsTab && (
            <p className="muted" data-testid="jobs-freshness">
              {freshnessLabel(snap.fetchedAt)} ({when(snap.fetchedAt)} Pacific). Refreshes every {REFRESH_HOURS} hours.
            </p>
          )}
        </div>
        <button type="button" className="close" onClick={onClose} aria-label="Close jobs">
          ×
        </button>
      </div>
      <div className="tabs" role="tablist" aria-label="Jobs">
        {(
          [
            ["", "Open jobs"],
            ["ways", "Ways in"],
            ["community", "Community"],
          ] as const
        ).map(([t, label]) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={view.tab === t}
            className={view.tab === t ? "tab tab--active" : "tab"}
            onClick={() => onChange({ tab: t })}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="panel__body">
        {ways && <WaysIn pathways={pathways as Pathway[]} initialKind={view.way as Pathway["kind"] | ""} />}
        {community && <Benefits onOpenSite={onOpenSite} />}
        {jobsTab && snap === undefined && <p className="muted">Loading open jobs…</p>}
        {jobsTab && snap === null && <p className="note">We couldn&apos;t load open jobs just now. Try again in a few minutes.</p>}
        {jobsTab && snap && (
          <>
            {place ? (
              <div className="place-actions">
                {view.city && (
                  <button type="button" className="chip" onClick={() => onChange({ city: "", near: view.city })}>
                    Widen to {NEAR_MILES} miles around {view.city}
                  </button>
                )}
                <button type="button" className="chip" onClick={() => onChange({ city: "", near: "" })}>
                  Show the whole Bay Area
                </button>
              </div>
            ) : (
              <Summary snap={snap} />
            )}
            {snap.refreshing && (
              <p className="note">We&apos;re still reading some employers&apos; job boards, so this list is incomplete. Reload in a minute or two.</p>
            )}
            <JobsBrowser jobs={snap.jobs} view={view} onChange={onChange} />
            <FeedNotes snap={snap} />
            {!place && <FilingJobs />}
            <details className="what-counts">
              <summary>What counts here</summary>
              <p>
                Jobs in Bay Area cities posted on the public job boards of companies that own, run, build or power the data centers on our map,
                and of AI companies whose infrastructure teams are based here, such as OpenAI and Anthropic. Those teams plan, buy and run
                computing power, often for data centers in other states. For employers that hire for much more than data centers, we keep only
                data center and infrastructure roles. Postings name a city, not a building, so we never say a job is at a specific site.
                Many construction and electrical jobs are hired through union halls, which don&apos;t post here, and some employers, such as
                CoreSite, Google and PG&amp;E, don&apos;t publish a job feed we can read yet.
              </p>
              <ul className="careers">
                {snap.feeds.map((f) => (
                  <li key={f.employer}>
                    <a href={f.careersUrl} target="_blank" rel="noopener noreferrer">
                      {f.employer} careers
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          </>
        )}
      </div>
    </aside>
  );
}

function Summary({ snap }: { snap: JobsSnapshot }) {
  const local = snap.jobs.filter((j) => !j.alsoElsewhere);
  const multi = snap.jobs.length - local.length;
  const employers = new Set(local.map((j) => j.employer)).size;
  return (
    <div className="jobs-summary">
      <p className="headline" data-testid="jobs-headline">
        {local.length} open jobs based in the Bay Area at {employers} employers
      </p>
      {multi > 0 && <p data-testid="jobs-multi">Plus {multi} more that can be based here or elsewhere.</p>}
      <p className="muted">Each circle on the map is a city. Its number and size are the jobs based only there, and its ring shows the kinds of work. A gray halo means more jobs there also list other places. Tap a circle to see its jobs.</p>
    </div>
  );
}

function FeedNotes({ snap }: { snap: JobsSnapshot }) {
  const problems = snap.feeds.filter((f) => !f.ok);
  const linkOnly = snap.feeds.filter((f) => f.linkOnly);
  return (
    <>
      {problems.length > 0 && (
        <ul className="note feed-problems" data-testid="feed-problems">
          {problems.map((f) => (
            <li key={f.employer}>
              {f.refreshedAt && f.count > 0
                ? `${f.employer}: couldn't refresh since ${when(f.refreshedAt)}, showing its last ${f.count} job${f.count === 1 ? "" : "s"}.`
                : `${f.employer}: couldn't reach its job board, so none of its jobs are listed.`}
            </li>
          ))}
        </ul>
      )}
      {linkOnly.length > 0 && (
        <p className="note" data-testid="link-only">
          These employers&apos; job boards don&apos;t allow automated reading, so their jobs aren&apos;t counted here. See them on their own sites:{" "}
          {linkOnly.map((f, i) => (
            <span key={f.employer}>
              {i > 0 && ", "}
              <a href={f.careersUrl} target="_blank" rel="noopener noreferrer">
                {f.employer}
              </a>
            </span>
          ))}
          .
        </p>
      )}
    </>
  );
}
