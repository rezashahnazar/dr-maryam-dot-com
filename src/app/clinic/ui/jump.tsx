"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { Plan } from "@/lib/command";
import { commandPlan, commandRun } from "../actions";
import { search, type Hit } from "../find";
import { Act } from "./client";
import { useGuides } from "./guide";
import { AiMark } from "./mark";

/** One box that opens anything: a patient, a screen, a setting or a guide. Ctrl or Cmd with K, from everywhere. */
type Place = { name: string; also?: string; href?: string; guide?: string; line?: string; /** The sentence itself, to be turned into a form. */ say?: true };
const plain = (s: string) => s.replace(/[\u200c\s]+/g, " ").replace(/ي/g, "ی").replace(/ك/g, "ک").trim().toLowerCase();
const glass = <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><circle cx="9" cy="9" r="5.5" /><path d="M13.2 13.2L17 17" /></svg>;

export function Jump({ places, ai = false }: { places: Place[]; ai?: boolean }) {
  const el = useRef<HTMLDialogElement>(null), [open, setOpen] = useState(false), [words, setWords] = useState(""), [people, setPeople] = useState<Hit[]>([]), [i, setI] = useState(0), [busy, setBusy] = useState(false), id = useId(), router = useRouter();
  const { guides, start } = useGuides(), turn = useRef(0), [plan, setPlan] = useState<Plan | "wait" | null>(null), asked = useRef(0);
  const close = () => { el.current?.close(); setOpen(false); setWords(""); setPeople([]); setI(0); setPlan(null); asked.current++; };
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.code === "KeyK") { e.preventDefault(); if (!document.querySelector("dialog[open]")) setOpen(true); } };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  useEffect(() => { if (open) el.current?.showModal(); }, [open]);
  useEffect(() => {
    const n = ++turn.current, w = words.trim();
    if (w.length < 2) { setPeople([]); setBusy(false); return; }
    setBusy(true);
    const t = setTimeout(async () => { const found = await search(w).catch(() => null); if (n === turn.current) { setPeople(found?.slice(0, 7) ?? []); setBusy(false); } }, 140);
    return () => clearTimeout(t);
  }, [words]);
  const list = useMemo(() => {
    const w = plain(words), all: Place[] = [...places, ...guides.map((g) => ({ name: g.title, also: g.line, line: "راهنما", guide: g.id }))];
    const found = w ? all.filter((p) => plain(`${p.name} ${p.also ?? ""}`).includes(w)).slice(0, 7) : places.slice(0, 9);
    // Three words or more are rarely a name. They may be something to do.
    const say = ai && words.trim().split(/\s+/).length > 2 ? [{ name: words.trim(), line: "انجام همین کار", say: true as const }] : [];
    return [...say, ...people.map((p): Place => ({ name: p.name, href: `/clinic/patients/${p.id}`, line: [p.shown, p.next || p.last].filter(Boolean).join("، ") })), ...found];
  }, [words, people, places, guides, ai]);
  const read = async (w: string, who?: string) => { const n = ++asked.current; setPlan("wait"); const p = await commandPlan(w, who).catch((): Plan => ({ why: "اینترنت جواب نداد. دوباره بزنید." })); if (n !== asked.current) return; if ("href" in p) { close(); router.push(p.href); } else setPlan(p); };
  const pick = (p?: Place) => { if (!p) return; if (p.say) return void read(p.name); close(); if (p.guide) start(p.guide); else if (p.href) router.push(p.href); };
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setI((x) => (x + (e.key === "ArrowDown" ? 1 : list.length - 1)) % Math.max(1, list.length)); }
    else if (e.key === "Enter") { e.preventDefault(); if (!plan) pick(list[i]); }
  };
  return (
    <>
      <button type="button" className="jump" data-guide="jump" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label="جست‌وجو">{glass}<span>جست‌وجو</span><kbd dir="ltr">⌘K</kbd></button>
      {open && (
        <dialog ref={el} className="finder" aria-label="جست‌وجو" onClose={close} onClick={(e) => { if (e.target === el.current) close(); }}>
          <div>
            <label data-busy={busy || undefined}>{glass}<input type="search" value={words} onChange={(e) => { setWords(e.target.value); setI(0); if (plan) { asked.current++; setPlan(null); } }} onKeyDown={key} placeholder={ai ? "نام بیمار، یک بخش، یا کاری که می‌خواهید انجام شود" : "نام یا موبایل بیمار، یا یک بخش"} aria-label="جست‌وجو" role="combobox" aria-expanded="true" aria-controls={id} aria-activedescendant={list[i] ? `${id}-${i}` : undefined} autoComplete="off" autoFocus /></label>
            {plan && <Form plan={plan} back={() => { asked.current++; setPlan(null); }} choose={(who) => void read(words.trim(), who)} done={close} />}
            <ul id={id} role="listbox" hidden={Boolean(plan)}>{list.map((p, n) => <li key={`${p.say ? "say" : p.href ?? p.guide}`} id={`${id}-${n}`} role="option" aria-selected={n === i} onPointerMove={() => setI(n)} onClick={() => pick(p)} className={p.say && "say-it"}><b>{p.name}</b>{p.line && <small>{p.say && <AiMark quiet />}{p.line}</small>}</li>)}</ul>
            {!plan && !list.length && !busy && <p className="empty">چیزی پیدا نشد.</p>}
          </div>
        </dialog>
      )}
    </>
  );
}

/** What was understood, filled in. Nothing has happened yet; the button is the person's. */
function Form({ plan, back, choose, done }: { plan: Plan | "wait"; back: () => void; choose: (id: string) => void; done: () => void }) {
  if (plan === "wait") return <div className="understood ai" role="status"><p className="told"><AiMark quiet busy />در حال پر کردن فرم</p></div>;
  if ("why" in plan) return <div className="understood"><p role="alert">{plan.why}</p><button type="button" className="text" onClick={back}>بازگشت</button></div>;
  if ("choose" in plan) return <div className="understood"><p>کدام «{plan.words}»؟</p><ul className="choose">{plan.choose.map((p) => <li key={p.id}><button type="button" onClick={() => choose(p.id)}><b>{p.name}</b><small><bdi dir="ltr">{p.mobile.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]!)}</bdi></small></button></li>)}</ul></div>;
  if (!("tool" in plan)) return null;
  return (
    <div className="understood ai">
      <h2><AiMark />{plan.title}</h2>
      <dl>{plan.lines.map(([a, b], i) => <div key={i}><dt>{a}</dt><dd className={a === "هم‌زمان با" ? "bad" : undefined}>{b}</dd></div>)}</dl>
      <Act action={commandRun} onDone={done}><input type="hidden" name="tool" value={plan.tool} /><input type="hidden" name="input" value={JSON.stringify(plan.input)} /><div className="do start"><button className={plan.danger ? "btn danger" : "btn"} type="submit" autoFocus>انجام شود</button><button type="button" className="text" onClick={back}>بازگشت</button></div></Act>
    </div>
  );
}
