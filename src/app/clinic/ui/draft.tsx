"use client";

import { useRef, useState, useTransition } from "react";
import { draftFor } from "../actions";

/** Asks for a draft and puts it in the box above for a person to change. */
export function DraftInto({ kind, field, label, patient, source }: { kind: "note" | "reply"; field: string; label: string; patient?: string; source?: string }) {
  const [busy, go] = useTransition(), [error, setError] = useState(""), [id, setId] = useState("");
  const el = useRef<HTMLSpanElement>(null);
  const run = () => go(async () => {
    const box = el.current?.closest("form")?.elements.namedItem(field) as HTMLTextAreaElement | null;
    const f = new FormData();
    f.set("kind", kind); f.set("patient", patient ?? ""); f.set("text", source ?? box?.value ?? "");
    const s = await draftFor({}, f);
    setError(s.error ?? "");
    if (s.text && box) { box.value = s.text; box.focus(); setId(s.id ?? ""); }
  });
  return <span ref={el} className="draft"><button type="button" className="btn ghost small" onClick={run} disabled={busy}>{busy ? "در حال نوشتن…" : label}</button><input type="hidden" name="draft" value={id} />{error && <small className="bad" role="alert">{error}</small>}</span>;
}

export function Brief({ patient }: { patient: string }) {
  const [busy, go] = useTransition(), [out, setOut] = useState<{ text?: string; error?: string }>({});
  if (out.text) return <div className="brief"><p>{out.text}</p><small>خلاصه‌ی هوش مصنوعی از همین پرونده. پیش از تصمیم، خود پرونده را ببینید.</small></div>;
  return <span className="draft"><button type="button" className="btn ghost small" disabled={busy} onClick={() => go(async () => { const f = new FormData(); f.set("kind", "brief"); f.set("patient", patient); const s = await draftFor({}, f); setOut({ text: s.text, error: s.error }); })}>{busy ? "در حال خواندن پرونده…" : "خلاصه‌ی پرونده"}</button>{out.error && <small className="bad" role="alert">{out.error}</small>}</span>;
}
