"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { Filled } from "@/lib/ai";
import { briefFor, looseClose, noteAdd, planDraft, planSign, visitFill } from "../actions";
import { Act } from "./client";
import { Mic } from "./mic";

export type BriefLine = { text: string; when: string };
export type Loose = { id: string; quote: string; why: string; when: string };
const fa = (n: number) => n.toLocaleString("fa-IR", { maximumFractionDigits: 2, useGrouping: false });
const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

/** Before: what the record says, each line with the day it comes from, and what was left open. */
export function Before({ patient, ready, loose, auto, on }: { patient: string; ready: BriefLine[] | null; loose: Loose[]; auto: boolean; on: boolean }) {
  const [lines, setLines] = useState(ready), [error, setError] = useState(""), [busy, go] = useTransition(), asked = useRef(false);
  const ask = () => go(async () => { const s = await briefFor({}, form({ patient })); if (s.error) setError(s.error); else setLines((s.data as BriefLine[]) ?? []); });
  useEffect(() => { if (on && auto && !ready && !asked.current) { asked.current = true; ask(); } });
  return (
    <div className="before">
      {lines ? <ul>{lines.map((l, i) => <li key={i}><p>{l.text}</p><small>{l.when}</small></li>)}</ul> : on ? <button type="button" className="btn ghost small" disabled={busy} onClick={ask}>{busy ? "در حال خواندن پرونده…" : "مرور پرونده"}</button> : null}
      {error && <p className="hint">{error}</p>}
      {loose.length > 0 && (
        <div className="loose">
          <h3>باز مانده از دفعه‌های قبل</h3>
          <ul>{loose.map((l) => (
            <li key={l.id}><p>«{l.quote}»</p><small>{l.when}. {l.why}</small>
              <div className="do"><Act action={looseClose}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="done" value="yes" /><button className="btn ghost small" type="submit">انجام شد</button></Act><Act action={looseClose}><input type="hidden" name="id" value={l.id} /><button className="text" type="submit">لازم نیست</button></Act></div>
            </li>
          ))}</ul>
        </div>
      )}
    </div>
  );
}

/** During: she says what happened, and the note, the treatment and the dates fill themselves for her to check. */
export function During({ patient, visit, on, voice, sample }: { patient: string; visit: string; on: boolean; voice: boolean; sample?: string }) {
  const [said, setSaid] = useState(""), [got, setGot] = useState<Filled | null>(null), [note, setNote] = useState(""), [error, setError] = useState(""), [busy, go] = useTransition();
  const fill = (words: string) => go(async () => {
    setError("");
    const s = await visitFill({}, form({ patient, said: words }));
    if (s.error || !s.data) return setError(s.error ?? "آماده نشد.");
    const f = s.data as Filled;
    setGot(f); setNote(f.note);
    window.dispatchEvent(new CustomEvent("clinic:fill", { detail: f }));
  });
  const parts = got ? [
    "یادداشت", got.name && `${got.name}${got.amount ? `، ${fa(got.amount)} ${got.item?.startsWith("botox") || got.item === "mesobotox" ? "واحد" : ""}`.trimEnd() : ""}`,
    ...got.areas.map((a) => `${a.area}${a.amount ? ` ${fa(a.amount)}` : ""}`), got.review && `بررسی ${fa(got.review)} روز بعد`, got.repeat && `تکرار ${fa(got.repeat)} روز بعد`,
  ].filter((x): x is string => Boolean(x)) : [];
  return (
    <div className="during">
      {on && (
        <>
          <div className="say">
            {voice && <Mic sample={sample} onText={(t) => { const all = said.trim() ? `${said.trim()}\n${t}` : t; setSaid(all); fill(all); }} />}
            <textarea value={said} onChange={(e) => setSaid(e.target.value)} rows={3} maxLength={6000} placeholder={voice ? "بگویید یا بنویسید امروز چه شد" : "بنویسید امروز چه شد، هرطور که راحت‌اید"} aria-label="گفته‌ی شما" />
          </div>
          <div className="acts"><button type="button" className="btn small" disabled={busy || said.trim().length < 8} onClick={() => fill(said)}>{busy ? "در حال مرتب‌کردن…" : "پرونده را پر کن"}</button><small className="soft">نام بیمار را نگویید.</small></div>
          {error && <p className="err" role="alert">{error}</p>}
          {got && <div className="filled" role="status"><ul>{parts.map((p) => <li key={p}>{p}</li>)}</ul>{got.missed.length > 0 && <p className="bad">در گفته‌ی شما پیدا نشد و خالی ماند: {got.missed.join("، ")}</p>}{got.warning && <p className="bad">هشدار شنیده شد: {got.warning}. اگر درست است، در بخش «هشدار و رضایت» ثبت کنید.</p>}</div>}
        </>
      )}
      <Act key={got?.id ?? "own"} action={noteAdd} className="stack" onDone={() => { setNote(""); setGot(null); setSaid(""); }}>
        <input type="hidden" name="patient" value={patient} /><input type="hidden" name="visit" value={visit} /><input type="hidden" name="kind" value="note" /><input type="hidden" name="draft" value={got?.id ?? ""} />
        <label className="f"><span>یادداشت</span><textarea name="body" rows={4} required maxLength={8000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <button className={on ? "btn ghost" : "btn"} type="submit">ثبت یادداشت</button>
      </Act>
    </div>
  );
}

/** After: plain words for the patient, from her own note and nothing else. Shown to them only once she signs. */
export function After({ patient, visit, on, now }: { patient: string; visit: string; on: boolean; now: string }) {
  const [body, setBody] = useState(now), [id, setId] = useState(""), [error, setError] = useState(""), [busy, go] = useTransition();
  const write = () => go(async () => { setError(""); const s = await planDraft({}, form({ patient, visit })); if (s.error || !s.text) return setError(s.error ?? "آماده نشد."); setBody(s.text); setId(s.id ?? ""); });
  return (
    <div className="stack">
      {on && <div className="acts"><button type="button" className="btn ghost small" disabled={busy} onClick={write}>{busy ? "در حال نوشتن…" : body ? "دوباره از یادداشت امروز" : "نوشتن از یادداشت امروز"}</button></div>}
      {error && <p className="err" role="alert">{error}</p>}
      <Act action={planSign} className="stack" stay>
        <input type="hidden" name="patient" value={patient} /><input type="hidden" name="visit" value={visit} /><input type="hidden" name="draft" value={id} />
        <label className="f"><span>آنچه بیمار می‌خواند</span><textarea name="body" rows={6} required maxLength={3000} value={body} onChange={(e) => setBody(e.target.value)} /></label>
        <button className="btn" type="submit">امضا و گذاشتن در صفحه‌ی بیمار</button>
      </Act>
    </div>
  );
}
