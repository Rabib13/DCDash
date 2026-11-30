// The project's sourcing rules as a pure function, so they can be unit tested.
// scripts/validate-data.mjs runs this against data/sites.json before every build.

export const STAGES = new Set([
  "announced",
  "proposed",
  "in_review",
  "approved",
  "under_construction",
  "built_not_energized",
  "built",
  "operating",
]);

/** Sites larger than this go on the map even without AI evidence (Rabib, 2026-11-27). */
export const MIN_MW = 5;

/** Facts holding job counts stated in a site's filings. */
export const JOB_COUNT_FACTS = new Set(["construction_jobs", "permanent_jobs"]);
/** Facts that must quote a dated source: job plans and community benefits. */
const QUOTED_FACTS = new Set([...JOB_COUNT_FACTS, "community_benefits"]);

export const FEED_KINDS = new Set(["greenhouse", "lever", "ashby", "smartrecruiters", "workday", "oracle", "amazon", "eightfold", "neogov", "jobvite-xml", "link"]);

/** Rules for data/job-feeds.json, the employers whose public job feeds the jobs page reads. */
export function checkFeeds(feeds) {
  const errors = [];
  const names = new Set();
  for (const [i, f] of (Array.isArray(feeds) ? feeds : []).entries()) {
    const where = `feed ${f.employer || `#${i}`}`;
    if (!f.employer) errors.push(`${where}: needs an employer`);
    if (names.has(f.employer)) errors.push(`${where}: listed twice`);
    names.add(f.employer);
    if (!FEED_KINDS.has(f.kind)) errors.push(`${where}: unknown kind "${f.kind}"`);
    if (!f.board && f.kind !== "link") errors.push(`${where}: needs a board`);
    else if (f.kind === "workday" && !/^https:\/\/[a-z0-9-]+\.wd\d+\.myworkdayjobs\.com\/[^/]+/i.test(f.board))
      errors.push(`${where}: Workday board must be like https://name.wd1.myworkdayjobs.com/Site`);
    for (const k of ["titleFilter", "titleExclude"]) {
      if (f[k] === undefined) continue;
      try {
        new RegExp(f[k], "i");
      } catch {
        errors.push(`${where}: ${k} is not a valid pattern`);
      }
    }
    if (typeof f.careersUrl !== "string" || !f.careersUrl.startsWith("https://")) errors.push(`${where}: careersUrl must be https`);
    else if (isTrackingLink(f.careersUrl)) errors.push(`${where}: careersUrl is a tracking link`);
  }
  if (!Array.isArray(feeds)) errors.push("job feeds must be a list");
  return errors;
}

const PATHWAY_KINDS = new Set(["apprenticeship", "pre-apprenticeship", "college", "training", "certificate", "company", "veterans", "workforce"]);

/** Ways into data center work, in data/pathways.json: each from the program's own page, quoted and dated. */
export function checkPathways(list) {
  const errors = [];
  const ids = new Set();
  for (const [i, p] of (Array.isArray(list) ? list : []).entries()) {
    const where = `pathway ${p.id || `#${i}`}`;
    if (!p.id) errors.push(`${where}: needs an id`);
    if (ids.has(p.id)) errors.push(`${where}: listed twice`);
    ids.add(p.id);
    if (!p.name) errors.push(`${where}: needs a name`);
    if (!p.provider) errors.push(`${where}: needs a provider`);
    if (!p.city) errors.push(`${where}: needs a city`);
    if (!PATHWAY_KINDS.has(p.kind)) errors.push(`${where}: unknown kind "${p.kind}"`);
    if (typeof p.url !== "string" || !p.url.startsWith("https://")) errors.push(`${where}: url must be https`);
    if (!p.quote || typeof p.quote !== "string") errors.push(`${where}: needs a quote from its page`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.checked ?? "")) errors.push(`${where}: checked must be a date (YYYY-MM-DD)`);
    if (p.noExperience !== undefined && typeof p.noExperience !== "boolean") errors.push(`${where}: noExperience must be true or false`);
    errors.push(...checkPlaced(where, p));
    if ((p.more ?? []).some((m) => typeof m?.url !== "string" || !m.url.startsWith("https://"))) errors.push(`${where}: more links must be https`);
  }
  errors.push(...pathwayQuoteGaps(list));
  if (!Array.isArray(list)) errors.push("pathways must be a list");
  return errors;
}

const DATED = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}, \d{4}\b/i;

/** Programs whose date (shown in "Open now") or "Free" tag has no quote of its own from the program's page. */
export function pathwayQuoteGaps(list) {
  const gaps = [];
  for (const p of Array.isArray(list) ? list : []) {
    if (DATED.test(p.status ?? "") && !p.fieldQuotes?.status) gaps.push(`${p.id}: status gives a date but has no quote (fieldQuotes.status)`);
    if (p.free === true && !p.fieldQuotes?.free) gaps.push(`${p.id}: free has no quote (fieldQuotes.free)`);
  }
  return gaps;
}

/** Citywide money and rules tied to data centers, in data/local-benefits.json: each quoted from a named source. */
export function checkLocalBenefits(list) {
  const errors = [];
  const ids = new Set();
  for (const [i, b] of (Array.isArray(list) ? list : []).entries()) {
    const where = `local benefit ${b.id || `#${i}`}`;
    if (!b.id) errors.push(`${where}: needs an id`);
    if (ids.has(b.id)) errors.push(`${where}: listed twice`);
    ids.add(b.id);
    if (!b.place) errors.push(`${where}: needs a place`);
    if (!b.value) errors.push(`${where}: needs a value`);
    if (!b.quote) errors.push(`${where}: needs a quote from its source`);
    if (!b.publisher) errors.push(`${where}: needs a publisher`);
    if (typeof b.url !== "string" || !b.url.startsWith("https://")) errors.push(`${where}: url must be https`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.checked ?? "")) errors.push(`${where}: checked must be a date (YYYY-MM-DD)`);
    errors.push(...checkMore(where, b.more));
  }
  if (!Array.isArray(list)) errors.push("local benefits must be a list");
  return errors;
}

/** Upcoming public votes: each needs a date, a city, its source's own words and an https link. */
export function checkVotes(list) {
  const errors = [];
  const ids = new Set();
  for (const [i, v] of (Array.isArray(list) ? list : []).entries()) {
    const where = `vote ${v.id || `#${i}`}`;
    if (!v.id) errors.push(`${where}: needs an id`);
    if (ids.has(v.id)) errors.push(`${where}: listed twice`);
    ids.add(v.id);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date ?? "")) errors.push(`${where}: date must be YYYY-MM-DD`);
    if (!v.city || !v.body || !v.title) errors.push(`${where}: needs a city, body and title`);
    if (!v.quote) errors.push(`${where}: needs a quote from its source`);
    if (!v.publisher) errors.push(`${where}: needs a publisher`);
    for (const key of ["url", "agendaUrl"]) {
      if (key === "agendaUrl" && v[key] === undefined) continue;
      if (typeof v[key] !== "string" || !v[key].startsWith("https://")) errors.push(`${where}: ${key} must be https`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.checked ?? "")) errors.push(`${where}: checked must be a date (YYYY-MM-DD)`);
    errors.push(...checkMore(where, v.also));
    errors.push(...checkPlaced(where, v));
  }
  if (!Array.isArray(list)) errors.push("votes must be a list");
  return errors;
}

/** Researched regions, in data/regions.json: where the badge says "Full coverage". */
export function checkRegions(list) {
  const errors = [];
  const ids = new Set();
  for (const [i, r] of (Array.isArray(list) ? list : []).entries()) {
    const where = `region ${r.id || `#${i}`}`;
    if (!r.id || !r.name) errors.push(`${where}: needs an id and a name`);
    if (ids.has(r.id)) errors.push(`${where}: listed twice`);
    ids.add(r.id);
    const [[w, s] = [], [e, n] = []] = Array.isArray(r.bounds) ? r.bounds : [];
    if (![w, s, e, n].every((x) => typeof x === "number") || !(w < e && s < n)) errors.push(`${where}: bounds must be [[west, south], [east, north]]`);
    if (r.coverage !== "full") errors.push(`${where}: coverage must be "full"`);
  }
  if (!Array.isArray(list)) errors.push("regions must be a list");
  return errors;
}

/** Outside California an entry needs its own coordinates: a state, and a lat and lon inside the US. */
function checkPlaced(where, x) {
  if (x.state === undefined || x.state === "CA") return [];
  const ok = /^[A-Z]{2}$/.test(x.state) && typeof x.lat === "number" && typeof x.lon === "number" && x.lat > 17 && x.lat < 72 && x.lon > -180 && x.lon < -60;
  return ok ? [] : [`${where}: outside California it needs a two-letter state and US coordinates (lat, lon)`];
}

/** Extra sources for one item: each needs a publisher, an https link, a published date and its own quote. */
function checkMore(where, more) {
  if (more === undefined) return [];
  if (!Array.isArray(more)) return [`${where}: extra sources must be a list`];
  return more.flatMap((m, i) => {
    const e = [];
    if (!m.publisher || !m.quote) e.push(`${where}: extra source #${i + 1} needs a publisher and a quote`);
    if (typeof m.url !== "string" || !m.url.startsWith("https://")) e.push(`${where}: extra source #${i + 1} url must be https`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(m.published ?? "")) e.push(`${where}: extra source #${i + 1} needs a published date (YYYY-MM-DD)`);
    return e;
  });
}

/** A city's rules on data centers, in data/city-rules.json: in place, or proposed with the date of the vote. */
export function checkCityRules(list) {
  const errors = [];
  const ids = new Set();
  for (const [i, r] of (Array.isArray(list) ? list : []).entries()) {
    const where = `city rule ${r.id || `#${i}`}`;
    if (!r.id) errors.push(`${where}: needs an id`);
    if (ids.has(r.id)) errors.push(`${where}: listed twice`);
    ids.add(r.id);
    if (!r.city || !r.value) errors.push(`${where}: needs a city and a value`);
    if (!["in_place", "proposed"].includes(r.status)) errors.push(`${where}: status must be in_place or proposed`);
    if (r.status === "proposed" && !/^\d{4}-\d{2}-\d{2}$/.test(r.vote ?? "")) errors.push(`${where}: a proposed rule needs the vote date (YYYY-MM-DD)`);
    if (!Array.isArray(r.quotes) || r.quotes.length === 0 || r.quotes.some((q) => typeof q !== "string" || !q)) errors.push(`${where}: needs at least one quote from its source`);
    if (!r.publisher) errors.push(`${where}: needs a publisher`);
    if (typeof r.url !== "string" || !r.url.startsWith("https://")) errors.push(`${where}: url must be https`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.published ?? "")) errors.push(`${where}: published must be a date (YYYY-MM-DD)`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.checked ?? "")) errors.push(`${where}: checked must be a date (YYYY-MM-DD)`);
  }
  if (!Array.isArray(list)) errors.push("city rules must be a list");
  return errors;
}

/** Region-wide facts, like a utility's rules for data centers: shown to visitors that utility serves. */
export function checkRegionalFacts(list) {
  const errors = [];
  const ids = new Set();
  for (const [i, f] of (Array.isArray(list) ? list : []).entries()) {
    const where = `regional fact ${f.id || `#${i}`}`;
    if (!f.id) errors.push(`${where}: needs an id`);
    if (ids.has(f.id)) errors.push(`${where}: listed twice`);
    ids.add(f.id);
    if (!f.utility || !f.topic || !f.value) errors.push(`${where}: needs a utility, topic and value`);
    if (!["PG&E", "SVP", "CA"].includes(f.utility)) errors.push(`${where}: utility must be PG&E, SVP or CA (all of California)`);
    if (!["decided", "disputed", "not_decided"].includes(f.status)) errors.push(`${where}: status must be decided, disputed or not_decided`);
    if (f.challenge) {
      const c = f.challenge;
      if (!c.value || !c.quote || !c.publisher) errors.push(`${where}: its challenge needs a value, quote and publisher`);
      if (typeof c.url !== "string" || !c.url.startsWith("https://")) errors.push(`${where}: its challenge url must be https`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(c.published ?? "")) errors.push(`${where}: its challenge needs a published date (YYYY-MM-DD)`);
    }
    if (!Array.isArray(f.quotes) || f.quotes.length === 0 || f.quotes.some((q) => typeof q !== "string" || !q)) errors.push(`${where}: needs at least one quote from its source`);
    if (!f.publisher) errors.push(`${where}: needs a publisher`);
    if (typeof f.url !== "string" || !f.url.startsWith("https://")) errors.push(`${where}: url must be https`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.published ?? "")) errors.push(`${where}: published must be a date (YYYY-MM-DD)`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.checked ?? "")) errors.push(`${where}: checked must be a date (YYYY-MM-DD)`);
  }
  if (!Array.isArray(list)) errors.push("regional facts must be a list");
  return errors;
}

const TRACKING_HOSTS = new Set(["to.indeed.com"]);
const TRACKING_PARAMS = ["from", "utm_source", "utm_medium", "utm_campaign", "tk"];

export function isTrackingLink(url) {
  try {
    const u = new URL(url);
    return TRACKING_HOSTS.has(u.hostname) || TRACKING_PARAMS.some((p) => u.searchParams.has(p));
  } catch {
    return false;
  }
}

/** Returns a list of human-readable rule violations. An empty list means the data is valid. */
export function checkData(data) {
  const errors = [];
  const sources = data.sources ?? {};

  const checkRefs = (where, refs) => {
    if (!Array.isArray(refs) || refs.length === 0) errors.push(`${where}: no source`);
    for (const ref of refs ?? []) if (!sources[ref]) errors.push(`${where}: unknown source "${ref}"`);
  };
  const checkUrl = (where, url) => {
    if (typeof url !== "string" || !url.startsWith("https://")) errors.push(`${where}: url must be https`);
  };
  // Links visitors click to apply must not be short-lived tracking redirects, which stop working.
  const checkJobUrl = (where, url) => {
    checkUrl(where, url);
    if (typeof url === "string" && isTrackingLink(url)) errors.push(`${where}: tracking link, use the plain job page url`);
  };

  for (const [key, s] of Object.entries(sources)) {
    checkUrl(`source ${key}`, s.url);
    if (!s.title || !s.publisher || !s.accessed) errors.push(`source ${key}: needs title, publisher and accessed date`);
  }

  const ids = new Set();
  for (const site of data.sites ?? []) {
    const where = `site ${site.id ?? "(no id)"}`;
    if (!site.id) errors.push(`${where}: needs an id`);
    if (ids.has(site.id)) errors.push(`${where}: duplicate id`);
    ids.add(site.id);
    if (!site.name || !site.city) errors.push(`${where}: needs a name and city`);
    if (!STAGES.has(site.stage)) errors.push(`${where}: unknown stage "${site.stage}"`);
    const mw = site.facts?.capacity_mw?.value;
    if (site.facts?.capacity_mw && typeof mw !== "number") errors.push(`${where}: capacity_mw must be a number`);
    if (!site.facts?.ai_use && !(typeof mw === "number" && mw > MIN_MW))
      errors.push(`${where}: only sites over ${MIN_MW} MW, or tied to AI by a source, belong on the map`);
    for (const [name, fact] of Object.entries(site.facts ?? {})) {
      if (fact.value === undefined || fact.value === null || fact.value === "") errors.push(`${where}.${name}: empty value`);
      checkRefs(`${where}.${name}`, fact.sources);
      if ("upTo" in fact && !(typeof fact.upTo === "number" && typeof fact.value === "number" && fact.upTo > fact.value))
        errors.push(`${where}.${name}: upTo must be a number above value`);
      // Job counts are plans in a filing: a number, in the filing's own words, from a dated document.
      if (JOB_COUNT_FACTS.has(name) && typeof fact.value !== "number") errors.push(`${where}.${name}: must be a number`);
      if (fact.quotes !== undefined && (!Array.isArray(fact.quotes) || fact.quotes.some((q) => typeof q !== "string" || !q)))
        errors.push(`${where}.${name}: quotes must be a list of quotes`);
      // A package's line items, each in the document's own words with its dollar amount.
      for (const [i, item] of (fact.items ?? []).entries())
        if (!item?.label || typeof item.amount !== "number" || !item.quote) errors.push(`${where}.${name}: item ${i + 1} needs a label, a dollar amount and a quote`);
      if (QUOTED_FACTS.has(name)) {
        if (!fact.quote) errors.push(`${where}.${name}: needs a quote from the ${JOB_COUNT_FACTS.has(name) ? "filing" : "source"}`);
        for (const ref of fact.sources ?? [])
          if (sources[ref] && !sources[ref].published) errors.push(`${where}.${name}: source "${ref}" needs a published date`);
      }
    }
    const { lat, lon, precision } = site.location ?? {};
    if ((lat == null) !== (lon == null)) errors.push(`${where}: lat and lon must both be set or both be null`);
    if (lat != null && precision !== "address") errors.push(`${where}: exact coordinates need precision "address"`);
    for (const [i, doc] of (site.documents ?? []).entries()) {
      checkUrl(`${where}.documents[${i}]`, doc.url);
      checkRefs(`${where}.documents[${i}]`, doc.sources);
    }
  }

  for (const [name, op] of Object.entries(data.operators ?? {})) {
    if (op.careers) {
      checkJobUrl(`operator ${name}.careers`, op.careers.url);
      checkRefs(`operator ${name}.careers`, op.careers.sources);
    }
    // Openings are read live from job feeds (data/job-feeds.json), never copied into the data.
    if (op.openings) errors.push(`operator ${name}: openings go stale, list the employer in data/job-feeds.json instead`);
  }

  return errors;
}
