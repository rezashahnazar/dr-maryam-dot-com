"use client";

import { courseOf } from "@/lib/course";
import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import type { Filled } from "@/lib/ai";
import { traces, type Trace } from "@/lib/spoken";
import { briefFor, looseClose, noteAdd, planDraft, planSign, visitFill } from "../actions";
import { still } from "./ai-text";
import { Act, ask as askClinic, Row, THINKING } from "./client";
import { AiMark } from "./mark";
import { Mic } from "./mic";

export type BriefLine = { text: string; when: string };
export type Loose = { id: string; quote: string; why: string; when: string };
const fa = (n: number) => n.toLocaleString("fa-IR", { maximumFractionDigits: 2, useGrouping: false });
const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

/** Before: what the record says, each line with the day it comes from, and what was left open. */
export function Before({ patient, ready, loose, auto, on }: { patient: string; ready: BriefLine[] | null; loose: Loose[]; auto: boolean; on: boolean }) {
  const [lines, setLines] = useState(ready), [fresh, setFresh] = useState(false), [error, setError] = useState(""), [busy, go] = useTransition(), asked = useRef(false);
  const ask = () => go(async () => { const s = await askClinic(briefFor, {}, form({ patient }), THINKING); if (s.error) setError(s.error); else { setFresh(true); setLines((s.data as BriefLine[]) ?? []); } });
  useEffect(() => { if (on && auto && !ready && !asked.current) { asked.current = true; ask(); } });
  if (on && !lines && !loose.length && !busy) return <div className="before">{error && <p className="hint">{error}</p>}<button type="button" className="btn small ai soft" onClick={ask}><AiMark quiet />مرور پرونده</button></div>;
  return (
    <div className="ai before" data-busy={busy || undefined}>
      <p className="by"><AiMark busy={busy} quiet />{busy ? "در حال خواندن پرونده…" : "هوش مصنوعی، از پرونده"}</p>
      {lines ? <ul className={fresh ? "arrive" : ""}>{lines.map((l, i) => <li key={i} style={{ "--i": i } as CSSProperties}><p>{l.text}</p><small>{l.when}</small></li>)}</ul> : on && !busy && <button type="button" className="btn small ai soft" onClick={ask}>مرور پرونده</button>}
      {error && <p className="hint">{error}</p>}
      {loose.length > 0 && (
        <div className="loose">
          <h3>مانده از دفعه‌های قبل</h3>
          <ul>{loose.map((l) => (
            <Row key={l.id} kind="" status=""><p>«{l.quote}»</p><small>{l.when}. {l.why}</small>
              <div className="do"><Act action={looseClose} now="gone"><input type="hidden" name="id" value={l.id} /><input type="hidden" name="done" value="yes" /><button className="btn ghost small" type="submit">انجام شد</button></Act><Act action={looseClose} now="gone"><input type="hidden" name="id" value={l.id} /><button className="text" type="submit">لازم نیست</button></Act></div>
            </Row>
          ))}</ul>
        </div>
      )}
    </div>
  );
}

/** Her words, with the parts that became a value underlined. The layer below also gives the box its height. */
function Heard({ said, onChange, marks, on, placeholder }: { said: string; onChange: (s: string) => void; marks: Trace[]; on: string; placeholder: string }) {
  const parts: ReactNode[] = [];
  let at = 0;
  marks.forEach((m, i) => { parts.push(said.slice(at, m.from), <mark key={m.key} className={on === m.key ? "on" : ""} style={{ "--i": i } as CSSProperties}>{said.slice(m.from, m.to)}</mark>); at = m.to; });
  parts.push(said.slice(at), "\n");
  return <div className="heard" data-dim={on || undefined}><div aria-hidden="true">{parts}</div><textarea value={said} onChange={(e) => onChange(e.target.value)} rows={3} maxLength={6000} placeholder={placeholder} aria-label="گفته‌ی شما" /></div>;
}

/** During: she says what happened, and the note, the treatment and the dates fill themselves for her to check. */
export function During({ patient, visit, on, voice, sample }: { patient: string; visit: string; on: boolean; voice: boolean; sample?: string }) {
  const [said, setSaid] = useState(""), [got, setGot] = useState<Filled | null>(null), [note, setNote] = useState(""), [mine, setMine] = useState(true), [over, setOver] = useState(""), [error, setError] = useState(""), [busy, go] = useTransition();
  const fill = (words: string) => go(async () => {
    setError("");
    const s = await askClinic(visitFill, {}, form({ patient, said: words }), THINKING);
    if (s.error || !s.data) return setError(s.error ?? "آماده نشد.");
    const f = s.data as Filled;
    setGot(f); setNote(f.note); setMine(false);
    window.dispatchEvent(new CustomEvent("clinic:fill", { detail: f }));
  });
  const marks = useMemo(() => (got && got.said.trim() === said.trim() ? traces(said, got) : []), [got, said]);
  const parts = got ? ([
    ["note", "یادداشت"], ["item", got.name && `${got.name}${got.amount ? `، ${fa(got.amount)} ${got.item?.startsWith("botox") || got.item === "mesobotox" ? "واحد" : ""}`.trimEnd() : ""}`],
    ...got.areas.map((a) => [`a:${a.area}`, `${a.area}${a.amount ? ` ${fa(a.amount)}` : ""}`]), ["review", got.review && `بررسی ${fa(got.review)} روز بعد`], ["repeat", got.repeat && `تکرار ${fa(got.repeat)} روز بعد`],
  ] as [string, string | null | 0][]).filter((x): x is [string, string] => Boolean(x[1])) : [];
  return (
    <div className="during">
      {on && (
        <div className="ai" data-busy={busy || undefined}>
          <div className="say">
            {voice && <Mic sample={sample} onText={(t) => { const all = said.trim() ? `${said.trim()}\n${t}` : t; setSaid(all); fill(all); }} />}
            <Heard said={said} onChange={setSaid} marks={marks} on={over} placeholder={voice ? "بگویید یا بنویسید امروز چه شد" : "بنویسید امروز چه شد، هرطور که راحت‌اید"} />
          </div>
          <div className="acts"><button type="button" className="btn small ai" disabled={busy || said.trim().length < 8} onClick={() => fill(said)}><AiMark busy={busy} quiet />{busy ? "در حال مرتب کردن…" : "پر کردن پرونده"}</button><small className="soft">نام بیمار را نگویید.</small></div>
          {error && <p className="err" role="alert">{error}</p>}
          {got && (
            <div className="filled" role="status">
              <ul key={got.id} className="arrive">{parts.map(([k, p], i) => { const from = marks.some((m) => m.key === k), look = { onPointerEnter: () => setOver(k), onPointerLeave: () => setOver(""), onFocus: () => setOver(k), onBlur: () => setOver("") }; return <li key={k} style={{ "--i": i } as CSSProperties}>{from ? <button type="button" {...look} onClick={() => setOver(k)}>{p}</button> : <span>{p}</span>}</li>; })}</ul>
              {got.missed.length > 0 && <p className="bad">در گفته‌ی شما پیدا نشد و خالی ماند: {got.missed.join("، ")}</p>}{got.warning && <p className="bad">هشدار شنیده شد: {got.warning}. اگر درست است، در بخش «هشدار و رضایت» ثبت کنید.</p>}
            </div>
          )}
        </div>
      )}
      <Act key={got?.id ?? "own"} action={noteAdd} className="stack" onDone={() => { setNote(""); setGot(null); setSaid(""); setMine(true); }}>
        <input type="hidden" name="patient" value={patient} /><input type="hidden" name="visit" value={visit} /><input type="hidden" name="kind" value="note" /><input type="hidden" name="draft" value={got?.id ?? ""} />
        <label className="f" {...still(!mine)}><span>یادداشت<AiMark quiet={mine} /></span><textarea name="body" rows={4} required maxLength={8000} value={note} onChange={(e) => { setNote(e.target.value); setMine(true); }} /></label>
        <button className={on ? "btn ghost" : "btn"} type="submit">ثبت یادداشت</button>
      </Act>
    </div>
  );
}

/** After: plain words for the patient, from her own note and nothing else. Shown to them only once she signs. */
export function After({ patient, visit, on, now }: { patient: string; visit: string; on: boolean; now: string }) {
  const [body, setBody] = useState(now), [id, setId] = useState(""), [mine, setMine] = useState(true), [error, setError] = useState(""), [busy, go] = useTransition();
  // What the patient's page will count down, so she sees it before she signs.
  const limits = courseOf(body, new Date()).flatMap((x) => (x.limit ? [`«تا ${x.limit.until}»`] : []));
  const write = () => go(async () => { setError(""); const s = await askClinic(planDraft, {}, form({ patient, visit }), THINKING); if (s.error || !s.text) return setError(s.error ?? "آماده نشد."); setBody(s.text); setId(s.id ?? ""); setMine(false); });
  return (
    <div className="stack">
      {on && <div className="acts"><button type="button" className="btn small ai soft" disabled={busy} onClick={write}><AiMark busy={busy} quiet />{busy ? "در حال نوشتن…" : body ? "دوباره از یادداشت امروز" : "نوشتن از یادداشت امروز"}</button></div>}
      {error && <p className="err" role="alert">{error}</p>}
      <Act action={planSign} className="stack" stay>
        <input type="hidden" name="patient" value={patient} /><input type="hidden" name="visit" value={visit} /><input type="hidden" name="draft" value={id} />
        <label className="f" {...still(!mine)}><span>آنچه بیمار می‌خواند<AiMark quiet={mine} /></span><textarea name="body" rows={6} required maxLength={3000} value={body} onChange={(e) => { setBody(e.target.value); setMine(true); }} /></label>
        {limits.length > 0 && <p className="soft">{limits.join(" و ")} برای بیمار شمرده می‌شود و سر وقت خط می‌خورد.</p>}
        <button className="btn" type="submit">امضا و گذاشتن در صفحه‌ی بیمار</button>
      </Act>
    </div>
  );
}
