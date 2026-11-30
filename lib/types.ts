export type Stage =
  | "announced"
  | "proposed"
  | "in_review"
  | "approved"
  | "under_construction"
  | "built_not_energized"
  | "built"
  | "operating";

export type Source = {
  title: string;
  publisher: string;
  url: string;
  published?: string;
  accessed: string;
};

export type Fact = {
  value: string | number;
  /** The high end when a source gives a range, like 19 to 21. `value` holds the low end. */
  upTo?: number;
  /** Keys into the dataset's `sources` map. Every fact needs at least one. */
  sources: string[];
  /** Exact words from the source, when the value is a paraphrase or a number. */
  quote?: string;
  note?: string;
  /** More quotes from the same sources, e.g. one per condition of approval. */
  quotes?: string[];
  /** A package's line items, each quoted from the document with its dollar amount. */
  items?: { label: string; amount: number; quote: string }[];
};

export type Site = {
  id: string;
  name: string;
  city: string;
  /** No state means California. */
  state?: string;
  /** Null until a source gives an address. The map then shows the city center, marked approximate. */
  location: { lat: number | null; lon: number | null; precision: "address" | "city" };
  stage: Stage;
  /** Needs `ai_use`, or `capacity_mw` over 5 (MIN_MW). See scripts/check-data.mjs. */
  facts: Record<string, Fact>;
  documents?: SiteDocument[];
};

/** A public document about a site, such as a permit, filing or environmental report. */
export type SiteDocument = {
  title: string;
  kind: "permit" | "environmental_review" | "filing" | "other";
  url: string;
  sources: string[];
};

export type Operator = {
  /** Shown instead of jobs when the operator's job board can't be linked, e.g. it is down. */
  careersNote?: string;
  /** The operator's own careers page or job board. */
  careers?: { url: string; sources: string[] };
};

export type Dataset = {
  asOf: string;
  sources: Record<string, Source>;
  /** Keyed by the exact value of a site's `operator` fact. */
  operators: Record<string, Operator>;
  sites: Site[];
};

export type Confidence = "confirmed" | "reported" | "not_disclosed";

/** A sourced way into data center work: an apprenticeship, college program or free training. */
export type Pathway = {
  id: string;
  name: string;
  provider: string;
  /** "company" is run by an employer; "workforce" is a job center or workforce board that pays for training. */
  /** Outside California: the program's state and coordinates. No state means a Bay Area city. */
  state?: string;
  lat?: number;
  lon?: number;
  kind: "apprenticeship" | "pre-apprenticeship" | "college" | "training" | "certificate" | "company" | "veterans" | "workforce";
  city: string;
  /** The program's own page. */
  url: string;
  /** Words from that page, so every listing can be checked. */
  quote: string;
  paid?: boolean;
  /** No tuition or class fees. */
  free?: boolean;
  /** Set only when the program's own page says no experience is needed. */
  noExperience?: boolean;
  /** "Hybrid · Remote", "In person" and the like, as the page says. */
  format?: string;
  address?: string;
  /** The page's own words behind a field, e.g. the date in `status` or the "Free" tag. See pathwayQuoteGaps. */
  fieldQuotes?: { status?: string; free?: string; who?: string; paid?: string; pay?: string; cost?: string };
  /** A short line for who pays when it isn't the learner, e.g. "Costs paid by Microsoft". */
  costTag?: string;
  /** A caution about the page itself, e.g. that its links are old. */
  note?: string;
  pay?: string;
  cost?: string;
  length?: string;
  who?: string;
  /** Application timing, when the page states it. */
  status?: string;
  more?: { label: string; url: string }[];
  /** The day the page was last read. */
  checked: string;
};
