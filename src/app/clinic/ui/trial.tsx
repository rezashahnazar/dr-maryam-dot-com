"use client";

import { useState, useTransition } from "react";
import { guideAsk, guideMark } from "../actions";
import { ask as askClinic, THINKING } from "./client";
import { AiMark } from "./mark";

/** Asks the guide as a patient would, and says whether it answered well. */
export function Trial() {
  const [busy, go] = useTransition(), [q, setQ] = useState(""), [out, setOut] = useState<{ text?: string; error?: string; id?: string; go?: string }>({}), [done, setDone] = useState(false);
  const ask = (e: React.FormEvent) => { e.preventDefault(); go(async () => { const f = new FormData(); f.set("question", q); setDone(false); setOut(await askClinic(guideAsk, {}, f, THINKING)); }); };
  const mark = (good: boolean) => go(async () => { const f = new FormData(); f.set("id", out.id ?? ""); f.set("good", good ? "yes" : "no"); const s = await askClinic(guideMark, {}, f); if (s.error) setOut((x) => ({ ...x, error: s.error })); else setDone(true); });
  return (
    <div className="stack">
      <form className="set" onSubmit={ask}><input value={q} onChange={(e) => setQ(e.target.value)} maxLength={400} required aria-label="سؤال آزمایشی" placeholder="سؤالی که بیمار ممکن است بپرسد" /><button className="btn ai" type="submit" disabled={busy}><AiMark busy={busy} quiet />بپرسید</button></form>
      {out.error && <p className="err" role="alert">{out.error}</p>}
      {out.text && <blockquote className="ai said-by">{out.text}{out.go && <small>از صفحه‌ی «{out.go}»</small>}</blockquote>}
      {out.text && (done ? <p className="hint">ثبت شد.</p> : <div className="acts"><button type="button" className="btn small" disabled={busy} onClick={() => mark(true)}>درست بود</button><button type="button" className="btn ghost small" disabled={busy} onClick={() => mark(false)}>درست نبود</button></div>)}
    </div>
  );
}
