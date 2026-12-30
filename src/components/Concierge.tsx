"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { AiMark } from "@/app/clinic/ui/mark";
import { count } from "@/client/count";
import { useMoving } from "@/client/motion";
import { liveTimes, type Live } from "@/client/times";
import type { Lang } from "@/content/lang";
import { treatmentIn } from "@/content/said";
import { bySlug } from "@/content/treatments";
import { words } from "@/content/words";
import type { Found, Shown, Site } from "./Answers";
import { CallOffices } from "./BookingForm";

type Kit = typeof import("./Answers");
let kits: Promise<Kit> | null = null;
/** What answers is fetched when a hand comes near the field, and once. A failure is forgotten, so the next touch tries again. */
const kit = () => (kits ??= import("./Answers").catch((e) => { kits = null; throw e; }));
const sites: Partial<Record<Lang, Promise<Site | null>>> = {};
/** Prices, hours and written answers. Null when they could not be read; most answers do without them. */
const siteOf = (lang: Lang) => (sites[lang] ??= fetch(`/api/find?lang=${lang}`, { signal: AbortSignal.timeout(12_000) }).then((r) => (r.ok ? (r.json() as Promise<Site>) : null), () => null).then((x) => { if (!x) delete sites[lang]; return x; }));

/** The treatment last read about, remembered on this device only. */
const SEEN = "seen";
export const remember = (slug: string) => { try { localStorage.setItem(SEEN, slug); } catch { /* a private window keeps nothing */ } };
const recall = () => { try { return localStorage.getItem(SEEN) ?? undefined; } catch { return undefined; } };

/**
 * One field that answers from what the practice has published, while the visitor is still typing. Their own browser does
 * the understanding; a model is asked only when a sentence is sent and the browser was not sure.
 */
export function Concierge({ lang, about, prices = true, sheet = false }: { lang: Lang; about?: string; prices?: boolean; sheet?: boolean }) {
  const w = words[lang].ask, id = useId(), moving = useMoving(), field = useRef<HTMLInputElement>(null), turn = useRef(0);
  const [q, setQ] = useState(""), [eg, setEg] = useState(0), [near, setNear] = useState(false), [seen, setSeen] = useState(about);
  const [got, setGot] = useState<Kit | null>(null), [site, setSite] = useState<Site | null | undefined>(undefined), [live, setLive] = useState<Live | null>(null), [shown, setShown] = useState<Shown | null>(null), [busy, setBusy] = useState(false), [broken, setBroken] = useState(false);

  useEffect(() => setSeen(about ?? recall()), [about]);
  const ready = useCallback(async () => {
    // The answers fill in by themselves when these arrive. Nobody waits for them.
    void siteOf(lang).then(setSite); void liveTimes().then(setLive);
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
  // While typing: only what the browser itself is sure of, so nothing flickers.
  useEffect(() => {
    if (!got || !q.trim()) return;
    const t = setTimeout(() => {
      const alarm = got.alarmIn(q), found = alarm ? null : got.understand(q);
      if (alarm) setShown({ q, found: null, warning: got.warnIn(lang, alarm) });
      else if (found) setShown({ q, found });
    }, 160);
    return () => clearTimeout(t);
  }, [q, got, lang]);

  async function ask(text: string) {
    const words = text.trim().slice(0, 300), mine = ++turn.current;
    if (words.length < 2) return field.current?.focus();
    // On a phone the keyboard goes, so the answer has the screen.
    if (matchMedia("(pointer:coarse)").matches) field.current?.blur();
    setBusy(true);
    let k: Kit;
    try { k = got ?? (await ready()); } catch { if (mine === turn.current) { setBroken(true); setBusy(false); } return; }
    if (mine !== turn.current) return;
    const alarm = k.alarmIn(words), f = alarm ? null : k.understand(words), own: Shown = { q: words, found: f, ...(alarm && { warning: k.warnIn(lang, alarm) }) };
    // Which treatment it was about, and not one word of it.
    if (!alarm) for (const slug of k.aboutOf(words)) count("ask", `/treatments/${slug}`);
    if (alarm || f?.sure) { setShown(own); setBusy(false); return; }
    // Something is already on the screen while the rest is thought about.
    if (f) setShown(own);
    const more = await fetch("/api/find", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q: words, lang }), signal: AbortSignal.timeout(25_000) }).then((r) => (r.ok ? (r.json() as Promise<{ found?: Found | null; said?: Shown["text"]; warning?: string }>) : null)).catch(() => null);
    if (mine !== turn.current) return;
    setShown(more?.warning ? { q: words, found: null, warning: more.warning } : more?.found || more?.said ? { q: words, found: more.found ?? f, text: more.said, helped: true } : own);
    setBusy(false);
  }
  const send = (e: FormEvent) => { e.preventDefault(); const text = q.trim() || w.examples[eg]!; if (!q.trim()) setQ(text); void ask(text); };
  const press = (text: string) => { setQ(text); void ask(text); };

  const known = seen ? bySlug(seen) : undefined, t = known && treatmentIn(lang, known);
  const chips = [...(t ? [...(prices ? [w.price(t.name)] : []), w.before(lang === "fa" ? t.name : t.inline)] : []), w.today, w.soonest, ...(t ? [] : [w.spots]), ...(prices ? [w.prices] : [])].slice(0, 5);
  const answers = (
    <div className="answers" aria-live="polite" aria-busy={busy}>
      {broken ? <div className="card"><CallOffices lang={lang} /></div> : shown && got && <got.Answers lang={lang} shown={shown} site={site} live={live} />}
    </div>
  );
  return (
    <div className="concierge" onPointerEnter={() => void ready().catch(() => {})}>
      <form onSubmit={send} role="search">
        <label htmlFor={id} className="hide">{w.label}</label>
        <AiMark quiet busy={busy} />
        <div>
          <input ref={field} id={id} value={q} maxLength={300} autoComplete="off" enterKeyHint="search" onChange={(e) => { setQ(e.target.value); if (!e.target.value.trim()) { turn.current++; setShown(null); setBusy(false); } }} onFocus={() => { setNear(true); void ready().catch(() => {}); }} onBlur={() => setNear(false)} />
          {!q && <span className="eg" aria-hidden="true" key={eg}>{w.examples[eg]}</span>}
        </div>
        <button className="btn" type="submit">{w.send}</button>
      </form>
      <ul className="asks">{chips.map((c) => <li key={c}><button type="button" onClick={() => press(c)}>{c}</button></li>)}</ul>
      {sheet ? answers : <Grow>{answers}</Grow>}
      <p className="note">{w.note}</p>
    </div>
  );
}

/** Its height follows what is in it, so the page below moves aside instead of jumping. */
function Grow({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null), inside = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const see = new ResizeObserver(() => { if (box.current && inside.current) box.current.style.height = `${inside.current.offsetHeight}px`; });
    see.observe(inside.current!);
    return () => see.disconnect();
  }, []);
  return <div className="grow" ref={box}><div ref={inside}>{children}</div></div>;
}
