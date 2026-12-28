"use client";

import { usePathname, useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { Fragment, startTransition, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { cardWhy, NAME, nextWord, suggest, stoppedWord, why, type Block, type Card, type Piece, type Why } from "@/content/assistant";
import { SheetFrame } from "@/client/sheet-frame";
import { useSheet } from "@/client/sheet";
import { again, busy, draft, fresh, hear, load, now, onGo, other, send, setCard, stop, type Item, type Said } from "@/client/talk";
import type { Role } from "@/lib/staff";
import { cardPress } from "../actions";
import { search, type Hit } from "../find";
import { useGuides } from "./guide";
import { AiMark } from "./mark";
import { Mic } from "./mic";

export type Place = { name: string; also?: string; href?: string; guide?: string; line?: string };
export type AskProps = { places: readonly Place[]; ai: boolean; role: Role; records: boolean; /** In the demo the microphone says this and records nothing. */ sample?: string; voice: boolean };
type Row = Place & { ask?: true };

const PHONE = "(max-width:900px)";
const icon = (d: string, size = 18) => <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const plain = (s: string) => s.replace(/[\u200c\s]+/g, " ").replace(/ي/g, "ی").replace(/ك/g, "ک").trim().toLowerCase();
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const useTalk = () => useSyncExternalStore(hear, now, now);

/**
 * One place to find anything, ask anything and have anything prepared. On a computer it stands beside the page and leaves
 * the page as it is; on a phone it is the sheet. What is said in it outlives both, and every screen in between.
 */
export default function Ask({ open, close, onSign, ...p }: AskProps & { open: number; close: () => void; onSign: (s: "busy" | "new" | null) => void }) {
  const talk = useTalk(), sheet = useSheet(), [phone, setPhone] = useState(() => matchMedia(PHONE).matches), path = usePathname(), was = useRef(path), router = useRouter();
  const dock = useRef<HTMLElement>(null), field = useRef<HTMLTextAreaElement>(null), last = talk.turns.at(-1), running = last?.state === "running";
  useEffect(() => { const m = matchMedia(PHONE), f = () => setPhone(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  useEffect(() => { if (p.ai) void load(); }, [p.ai]);
  // The button that opens it shows that it is at work, or has finished something nobody has seen.
  const heard = useRef<string | null>(null);
  useEffect(() => { if (running) heard.current = last!.id; onSign(open ? null : running ? "busy" : last && heard.current === last.id ? "new" : null); if (open && !running) heard.current = null; }, [open, running, last, onSign]);
  const { show, close: shut, end } = sheet;
  useEffect(() => { if (!open || !phone) { if (sheet.open) end(); return; } show(); }, [open, phone]); // eslint-disable-line
  // The sheet closes itself, by a finger or a key; then this is closed too.
  const shown = useRef(false);
  useEffect(() => { if (sheet.open) shown.current = true; else if (shown.current) { shown.current = false; if (phone) close(); } }, [sheet.open, phone, close]);
  const leave = useCallback(() => {
    if (phone) return shut();
    const el = dock.current, a = el?.animate(calm() ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: "none" }, { transform: "translate3d(calc(-100% - 16px),0,0)" }], { duration: calm() ? 100 : 170, easing: "cubic-bezier(.4,0,.8,.4)", fill: "forwards" });
    if (a) a.finished.finally(close); else close();
  }, [phone, shut, close]);
  // On a phone a link leads away from here; beside the page it does not.
  useEffect(() => { if (was.current !== path) { was.current = path; if (phone && sheet.open) shut(); } }, [path, phone, sheet.open, shut]);
  useEffect(() => { onGo((href) => startTransition(() => router.push(href))); }, [router]);
  useEffect(() => { if (open && !phone) field.current?.focus(); }, [open, phone]);
  if (!open) return null;
  const side = talk.turns.length > 0 && <button type="button" className="text" onClick={() => { fresh(); field.current?.focus(); }}>گفت‌وگوی تازه</button>, title = p.ai ? <><AiMark quiet />{NAME}</> : "جست‌وجو";
  const inner = <Inside {...p} path={path} field={field} leave={leave} phone={phone} />;
  if (phone) return <SheetFrame sheet={sheet} className="tall" title={title} side={side}>{inner}</SheetFrame>;
  // Beside the column of links and not inside it: what sticks there would lie under the page.
  return createPortal(
    <section ref={dock} className="dock" role="dialog" aria-label={p.ai ? NAME : "جست‌وجو"} onKeyDown={(e) => { if (e.key !== "Escape" || e.defaultPrevented) return; e.preventDefault(); if (busy()) stop(); else leave(); }}>
      <header><h2>{title}</h2>{side}<button type="button" className="x" onClick={leave} aria-label="بستن">{icon("M5 5l10 10M15 5L5 15", 16)}</button></header>
      {inner}
    </section>,
    document.querySelector(".cl")!,
  );
}

function Inside({ places, ai, role, records, sample, voice, path, field, leave, phone }: AskProps & { path: string; field: RefObject<HTMLTextAreaElement | null>; leave: () => void; phone: boolean }) {
  const talk = useTalk(), { guides, start } = useGuides(), router = useRouter(), id = useId(), last = talk.turns.at(-1), running = last?.state === "running";
  const [words, setWords] = useState(draft.read), [people, setPeople] = useState<Hit[]>([]), [at, setAt] = useState<number | null>(null), turn = useRef(0), body = useRef<HTMLDivElement>(null);
  const write = (t: string) => { setWords(t); setAt(null); draft.keep(t); };
  useEffect(() => {
    const n = ++turn.current, w = words.trim();
    if (w.length < 2 || w.length > 60) { setPeople([]); return; }
    const t = setTimeout(async () => { const found = await search(w).catch(() => null); if (n === turn.current) setPeople(found?.slice(0, 5) ?? []); }, 140);
    return () => clearTimeout(t);
  }, [words]);
  const w = plain(words), long = words.trim().split(/\s+/).length > 2 || /[؟?]\s*$/.test(words);
  const list = useMemo((): Row[] => {
    if (!w) return ai ? [] : [...places.slice(0, 9)];
    const fit = [...places, ...guides.map((g): Place => ({ name: g.title, also: g.line, line: "راهنما", guide: g.id }))].filter((p) => plain(`${p.name} ${p.also ?? ""}`).includes(w)).slice(0, people.length > 2 ? 3 : 5);
    return [...people.map((p): Row => ({ name: p.name, href: `/clinic/patients/${p.id}`, line: [p.shown, p.next || p.last].filter(Boolean).join("، ") })), ...fit, ...(ai ? [{ name: words.trim(), line: "بپرسید", ask: true as const }] : [])];
  }, [w, words, people, places, guides, ai]);
  // A name or a screen is opened, a sentence is asked, unless the arrows say otherwise.
  const first = ai && (long || talk.turns.length > 0) ? list.length - 1 : 0, i = Math.min(at ?? first, list.length - 1), found = ai ? list.some((r) => !r.ask) : true;
  const ask = (text: string) => { if (!text.trim() || running) return; send(text.trim(), path); write(""); setPeople([]); if (!phone) field.current?.focus({ preventScroll: true }); };
  const pick = (r?: Row) => {
    if (!r) return;
    if (r.ask) return ask(r.name);
    write(""); setPeople([]);
    if (phone || r.guide) leave();
    if (r.guide) start(r.guide); else if (r.href) router.push(r.href);
  };
  const key = (e: KeyboardEvent) => {
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && list.length > 1 && (found || !ai) && !words.includes("\n")) { e.preventDefault(); setAt((i + (e.key === "ArrowDown" ? 1 : list.length - 1)) % list.length); }
    else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (list.length) pick(list[i]); }
    else if (e.key === "Escape" && words) { e.preventDefault(); e.stopPropagation(); write(""); }
  };
  // A new question goes to the top, and its answer grows below it without moving anything.
  const asked = useRef<string | null>(null);
  useLayoutEffect(() => {
    const b = body.current, el = b?.querySelector<HTMLElement>(".turn:last-child");
    if (!b || !el || !last || asked.current === last.id) return;
    const smooth = asked.current !== null && !calm(); asked.current = last.id;
    b.scrollTo({ top: el.offsetTop, behavior: smooth ? "smooth" : "instant" });
  }, [last]);
  const open = last?.items.filter((x) => x.k === "card").length ?? 0;
  useEffect(() => { if (open) body.current?.querySelector(".turn:last-child .card:last-of-type")?.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" }); }, [open]);
  // The keyboard of an iPhone lies over the page; the sheet ends above it.
  useEffect(() => {
    const v = window.visualViewport, el = body.current?.closest<HTMLElement>(".sheet");
    if (!phone || !v || !el) return;
    const fit = () => el.style.setProperty("--keys", `${Math.max(0, Math.round(innerHeight - v.height - v.offsetTop))}px`);
    fit(); v.addEventListener("resize", fit); v.addEventListener("scroll", fit);
    return () => { v.removeEventListener("resize", fit); v.removeEventListener("scroll", fit); };
  }, [phone]);
  const status = !last ? "" : running ? workWords(last, talk.lost) : last.state === "failed" && last.why ? why[last.why].words : last.items.flatMap((x) => (x.k === "text" ? x.ps.map(flat) : x.k === "warn" ? [x.words] : x.k === "card" ? [`${x.c.title}، آماده‌ی تأیید شما`] : [])).join(" ");
  return (
    <div className="talkbox">
      <div className="talk" ref={body} tabIndex={-1}>
        {talk.turns.map((t) => <Turn key={t.id} t={t} lost={talk.lost && t === last} path={path} last={t === last} guide={(g) => { if (phone) leave(); start(g); }} ask={ask} />)}
        {ai && !talk.turns.length && talk.known && !w && (
          <div className="open-with">
            <p>از کار مطب بپرسید، یا بگویید چه چیزی را آماده کنم.</p>
            <ul>{suggest(path, role, records).map((x) => <li key={x}><button type="button" onClick={() => ask(x)}>{x}</button></li>)}</ul>
          </div>
        )}
      </div>
      <p className="hid" role="status" aria-live="polite">{status}</p>
      <form className="say-line" onSubmit={(e) => { e.preventDefault(); pick(list[i]); }}>
        {list.length > 0 && found && <ul id={id} className="found" role="listbox" aria-label="پیدا شد">{list.map((r, n) => <li key={r.ask ? "ask" : r.href ?? r.guide} id={`${id}-${n}`} role="option" aria-selected={n === i} onPointerMove={() => { if (n !== i) setAt(n); }} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(r)}><b>{r.name}</b><small>{r.ask && <AiMark quiet />}{r.line}</small></li>)}</ul>}
        <textarea ref={field} rows={1} value={words} maxLength={1200} onChange={(e) => write(e.target.value)} onKeyDown={key} placeholder={ai ? "نام، پرسش، یا کاری که می‌خواهید" : "نام یا موبایل بیمار، یا یک بخش"} aria-label={ai ? "پرسش یا نام" : "جست‌وجو"} role="combobox" aria-expanded={found && list.length > 0} aria-controls={id} aria-autocomplete="list" aria-activedescendant={found && list[i] ? `${id}-${i}` : undefined} autoComplete="off" enterKeyHint={ai ? "send" : "go"} data-now />
        {running ? <button type="button" className="go stop" onClick={stop} aria-label="توقف">{<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><rect x="5" y="5" width="10" height="10" rx="2" fill="currentColor" /></svg>}</button>
          : words.trim() || !ai || !voice ? <button type="submit" className="go" disabled={!words.trim()} aria-label={ai ? "بپرسید" : "باز شود"}>{icon("M10 16V4.500M5 9l5-5 5 5")}</button>
            : <Mic sample={sample} onText={ask} />}
      </form>
    </div>
  );
}

const flat = (ps: Piece[]) => ps.map((p) => (typeof p === "string" ? p : p.name)).join("");
const LOOKING = "در حال دیدن ";
function workWords(t: Said, lost: boolean) {
  if (lost) return navigator.onLine ? "ارتباط قطع شد. دوباره وصل می‌شوم" : why.offline.words;
  const seen = t.looks.filter((x) => x.startsWith(LOOKING)).slice(-2).map((x) => x.slice(LOOKING.length));
  return seen.length > 1 && t.looks.at(-1)!.startsWith(LOOKING) ? `${LOOKING}${seen.join(" و ")}` : t.looks.at(-1) ?? "در حال آماده کردن جواب";
}

function Turn({ t, lost, path, last, guide, ask }: { t: Said; lost: boolean; path: string; last: boolean; guide: (id: string) => void; ask: (text: string) => void }) {
  const running = t.state === "running";
  return (
    <article className="turn">
      <h3>{t.asked}</h3>
      {t.items.map((x, n) => <Show key={x.k === "card" ? x.c.id : n} x={x} way={fromOf(x) !== fromOf(t.items[n + 1])} guide={guide} ask={ask} />)}
      {running && (lost ? <p className="ended">{workWords(t, lost)}</p> : <p className="told"><AiMark quiet busy />{workWords(t, lost)}</p>)}
      {t.state === "stopped" && <p className="ended"><span>{stoppedWord}</span>{last && <button type="button" className="text" onClick={() => again(t.id, path)}>{t.items.length ? nextWord.on : nextWord.again}</button>}</p>}
      {t.state === "failed" && t.why && <Ended w={t.why} some={t.items.length > 0} act={last ? () => (t.why === "other" ? other() : why[t.why!].next === "fresh" ? (fresh(), ask(t.asked)) : again(t.id, path)) : undefined} />}
    </article>
  );
}
function Ended({ w, some, act }: { w: Why; /** Part of the answer is there. */ some: boolean; act?: () => void }) {
  const { words, next: way } = why[w], next = way === "on" && !some ? "again" : way;
  return <p className="ended"><span>{words}</span>{next === "in" ? <a className="text" href="/clinic/login">{nextWord.in}</a> : next && act && <button type="button" className="text" onClick={act}>{nextWord[next]}</button>}</p>;
}
/** Two shapes of one result, one after the other, say only once where it came from. */
const fromOf = (x?: Item) => (x?.k === "block" && "from" in x.b ? x.b.from.href : undefined);
function Show({ x, way, guide, ask }: { x: Item; way: boolean; guide: (id: string) => void; ask: (text: string) => void }) {
  if (x.k === "text") return <div className="words">{x.ps.map((p, i) => <p key={i}>{p.map((s, k) => <Fragment key={k}>{typeof s === "string" ? <span>{s}</span> : <a href={`/clinic/patients/${s.id}`}>{s.name}</a>}</Fragment>)}</p>)}</div>;
  if (x.k === "warn") return <p className="alarm" role="alert">{x.words}</p>;
  if (x.k === "card") return <Prepared c={x.c} ask={ask} />;
  return <Drawn b={x.b} way={way} guide={guide} />;
}

/** Something to press. Until then nothing has happened, and afterwards it says what did. */
function Prepared({ c, ask }: { c: Card; ask: (text: string) => void }) {
  const box = useRef<HTMLElement>(null), doing = c.state === "doing", press = () => {
    // The button goes away; whoever works with keys stays where they were.
    box.current?.focus({ preventScroll: true });
    setCard(c.id, { state: "doing" });
    startTransition(async () => {
      const f = new FormData(); f.set("id", c.id);
      // Asked again after a lost answer, the clinic says what became of the first press and does nothing twice.
      for (let i = 0; i < 3; i++) try {
        const s = await cardPress({}, f), d = s.data as { said: string; href?: string } | undefined;
        return setCard(c.id, s.error ? { state: "failed", said: s.error } : { state: "done", said: d?.said ?? "انجام شد.", href: d?.href });
      } catch { await new Promise((r) => setTimeout(r, 900 * (i + 1))); }
      setCard(c.id, { state: "open", said: "اینترنت جواب نداد. دوباره بزنید؛ دو بار انجام نمی‌شود." });
    });
  };
  return (
    <section ref={box} tabIndex={-1} className="card" data-state={c.state} aria-label={c.title}>
      <h4><AiMark quiet busy={doing} />{c.title}</h4>
      <dl>{c.lines.map(([a, b], i) => <div key={i} className={a === "هم‌زمان با" || a === "توجه" ? "care" : undefined}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
      <footer>
        {c.state === "done" ? <p className="ok">{icon("M4 10.500l4 4L16 6", 16)}<span>{c.said}</span>{c.href && <a className="text" href={c.href}>دیدن</a>}</p>
          : c.state === "open" || doing ? <><button type="button" className={c.danger ? "btn danger" : "btn"} disabled={doing} onClick={press}>{doing ? "در حال انجام…" : "انجام شود"}</button>{c.said && <p className="bad" role="alert">{c.said}</p>}</>
            : <p className={c.state === "failed" ? "bad" : "soft"}><span>{c.said ?? "کنار گذاشته شد."}</span>{(c.said === cardWhy.changed || c.said === cardWhy.late) && <button type="button" className="text" onClick={() => ask(`«${c.title}» را دوباره آماده کن`)}>دوباره آماده کن</button>}</p>}
      </footer>
    </section>
  );
}

/** What was found, in the shape that reads fastest, with the way to all of it. */
function Drawn({ b, way, guide }: { b: Block; /** Whether the link to all of it stands under this one. */ way: boolean; guide: (id: string) => void }) {
  if (b.k === "link") return <a className="way" href={b.href}>{b.name}{icon("M12.500 5L7.500 10l5 5", 15)}</a>;
  if (b.k === "guide") return <button type="button" className="way" onClick={() => guide(b.id)}><span>{b.name}<small>{b.line}</small></span>{icon("M12.500 5L7.500 10l5 5", 15)}</button>;
  const n = (x: number) => x.toLocaleString("fa-IR"), more = "more" in b && b.more > 0 ? b.more : 0;
  let inside: ReactNode;
  if (b.k === "people") inside = <ul className="folk">{b.rows.map((r, i) => { const it = <><b>{r.name}</b><small>{r.line}{r.late && <>{r.line && "، "}<em>{r.late}</em></>}</small></>; return <li key={i}>{r.id ? <a href={`/clinic/patients/${r.id}`}>{it}</a> : <span>{it}</span>}</li>; })}</ul>;
  else if (b.k === "numbers") inside = <dl className="sums">{b.items.map((x) => <div key={x.name}><dt>{x.name}</dt><dd><bdi>{x.value}</bdi>{x.unit && <i>{x.unit}</i>}</dd></div>)}</dl>;
  else if (b.k === "bars") { const top = Math.max(...b.rows.map((r) => r.n)); inside = <ul className="rows">{b.rows.map((r) => <li key={r.name}><span>{r.name}</span><b>{r.value}</b><i aria-hidden="true" style={{ inlineSize: `${Math.max(2, (r.n / top) * 100)}%` }} /></li>)}</ul>; }
  else inside = <table><thead><tr>{b.cols.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr></thead><tbody>{b.rows.map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k} className={c.length < 16 ? "whole" : undefined}>{c}</td>)}</tr>)}</tbody></table>;
  return <figure className="drawn">{inside}{(way || more > 0) && <figcaption><a href={b.from.href}>{more ? `${n(more)} مورد دیگر در ${b.from.name}` : b.from.name}{icon("M12.500 5L7.500 10l5 5", 13)}</a></figcaption>}</figure>;
}
