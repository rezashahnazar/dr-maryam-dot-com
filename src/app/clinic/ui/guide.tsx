"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Guide, GuideStep } from "@/content/guides";
import type { Note, Shown, Start } from "@/lib/guides";
import { useSheet } from "@/client/sheet";
import { guideNote } from "../actions";
import { PasskeyAdd } from "./passkey";

/**
 * The guide: a welcome once, a pointer that walks over the real screens, and a place where every guide waits.
 * Which step someone is on lives in this tab, so it goes on after a page has changed. What they have finished is kept
 * with their account, so it follows them to another device.
 */
type At = { id: string; i: number };
type Tools = { start: (id: string, i?: number) => void; note: (n: Note) => void; state: Shown; guides: readonly Guide[]; first: readonly Start[]; role: string };
const Ctx = createContext<Tools | null>(null);
/** For the box that finds things. */
export const useGuides = () => useContext(Ctx)!;
const KEY = "clinic.guide", fa = (n: number) => n.toLocaleString("fa-IR");
const kept = (): At | null => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? "null") as At | null; } catch { return null; } };
const keep = (a: At | null) => { try { if (a) sessionStorage.setItem(KEY, JSON.stringify(a)); else sessionStorage.removeItem(KEY); } catch { /* the guide just ends with the page */ } };
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const cross = <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>;
const tick = <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Progress = ({ of, at }: { of: number; at: number }) => <div className="progress" aria-hidden="true">{Array.from({ length: of }, (_, i) => <i key={i} className={i <= at ? "on" : ""} />)}</div>;

export function GuideRoot({ guides, first, state: saved, name, role, remember, welcome, asks, children }: { /** Questions still wait for the doctor. */ asks: boolean; guides: readonly Guide[]; first: Start[]; state: Shown; name: string; role: string; remember: boolean; welcome: boolean; children: ReactNode }) {
  const [at, setAt] = useState<At | null>(null), [state, setState] = useState(saved), [ended, setEnded] = useState<string | null>(null);
  useEffect(() => setAt(kept()), []);
  const go = useCallback((a: At | null) => { keep(a); setAt(a); }, []);
  const note = useCallback((n: Note) => {
    setState((s) => ({ ...s, ...(n.welcomed && { welcomed: "now" }), ...(n.hidden !== undefined && { hidden: n.hidden }), ...(n.done && { done: { ...s.done, [n.done]: "now" } }) }));
    if (remember) void guideNote(n).catch(() => {});
  }, [remember]);
  const tools = useMemo<Tools>(() => ({ start: (id, i = 0) => { setEnded(null); go({ id, i }); }, note, state, guides, first, role }), [go, note, state, guides, first, role]);
  const guide = at ? guides.find((g) => g.id === at.id) : undefined;
  const finish = (id: string) => { go(null); note({ done: id }); setEnded(id); };
  // What to offer after a guide: the first thing still to be done here, then a guide not seen yet.
  const next = ended ? guides.find((g) => g.id === first.find((f) => !f.done && f.guide !== ended && !state.done?.[f.guide])?.guide) ?? guides.find((g) => g.id !== ended && !state.done?.[g.id]) : undefined;
  return (
    <Ctx.Provider value={tools}>
      {children}
      {welcome && !state.welcomed && !at && <Welcome name={name} role={role} guides={guides} />}
      {guide && at && <Pointer key={guide.id} guide={guide} i={Math.min(at.i, guide.steps.length - 1)} go={(i) => go({ id: guide.id, i })} close={() => go(null)} finish={() => finish(guide.id)} />}
      {ended && <div className="light all" aria-hidden="true" onClick={() => setEnded(null)} />}
      {ended && (
        <div className="coach mid" role="dialog" aria-label="پایان راهنما">
          <button type="button" className="x" onClick={() => setEnded(null)} aria-label="بستن">{cross}</button>
          <span className="tick">{tick}</span><h2>تمام شد</h2>
          <p>{asks ? "حالا چند پرسش کوتاه هست که فقط شما جوابش را می‌دانید. یکی‌یکی می‌پرسیم و هر کدام را خواستید، برای بعد بگذارید." : next ? `راهنمای بعدی: ${next.title}. ${next.line}.` : "همه‌ی راهنماها را دیده‌اید."}</p>
          <div className="do">{asks ? <a className="btn" href="/clinic/start" onClick={() => setEnded(null)}>دیدن پرسش‌ها</a> : next && <button type="button" className="btn" onClick={() => tools.start(next.id)}>{next.title}</button>}<button type="button" className="text" onClick={() => setEnded(null)}>بعداً</button></div>
        </div>
      )}
    </Ctx.Provider>
  );
}

const same = (path: string, now: string) => { const [p, q = ""] = path.split("?"), [np, nq = ""] = now.split("?"), have = new URLSearchParams(nq); return p === np && (Boolean(q) || !(have.has("id") || have.has("view"))) && [...new URLSearchParams(q)].every(([k, v]) => have.get(k) === v); };
type Box = { x: number; y: number; w: number; h: number };
/** A light on one part of the real screen, with a few words beside it. Everything under the light still works. */
function Pointer({ guide, i, go, close, finish }: { guide: Guide; i: number; go: (i: number) => void; close: () => void; finish: () => void }) {
  const step: GuideStep = guide.steps[i]!, last = i === guide.steps.length - 1, id = useId();
  const path = usePathname(), query = useSearchParams().toString(), here = same(step.path, `${path}?${query}`);
  const card = useRef<HTMLDivElement>(null), [box, setBox] = useState<Box | null>(null), [spot, setSpot] = useState<{ top: number; left: number } | null>(null);
  const router = useRouter();
  useEffect(() => { if (!here) router.push(step.path); }, [here, step.path, router]);
  useEffect(() => { document.documentElement.classList.add("guided"); return () => document.documentElement.classList.remove("guided"); }, []);
  useEffect(() => {
    if (!here) return;
    let el: Element | null = null, frame = 0, tries = 0, timer: ReturnType<typeof setTimeout>;
    const measure = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { const r = el?.getBoundingClientRect(); setBox(r && r.width ? { x: r.left - 8, y: r.top - 8, w: r.width + 16, h: r.height + 16 } : null); }); };
    const look = () => {
      el = step.at ? [...document.querySelectorAll(`[data-guide~="${step.at}"]`)].find((x) => x.getBoundingClientRect().width > 0) ?? null : null;
      if (!el && step.at && tries++ < 12) { timer = setTimeout(look, 120); return; }
      // A part that waits closed is opened first.
      const fold = el?.closest("details"); if (fold && !fold.open) fold.open = true;
      const r = el?.getBoundingClientRect(), smooth = calm() ? "auto" : "smooth";
      // On a phone the card sits at the bottom, so the part it speaks of goes to the top.
      if (r && innerWidth <= 900) scrollTo({ top: r.top + scrollY - 24, behavior: smooth });
      else if (r) el!.scrollIntoView({ block: r.height > innerHeight * 0.6 ? "start" : "center", behavior: smooth });
      measure();
      card.current?.focus({ preventScroll: true });
    };
    look();
    const seen = new ResizeObserver(measure);
    seen.observe(document.body);
    addEventListener("scroll", measure, { passive: true, capture: true }); addEventListener("resize", measure);
    return () => { clearTimeout(timer); cancelAnimationFrame(frame); seen.disconnect(); removeEventListener("scroll", measure, { capture: true }); removeEventListener("resize", measure); };
  }, [here, step]);
  useLayoutEffect(() => {
    const c = card.current;
    if (!c || !box || innerWidth <= 900) return setSpot(null);
    const w = c.offsetWidth, h = c.offsetHeight, gap = 14, edge = 16, inX = (x: number) => Math.min(Math.max(edge, x), innerWidth - w - edge), inY = (y: number) => Math.min(Math.max(edge, y), innerHeight - h - edge);
    const mid = box.x + box.w / 2 - w / 2;
    if (box.y + box.h + gap + h < innerHeight - edge) setSpot({ top: box.y + box.h + gap, left: inX(mid) });
    else if (box.y - gap - h > edge) setSpot({ top: box.y - gap - h, left: inX(mid) });
    else if (box.x - gap - w > edge) setSpot({ top: inY(box.y), left: box.x - gap - w });
    else if (box.x + box.w + gap + w < innerWidth - edge) setSpot({ top: inY(box.y), left: box.x + box.w + gap });
    else setSpot({ top: innerHeight - h - edge, left: inX(mid) });
  }, [box, step]);
  const on = () => (last ? finish() : go(i + 1)), back = () => i > 0 && go(i - 1);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]") || (e.target as HTMLElement).matches?.("input,textarea,select")) return;
      if (e.key === "Escape") close(); else if (e.key === "ArrowLeft") on(); else if (e.key === "ArrowRight") back();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });
  if (!here) return null;
  const top = typeof innerWidth === "number" && innerWidth <= 900 ? card.current?.getBoundingClientRect().top : undefined, tall = box && top !== undefined ? Math.max(0, Math.min(box.h, top - 12 - box.y)) : box?.h;
  return (
    <>
      <div className={box ? "light" : "light all"} aria-hidden="true" style={box ? { transform: `translate(${box.x}px,${box.y}px)`, width: box.w, height: tall } : undefined} />
      <div ref={card} className={`coach${box ? "" : " mid"}`} role="dialog" aria-labelledby={`${id}t`} aria-describedby={`${id}d`} tabIndex={-1} style={spot ?? undefined}>
        <button type="button" className="x" onClick={close} aria-label="بستن راهنما">{cross}</button>
        <small>{guide.title}{guide.steps.length > 1 && `، ${fa(i + 1)} از ${fa(guide.steps.length)}`}</small>
        <h2 id={`${id}t`}>{step.title}</h2>
        <p id={`${id}d`}>{step.text}</p>
        {guide.steps.length > 1 && <Progress of={guide.steps.length} at={i} />}
        <div className="do"><button type="button" className="btn" onClick={on}>{last ? "فهمیدم" : "بعدی"}</button>{i > 0 && <button type="button" className="text" onClick={back}>قبلی</button>}</div>
      </div>
    </>
  );
}

const hello: Record<string, { line: string; first: readonly string[] }> = {
  doctor: { line: "نوبت، پرونده، انبار و حساب هر دو مطب یک‌جاست و همه چیز از پیش آماده شده است.", first: [] },
  assistant: { line: "نوبت، پرداخت، انبار و پیام‌های مطب یک‌جاست.", first: ["today", "calendar", "pay", "messages"] },
  admin: { line: "ساعت کار، کارکنان، قیمت‌ها و رزرو آنلاین را از اینجا تنظیم می‌کنید.", first: [] },
};
/** Once, on the first day: who you are here, a quick way in, and the one thing you want to see first. */
function Welcome({ name, role, guides }: { name: string; role: string; guides: readonly Guide[] }) {
  const router = useRouter(), { note, start } = useContext(Ctx)!, el = useRef<HTMLDialogElement>(null), [i, setI] = useState(0), [quick, setQuick] = useState(false), id = useId();
  const mine = hello[role] ?? hello.assistant!, picks = mine.first.flatMap((x) => guides.find((g) => g.id === x) ?? []), steps = quick ? 3 : 2, choose = i === steps - 1;
  useEffect(() => { if (!el.current?.open) el.current?.showModal(); setQuick(Boolean(window.PublicKeyCredential && isSecureContext)); }, []);
  const leave = () => { el.current?.close(); note({ welcomed: true }); };
  return (
    <dialog ref={el} className="hello" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); leave(); }}>
      <div>
        <Progress of={steps} at={i} />
        {i === 0 && <><h2 id={id}>{role === "doctor" && !name.startsWith("دکتر") ? "دکتر " : ""}{name}، خوش آمدید</h2><p>{mine.line}</p><p>لازم نیست چیزی را از قبل بلد باشید. هر جا سؤالی داشتید، دکمه‌ی «راهنما» همان صفحه را قدم‌به‌قدم نشان می‌دهد.</p></>}
        {quick && i === 1 && <><h2 id={id}>دفعه‌ی بعد بدون رمز</h2><p>این دستگاه را یک بار ثبت کنید. از این به بعد با چهره یا اثر انگشت وارد می‌شوید.</p><PasskeyAdd /></>}
        {choose && !picks.length && <><h2 id={id}>از کجا شروع کنیم؟</h2><ul className="picks-first"><li><button type="button" onClick={() => { leave(); start("today"); }}><b>گشتی در برنامه</b><small>صفحه‌ی اول را در چند قدم نشان می‌دهیم.</small></button></li><li><button type="button" onClick={() => { leave(); router.push("/clinic/start"); }}><b>{role === "doctor" ? "چند پرسش کوتاه" : "پرسش‌های راه‌اندازی"}</b><small>یکی‌یکی. هر کدام را خواستید، برای بعد بگذارید.</small></button></li></ul></>}
        {choose && picks.length > 0 && <><h2 id={id}>اول کدام را ببینیم؟</h2><p>روی خود برنامه نشان می‌دهیم.</p><ul className="picks-first">{picks.map((g) => <li key={g.id}><button type="button" onClick={() => { leave(); start(g.id); }}><b>{g.title}</b><small>{g.line}</small></button></li>)}</ul></>}
        <div className="do">{!choose && <button type="button" className="btn" autoFocus onClick={() => setI(i + 1)}>ادامه</button>}{i > 0 && <button type="button" className="text" onClick={() => setI(i - 1)}>قبلی</button>}<button type="button" className="text later" onClick={leave}>{choose ? "خودم نگاه می‌کنم" : "بعداً"}</button></div>
      </div>
    </dialog>
  );
}

/** Always in reach: what this page can do, and every other guide. */
export function GuideButton() {
  const { guides, state, start, note, role } = useContext(Ctx)!, { open, show, close, end, dialog, head } = useSheet(), [find, setFind] = useState(""), id = useId();
  const path = usePathname(), query = useSearchParams().toString(), now = `${path}?${query}`;
  const go = (g: string) => { end(); start(g); };
  const flat = (s: string) => s.replace(/\u200c/g, " ").replace(/ي/g, "ی").replace(/ك/g, "ک"), word = flat(find.trim());
  const hit = (g: Guide) => !word || flat(`${g.title} ${g.line} ${g.steps.map((s) => `${s.title} ${s.text}`).join(" ")}`).includes(word);
  const here = word ? [] : guides.filter((g) => same(g.steps[0]!.path, now) || (g.id === "record" && /^\/clinic\/patients\/./.test(path))), rest = guides.filter((g) => !here.includes(g) && hit(g)), groups = [...new Set(rest.map((g) => g.group))];
  const Row = ({ g }: { g: Guide }) => <li><button type="button" onClick={() => go(g.id)}><span><b>{g.title}</b><small>{g.line}</small></span>{state.done?.[g.id] ? <i className="tick" aria-label="دیده شده">{tick}</i> : <em>{fa(g.steps.length)} قدم</em>}</button></li>;
  return (
    <>
      <button type="button" className="help" onClick={() => { setFind(""); show(); }} aria-haspopup="dialog"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M9.7 9.6a2.4 2.4 0 1 1 3.5 2.1c-.8.4-1.2.9-1.2 1.8" /><path d="M12 16.4v.1" /></svg><span>راهنما</span></button>
      {open && (
        <dialog {...dialog} className="sheet guide-list" aria-labelledby={id}>
          <div tabIndex={-1}>
            <header {...head}><h2 id={id}>راهنما</h2><button type="button" className="x" onClick={close} aria-label="بستن">{cross}</button></header>
            <div className="body">
              <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="مثلاً بستن حساب یا رضایت" aria-label="جست‌وجو در راهنما" />
              {role !== "assistant" && !word && <ul><li><a href="/clinic/start" onClick={close}><span><b>شروع کار</b><small>پرسش‌ها و تصمیم‌های اول، هر وقت خواستید</small></span></a></li></ul>}
              {here.length > 0 && <section><h3>همین صفحه</h3><ul>{here.map((g) => <Row key={g.id} g={g} />)}</ul></section>}
              {groups.map((k) => <section key={k}><h3>{k}</h3><ul>{rest.filter((g) => g.group === k).map((g) => <Row key={g.id} g={g} />)}</ul></section>)}
              {word && !rest.length && <p className="empty">چیزی پیدا نشد.</p>}
              {state.hidden && <button type="button" className="text" onClick={() => { note({ hidden: false }); close(); }}>برگرداندن «شروع کار» به صفحه‌ی امروز</button>}
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}

/** The first things to do, on the Today page until they are done or put away. */
export function FirstSteps() {
  const { state, start, note, first: items } = useContext(Ctx)!, left = items.filter((x) => !x.done), n = items.length - left.length;
  if (state.hidden || !left.length) return null;
  return (
    <section className="panel first" aria-label="شروع کار">
      <h2>شروع کار<span>{fa(n)} از {fa(items.length)}</span></h2>
      <Progress of={items.length} at={n - 1} />
      <ul>{left.map((x) => <li key={x.id}><button type="button" onClick={() => start(x.guide)} title={x.line}>{x.title}</button></li>)}</ul>
      <button type="button" className="text" onClick={() => note({ hidden: true })}>پنهان شود</button>
    </section>
  );
}

/** On the part itself: opens the guide at the very step that explains it. Nothing is drawn where no guide speaks of the part. */
export function HelpAt({ at }: { at: string }) {
  const { guides, start } = useContext(Ctx)!, names = at.split(" ");
  for (const g of guides) { const i = g.steps.findIndex((x) => x.at && names.includes(x.at)); if (i >= 0) return <button type="button" className="help-at" onClick={() => start(g.id, i)} aria-label={`راهنمای ${g.steps[i]!.title}`} title="راهنما">؟</button>; }
  return null;
}
