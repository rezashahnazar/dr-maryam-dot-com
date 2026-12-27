"use client";

import { useState, useTransition } from "react";
import { decide } from "./actions";

type A = { id: string; name: string; line: string; on: boolean };
export function Consent({ query, areas, write }: { query: string; areas: A[]; write: boolean }) {
  const [on, setOn] = useState(new Set(areas.filter((a) => a.on).map((a) => a.id))), [may, setMay] = useState(write), [error, setError] = useState(""), [gone, setGone] = useState(false), [busy, go] = useTransition();
  const send = (yes: boolean) => go(async () => {
    const r = await decide(query, [...on], may, yes).catch(() => ({ error: "انجام نشد. دوباره امتحان کنید." }) as { to?: string; error?: string });
    if (!r.to) return setError(r.error ?? "");
    setGone(true); location.assign(r.to);
  });
  if (gone) return <p role="status">می‌توانید به برنامه‌ی خودتان برگردید و این صفحه را ببندید.</p>;
  return (
    <div className="stack consent">
      <ul>{areas.map((a) => <li key={a.id}><label className="switch-line"><span><b>{a.name}</b><small>{a.line}</small></span><input type="checkbox" className="toggle" checked={on.has(a.id)} onChange={(e) => setOn((x) => { const n = new Set(x); if (e.target.checked) n.add(a.id); else n.delete(a.id); return n; })} /></label></li>)}</ul>
      <label className="switch-line write"><span><b>ثبت و تغییر هم بتواند</b><small>پیام به بیمار، لغو، انتشار و قیمت، هر بار از خودتان می‌پرسد</small></span><input type="checkbox" className="toggle" checked={may} onChange={(e) => setMay(e.target.checked)} /></label>
      {error && <p className="err" role="alert">{error}</p>}
      <button type="button" className="btn wide" disabled={busy || !on.size} onClick={() => send(true)}>اجازه می‌دهم</button>
      <button type="button" className="btn ghost wide" disabled={busy} onClick={() => send(false)}>نه</button>
    </div>
  );
}
/** A page opened from another site does not yet carry the sign-in. Opening it once more from here does. */
export function Again({ href }: { href: string }) { return <script dangerouslySetInnerHTML={{ __html: `location.replace(${JSON.stringify(href).replace(/</g, "\\u003c")})` }} />; }
