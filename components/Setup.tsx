"use client";

import { useEffect, useId, useRef, useState } from "react";
import { coverageFor } from "@/lib/places";
import {
  CARE_HINT,
  CARE_LABEL,
  EDUCATION_LABEL,
  EMPTY_PROFILE,
  LANGUAGE_LABEL,
  RADII,
  radiusLabel,
  SITUATION_LABEL,
  WORK_LABEL,
  type Care,
  type Education,
  type Home,
  type Language,
  type Place,
  type Profile,
  type Situation,
  type WorkKind,
} from "@/lib/profile";

const keys = <T extends string>(o: Record<T, string>) => Object.keys(o) as T[];

function Choice({ pressed, onClick, children, wide }: { pressed: boolean; onClick: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <button type="button" className={wide ? "choice choice--wide" : "choice"} aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  );
}

/**
 * The three setup questions. Answers stay in this browser. On a first visit "Skip" (or Escape) goes straight to the
 * map; when editing, "Cancel" (or Escape) keeps the old answers.
 */
export default function Setup({
  initial,
  onDone,
  onSkip,
  onCancel,
}: {
  initial: Profile | null;
  onDone: (p: Profile) => void;
  onSkip: () => void;
  onCancel: () => void;
}) {
  const editing = initial !== null;
  const [step, setStep] = useState(1);
  const [p, setP] = useState<Profile>(initial ?? EMPTY_PROFILE);
  const [query, setQuery] = useState(initial?.place?.label ?? "");
  const [options, setOptions] = useState<Place[]>([]);
  // The query the last search answered, so "no match" shows only once we've really looked.
  const [searched, setSearched] = useState("");
  const [active, setActive] = useState(-1);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  const titleId = useId();
  const inputId = useId();
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const leave = editing ? onCancel : onSkip;

  const set = (patch: Partial<Profile>) => setP((v) => ({ ...v, ...patch }));
  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  // Escape leaves: it closes the suggestions first if they're open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (options.length > 0) setOptions([]);
      else leave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [options.length, leave]);

  // The browser's Back button steps back through the setup: each Next adds a history entry for its step.
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const at = (e.state as { dcSetupStep?: number } | null)?.dcSetupStep;
      setStep(typeof at === "number" && at >= 1 && at <= 3 ? at : 1);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const goNext = () => {
    window.history.pushState({ dcSetupStep: step + 1 }, "");
    setStep(step + 1);
  };
  const goBack = () => {
    if ((window.history.state as { dcSetupStep?: number } | null)?.dcSetupStep === step) window.history.back();
    else setStep(step - 1);
  };

  // Each step starts at its top. On a computer, the place box gets focus (on a phone that would pop the keyboard up).
  useEffect(() => {
    box.current?.scrollTo({ top: 0 });
    if (step === 1 && window.innerWidth > 640) input.current?.focus();
  }, [step]);

  useEffect(() => {
    if (!query.trim() || query === p.place?.label) {
      setOptions([]);
      setSearched("");
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/places?q=${encodeURIComponent(query)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : []))
        .then((list: Place[]) => {
          setOptions(list);
          setActive(-1);
          setSearched(query);
        })
        .catch(() => {});
    }, 150);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query, p.place?.label]);

  const pick = (o: Place) => {
    set({ place: o });
    setQuery(o.label);
    setOptions([]);
    setActive(-1);
  };

  const useMyLocation = () => {
    setLocateError(null);
    if (!navigator.geolocation) {
      setLocateError("This browser can't share your location. Type your city instead.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Math.round(pos.coords.latitude * 100) / 100;
        const lon = Math.round(pos.coords.longitude * 100) / 100;
        // Name the nearest city we know (asked of our own server), so the page says "Hayward" rather than "Near you".
        const named: Place | null = await fetch(`/api/places?lat=${lat}&lon=${lon}`)
          .then((r) => (r.ok ? r.json() : []))
          .then((list: Place[]) => list[0] ?? null)
          .catch(() => null);
        const place = named ?? { label: "Near you", city: "Near you", state: "", lat, lon };
        setP((v) => ({ ...v, place, radius: !named && v.radius === "state" ? 15 : v.radius }));
        setQuery(place.label);
        setOptions([]);
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setLocateError(
          err.code === 1
            ? "Your location is blocked for this site. Allow it in your browser's settings, or type your city."
            : "We couldn't find your location. Type your city instead.",
        );
      },
      { maximumAge: 600_000, timeout: 10_000 },
    );
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && options.length) {
      e.preventDefault();
      setActive((i) => (i + 1) % options.length);
    } else if (e.key === "ArrowUp" && options.length) {
      e.preventDefault();
      setActive((i) => (i <= 0 ? options.length - 1 : i - 1));
    } else if (e.key === "Enter" && options.length) {
      e.preventDefault();
      pick(options[active >= 0 ? active : 0]);
    }
  };

  const typed = query.trim();
  const zip = /^\d+$/.test(typed);
  // A half-typed ZIP isn't a miss yet; a full one we can't look up gets its own answer.
  const noMatch = !p.place && typed !== "" && searched === query && options.length === 0 && (!zip || typed.length >= 5);
  // Says only what happened. Never claims what we cover: that's the coverage badge's job, once a place is picked.
  const missText = zip
    ? `We can't find ZIP ${typed}. Check the number, type your town's name, or try "Use my location".`
    : `We can't find "${typed}". Check the spelling, add the state (like "Fremont, NE"), or try "Use my location"${editing ? "." : ", or skip to the map."}`;

  const titles = [
    editing ? "Edit your answers" : "AI data centers are going up in towns across the US. Let's see what it means for you.",
    "What do you care about?",
    "A bit about you",
  ];

  return (
    <div className="setup-backdrop">
      <div
        className="setup"
        role="dialog"
        aria-modal="true"
        ref={box}
        {...(editing ? { "aria-label": "Edit your answers" } : { "aria-labelledby": titleId })}
      >
        <div className="setup__top">
          <div className="setup__progress" aria-hidden="true">
            {[1, 2, 3].map((n) => (
              <span key={n} className={n <= step ? "on" : ""} />
            ))}
          </div>
          <span className="muted">Step {step} of 3{step === 3 ? " · all optional" : " · about 30 seconds in all"}</span>
          {editing ? (
            <button type="button" className="setup__skip" onClick={onCancel}>
              Cancel
            </button>
          ) : (
            step === 1 && (
              <button type="button" className="setup__skip" onClick={onSkip}>
                Skip, just show the map
              </button>
            )
          )}
        </div>
        <h2 id={titleId}>{titles[step - 1]}</h2>

        {step === 1 && (
          <>
            {!editing && (
              <p className="muted">Three quick steps, then a page about your area: jobs you could get, ways in, and what your community gets and gives up.</p>
            )}
            <div className="setup__field">
              <label htmlFor={inputId}>Where do you live or work?</label>
              <input
                id={inputId}
                ref={input}
                role="combobox"
                aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
                onKeyDown={onKeyDown}
                aria-expanded={options.length > 0}
                aria-controls={listId}
                aria-autocomplete="list"
                autoComplete="off"
                placeholder="City or ZIP, anywhere in the US"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (p.place && e.target.value !== p.place.label) set({ place: null });
                }}
              />
              {options.length > 0 && (
                <ul className="setup__options" role="listbox" id={listId}>
                  {options.map((o, i) => (
                    <li key={o.label}>
                      <button
                        type="button"
                        role="option"
                        id={`${listId}-${i}`}
                        aria-selected={i === active}
                        tabIndex={-1}
                        onClick={() => pick(o)}
                      >
                        {o.label}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {(noMatch || locateError) && (
                <p className="setup__status" role="status">
                  {locateError ?? missText}
                </p>
              )}
              <button type="button" className="setup__locate" onClick={useMyLocation} disabled={locating}>
                {locating ? "Finding you…" : "Use my location"}
              </button>
              {p.place && (
                <p className={`coverage coverage--${coverageFor(p.place).level}`}>
                  <strong>{coverageFor(p.place).label}</strong> <span>{coverageFor(p.place).detail}</span>
                </p>
              )}
            </div>
            <div className="setup__field">
              <span className="setup__label">I…</span>
              <div className="chips">
                {(["live", "work", "both"] as const).map((r) => (
                  <Choice key={r} pressed={p.relation === r} onClick={() => set({ relation: r })}>
                    {r === "live" ? "Live here" : r === "work" ? "Work here" : "Both"}
                  </Choice>
                ))}
              </div>
            </div>
            <div className="setup__field">
              <span className="setup__label">How far around you should we look?</span>
              <div className="chips">
                {RADII.map((r) => (
                  <Choice key={String(r)} pressed={p.radius === r} onClick={() => set({ radius: r })}>
                    {radiusLabel(r)}
                  </Choice>
                ))}
              </div>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <p className="muted">Pick as many as you like. Each one adds a section to your page, in the order you pick them.</p>
            <div className="setup__cares">
              {keys(CARE_LABEL).map((c: Care) => {
                const at = p.cares.indexOf(c);
                return (
                  <Choice key={c} wide pressed={at >= 0} onClick={() => setP((v) => ({ ...v, cares: toggle(v.cares, c) }))}>
                    <span className="choice__title">
                      {at >= 0 ? `${at + 1} · ` : ""}
                      {CARE_LABEL[c]}
                    </span>
                    <span className="choice__hint">{CARE_HINT[c]}</span>
                  </Choice>
                );
              })}
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <p className="muted">So we show jobs you can apply for and help that fits your home. Skip anything you&apos;d rather not say.</p>
            <div className="setup__field">
              <span className="setup__label">Right now, you&apos;re…</span>
              <div className="chips">
                {keys(SITUATION_LABEL).map((s: Situation) => (
                  <Choice key={s} pressed={p.situation === s} onClick={() => setP((v) => ({ ...v, situation: v.situation === s ? undefined : s }))}>
                    {SITUATION_LABEL[s]}
                  </Choice>
                ))}
              </div>
            </div>
            <div className="setup__field">
              <span className="setup__label">Your education or training</span>
              <div className="chips">
                {keys(EDUCATION_LABEL).map((e: Education) => (
                  <Choice key={e} pressed={p.education === e} onClick={() => setP((v) => ({ ...v, education: v.education === e ? undefined : e }))}>
                    {EDUCATION_LABEL[e]}
                  </Choice>
                ))}
              </div>
            </div>
            <div className="setup__field">
              <span className="setup__label">Kinds of work you&apos;d like</span>
              <div className="chips">
                {keys(WORK_LABEL).map((w: WorkKind) => (
                  <Choice key={w} pressed={p.work.includes(w)} onClick={() => setP((v) => ({ ...v, work: toggle(v.work, w) }))}>
                    {WORK_LABEL[w]}
                  </Choice>
                ))}
              </div>
            </div>
            <div className="setup__row">
              <div className="setup__field">
                <span className="setup__label">Your home</span>
                <div className="chips">
                  {(["rent", "own"] as Home[]).map((h) => (
                    <Choice key={h} pressed={p.home === h} onClick={() => setP((v) => ({ ...v, home: v.home === h ? undefined : h }))}>
                      {h === "rent" ? "I rent" : "I own"}
                    </Choice>
                  ))}
                </div>
              </div>
              <div className="setup__field">
                <label htmlFor={`${inputId}-lang`}>Language</label>
                <select id={`${inputId}-lang`} value={p.language} onChange={(e) => set({ language: e.target.value as Language })}>
                  {keys(LANGUAGE_LABEL).map((l) => (
                    <option key={l} value={l}>
                      {LANGUAGE_LABEL[l]}
                    </option>
                  ))}
                </select>
                {p.language !== "en" && <span className="muted">Translations are coming. For now the page is in English.</span>}
              </div>
            </div>
          </>
        )}

        <div className="setup__foot">
          {step > 1 ? (
            <button type="button" className="button button--quiet" onClick={goBack}>
              Back
            </button>
          ) : (
            <span className="muted">Saved only on this device. No account, no email.</span>
          )}
          {step < 3 ? (
            <button type="button" className="button" onClick={goNext} disabled={step === 1 && !p.place}>
              Next
            </button>
          ) : (
            <button type="button" className="button" onClick={() => onDone(p)}>
              Show my page
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
