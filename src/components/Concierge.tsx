"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { AiMark } from "@/app/clinic/ui/mark";
import { count } from "@/client/count";
import { useMoving } from "@/client/motion";
import { liveTimes } from "@/client/times";
import type { Lang } from "@/content/lang";
import { treatmentIn } from "@/content/said";
import { bySlug } from "@/content/treatments";
import { words } from "@/content/words";
import type { Days, Found, Shown, Site } from "./Answers";
import { CallOffices } from "./BookingForm";

type Kit = typeof import("./Answers");
let kits: Promise<Kit> | null = null;
/** What answers is fetched when a hand comes near the field, and once. A failure is forgotten, so the next touch tries again. */
const kit = () => (kits ??= import("./Answers").catch((e) => { kits = null; throw e; }));
const sites: Partial<Record<Lang, Promise<Site | null>>> = {};
/** Prices, hours and written answers. Null when they could not be read; most answers do without them. */
const siteOf = (lang: Lang) => (sites[lang] ??= fetch(`/api/find?lang=${lang}`, { signal: AbortSignal.timeout(12_000) }).then((r) => (r.ok ? (r.json() as Promise<Site>) : null), () => null).then((x) => { if (!x) delete sites[lang]; return x; }));
/** What comes within this time, or nothing. */
const within = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<null>((r) => setTimeout(r, ms, null))]);

/** The treatment last read about, remembered on this device only. */
const SEEN = "seen";
export const remember = (slug: string) => { try { localStorage.setItem(SEEN, slug); } catch { /* a private window keeps nothing */ } };
const recall = () => { try { return localStorage.getItem(SEEN) ?? undefined; } catch { return undefined; } };

/**
 * One field that answers from what the practice has published. While someone types it offers whole questions and never moves
 * the page; the answer comes when they send one. Their own browser does the understanding, and a model is asked only when
 * the browser was not sure.
 */
export function Concierge({ lang, about, prices = true, sheet = false }: { lang: Lang; about?: string; prices?: boolean; sheet?: boolean }) {
  const w = words[lang].ask, id = useId(), moving = useMoving(), field = useRef<HTMLInputElement>(null), form = useRef<HTMLFormElement>(null), turn = useRef(0);
  const [q, setQ] = useState(""), [eg, setEg] = useState(0), [near, setNear] = useState(false), [seen, setSeen] = useState(about);
  const [got, setGot] = useState<Kit | null>(null), [shown, setShown] = useState<Shown | null>(null), [busy, setBusy] = useState(false), [slow, setSlow] = useState(false), [broken, setBroken] = useState(false);
  const [open, setOpen] = useState(false), [on, setOn] = useState(-1);

  useEffect(() => setSeen(about ?? recall()), [about]);
  const ready = useCallback(async () => {
    void siteOf(lang); void liveTimes();
    const k = await kit();
    setGot(() => k); setBroken(false);
    return k;
  }, [lang]);
  // An example shows what can be asked, one after another, until someone comes near.
  useEffect(() => {
    if (!moving || near || q) return;
    const t = setInterval(() => { if (!document.hidden) setEg((n) => (n + 1) % w.examples.length); }, 3200);
    return () => clearInterval(t);
  }, [moving, near, q, w.examples.length]);
  // Most answers are there at once. Only one that takes a moment says that it does.
  useEffect(() => { if (!busy) return setSlow(false); const t = setTimeout(() => setSlow(true), 260); return () => clearTimeout(t); }, [busy]);
  // The question goes to the top of the screen when its answer would not fit below it.
  useEffect(() => {
    if (!shown || sheet) return;
    const t = setTimeout(() => {
      const f = form.current?.getBoundingClientRect(), a = document.getElementById(`${id}a`)?.getBoundingClientRect();
      if (f && a && f.top > 96 && f.bottom + a.height + 24 > innerHeight) scrollBy({ top: f.top - 84, behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
    }, 40);
    return () => clearTimeout(t);
  }, [shown, sheet, id]);

  // A sign that must not wait is answered before the sentence is finished.
  useEffect(() => {
    const alarm = got && q.trim() ? got.alarmIn(q) : null;
    if (!got || !alarm) return;
    const t = setTimeout(() => { turn.current++; setBusy(false); setOpen(false); setShown({ q: q.trim(), found: null, site: null, live: null, warning: got.warnIn(lang, alarm) }); }, 300);
    return () => clearTimeout(t);
  }, [q, got, lang]);

  async function ask(text: string) {
    const said = text.trim().slice(0, 300), mine = ++turn.current, stale = () => mine !== turn.current;
    if (said.length < 2) return field.current?.focus();
    // On a phone the keyboard goes, so the answer has the screen.
    if (matchMedia("(pointer:coarse)").matches) field.current?.blur();
    setQ(said); setOpen(false); setOn(-1); setBusy(true);
    let k: Kit;
    try { k = got ?? (await ready()); } catch { if (!stale()) { setBroken(true); setShown(null); setBusy(false); } return; }
    if (stale()) return;
    const show = (x: Partial<Shown> & { found: Found | null }) => { if (!stale()) { setShown({ q: said, site: null, live: null, ...x }); setBusy(false); } };
    const alarm = k.alarmIn(said);
    if (alarm) return show({ found: null, warning: k.warnIn(lang, alarm) });
    // Which treatment it was about, and not one word of it.
    for (const slug of k.aboutOf(said)) count("ask", `/treatments/${slug}`);
    const first = k.understand(said), part = first ? k.subject(first.topic) : "";
    // Waits for what the answer is made of, and does without it when it does not come.
    const [site, live] = await Promise.all([within(siteOf(lang), ["price", "pay", "result"].includes(part) ? 12_000 : ["doctor", "treatment", "before", "services", "mine", "hello"].includes(part) ? 0 : 1_500), part === "time" || part === "place" ? within(liveTimes() as Promise<Days>, part === "time" ? 8_000 : 1_500) : null]);
    if (stale()) return;
    const own = k.settle(first, said, site);
    if (own?.sure && !(site?.guide && (part === "ask" || part === "after"))) return show({ found: own, site, live });
    const more = await fetch("/api/find", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q: said, lang }), signal: AbortSignal.timeout(site?.guide ? 20_000 : 6_000) }).then((r) => (r.ok ? (r.json() as Promise<{ found?: Found | null; said?: Shown["text"]; warning?: string }>) : null)).catch(() => null);
    if (stale()) return;
    if (more?.warning) return show({ found: null, warning: more.warning });
    // A model that read it and found nothing of ours in it is believed, unless a treatment was named.
    const found = more?.found ?? (more?.found === null && !own?.about.length ? null : own), days = found && ["time", "place"].includes(k.subject(found.topic)) ? (live ?? (await within(liveTimes() as Promise<Days>, 4_000))) : live;
    show({ found, text: more?.said, site, live: days, helped: Boolean(more?.found) && more?.found?.topic !== own?.topic });
  }
  const clear = () => { turn.current++; setQ(""); setShown(null); setBusy(false); setBroken(false); setOpen(false); field.current?.focus(); };
  const offers = got && open && q.trim() ? got.offer(q, lang, prices, seen) : [], listed = offers.length > 0, done = Boolean(shown) && !busy && q.trim() === shown?.q;
  const send = (e: FormEvent) => { e.preventDefault(); void ask((listed && offers[on]) || q.trim() || w.examples[eg]!); };
  const keys = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (listed && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); setOn((n) => (e.key === "ArrowDown" ? (n + 1 >= offers.length ? -1 : n + 1) : n < 0 ? offers.length - 1 : n - 1)); }
    else if (e.key === "Escape" && listed) { e.preventDefault(); e.stopPropagation(); setOpen(false); setOn(-1); }
  };

  const known = seen ? bySlug(seen) : undefined, t = known && treatmentIn(lang, known);
  const first = [...(t ? [...(prices ? [w.price(t.name)] : []), w.before(lang === "fa" ? t.name : t.inline)] : []), w.today, w.soonest, ...(t ? [] : [w.spots]), ...(prices ? [w.prices] : []), w.studied].slice(0, 5);
  const asks = shown && got ? got.nextOf(lang, shown) : broken ? [] : first;
  return (
    <div className="concierge" onPointerEnter={() => void ready().catch(() => {})}>
      <div className="ask-field">
        <div className="pane" data-open={listed || undefined}>
          <form ref={form} onSubmit={send} role="search">
            <label htmlFor={id} className="hide">{w.label}</label>
            <AiMark quiet busy={busy} />
            <div>
              <input ref={field} id={id} value={q} maxLength={300} autoComplete="off" autoCorrect="off" enterKeyHint="search" role="combobox" aria-expanded={listed} aria-controls={`${id}l`} aria-autocomplete="list" aria-activedescendant={listed && on >= 0 ? `${id}-${on}` : undefined}
                onKeyDown={keys} onChange={(e) => { setQ(e.target.value); setOn(-1); setOpen(true); if (!e.target.value.trim() && busy) { turn.current++; setBusy(false); } }} onFocus={() => { setNear(true); void ready().catch(() => {}); }} onBlur={() => { setNear(false); setOpen(false); setOn(-1); }} />
              {!q && <span className="eg" aria-hidden="true" key={eg}>{w.examples[eg]}</span>}
            </div>
            {/* Two buttons, not one that changes its mind while it is being pressed. */}
            {done ? <button key="fresh" className="fresh" type="button" onClick={clear} aria-label={w.fresh}><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg><span>{w.fresh}</span></button>
              : <button key="go" className="btn" type="submit" aria-label={w.send}><svg viewBox="0 0 16 16" width="18" height="18" fill="none" aria-hidden="true"><path d="M8 13.5V2.5M3.5 7L8 2.5 12.5 7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg><span>{w.send}</span></button>}
          </form>
          <ul id={`${id}l`} role="listbox" aria-label={w.offers} hidden={!listed}>
            {/* The press must not take the keyboard away before it is heard. */}
            {offers.map((x, i) => <li key={x} id={`${id}-${i}`} role="option" aria-selected={i === on} onPointerDown={(e) => e.preventDefault()} onClick={() => void ask(x)}>{x}</li>)}
          </ul>
        </div>
      </div>
      <Grow>
        <div id={`${id}a`} className="answers" aria-live="polite" aria-busy={busy}>
          {broken ? <div className="answer"><CallOffices lang={lang} say={w.broken} /></div> : shown && got ? <got.Answer key={shown.q} lang={lang} shown={shown} /> : slow && <div className="answer wait"><p>{w.thinking}</p></div>}
        </div>
        {asks.length > 0 && <ul className="asks" key={shown?.q ?? ""}>{asks.map((c) => <li key={c}><button type="button" onClick={() => void ask(c)}>{c}</button></li>)}</ul>}
      </Grow>
      <p className="note">{w.note}</p>
    </div>
  );
}

/** Its height follows what is in it, so the page below moves aside instead of jumping. */
function Grow({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), inside = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const see = new ResizeObserver(() => { if (box.current && inside.current) box.current.style.height = `${inside.current.offsetHeight}px`; });
    see.observe(inside.current!);
    return () => see.disconnect();
  }, []);
  return <div className="grow" ref={box}><div ref={inside}>{children}</div></div>;
}
