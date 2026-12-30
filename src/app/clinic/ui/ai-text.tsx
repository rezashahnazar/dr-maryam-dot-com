"use client";

import { useState, useTransition } from "react";
import { draftFor } from "../actions";
import { ask as askClinic, THINKING } from "./client";
import { AiMark } from "./mark";

/** Says that a value is still the model's. The colour lifts the moment a person changes it. */
export const still = (on: boolean) => (on ? { "data-ai": "" } : {});

/** An answer to a message: prepared beforehand or asked for here, and hers as soon as she changes a word. */
export function Answer({ label, value, draft, source, who, ask, copy }: { label: string; value: string; draft: string; source: string; who?: string; ask: boolean; copy: boolean }) {
  const [text, setText] = useState(value), [id, setId] = useState(draft), [mine, setMine] = useState(!value), [error, setError] = useState(""), [done, setDone] = useState(false), [busy, go] = useTransition();
  const write = () => go(async () => {
    const f = new FormData();
    f.set("text", source);
    if (who) f.set("who", who);
    const s = await askClinic(draftFor, {}, f, THINKING);
    setError(s.error ?? "");
    if (s.text) { setText(s.text); setId(s.id ?? ""); setMine(false); }
  });
  return (
    <>
      <label className="f" {...still(!mine)}><span>{label}<AiMark quiet={mine} /></span><textarea name="reply" rows={5} maxLength={2000} value={text} onChange={(e) => { setText(e.target.value); setMine(true); setDone(false); }} /></label>
      <input type="hidden" name="draft" value={id} />
      {!mine && <p className="hint">پیش‌نویس هوش مصنوعی است. بخوانید و هرچه لازم است عوض کنید.</p>}
      <div className="acts">
        {copy && <button type="button" className="btn ghost small" onClick={() => navigator.clipboard.writeText(text).then(() => setDone(true), () => {})}>{done ? "کپی شد" : "کپی پاسخ"}</button>}
        {ask && <button type="button" className="btn small ai soft" onClick={write} disabled={busy}><AiMark busy={busy} quiet />{busy ? "در حال نوشتن…" : id ? "پیش‌نویس دیگر" : "پیش‌نویس پاسخ"}</button>}
      </div>
      {error && <p className="err" role="alert">{error}</p>}
    </>
  );
}
