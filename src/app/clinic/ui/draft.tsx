"use client";

import { useRef, useState, useTransition } from "react";
import { draftFor } from "../actions";

/** Copies what the box holds now, for a channel where the answer is sent by hand. */
export function CopyBox({ field }: { field: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className="btn ghost small" onClick={(e) => { const box = e.currentTarget.form?.elements.namedItem(field) as HTMLTextAreaElement | null; if (box?.value) navigator.clipboard.writeText(box.value).then(() => setDone(true), () => box.select()); }}>{done ? "کپی شد" : "کپی پاسخ"}</button>;
}

/** Asks for an answer to a message and puts it in the box above, for a person to change. */
export function DraftInto({ field, label, source, first = "" }: { field: string; label: string; source: string; first?: string }) {
  const [busy, go] = useTransition(), [error, setError] = useState(""), [id, setId] = useState(first), el = useRef<HTMLSpanElement>(null);
  const run = () => go(async () => {
    const box = el.current?.closest("form")?.elements.namedItem(field) as HTMLTextAreaElement | null, f = new FormData();
    f.set("text", source);
    const s = await draftFor({}, f);
    setError(s.error ?? "");
    if (s.text && box) { box.value = s.text; box.focus(); setId(s.id ?? ""); }
  });
  return <span ref={el} className="draft"><button type="button" className="btn ghost small" onClick={run} disabled={busy}>{busy ? "در حال نوشتن…" : label}</button><input type="hidden" name="draft" value={id} />{error && <small className="bad" role="alert">{error}</small>}</span>;
}
