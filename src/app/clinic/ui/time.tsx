"use client";

import { useEffect, useState } from "react";

const latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))), fa = (s: string) => s.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]!);
/** «۱۶», «۱۶۳۰», «4:5» or «۱۶:۳۰», as a time of 24 hours. Null when it is not one. */
export function readTime(raw: string): string | null {
  const m = /^\s*(\d{1,2})(?:\s*[:.٫\s]\s*(\d{1,2})|(\d{2}))?\s*$/.exec(latin(raw));
  if (!m) return null;
  const h = Number(m[1]), n = Number(m[2] ?? m[3] ?? 0);
  return h < 24 && n < 60 ? `${String(h).padStart(2, "0")}:${String(n).padStart(2, "0")}` : null;
}
/**
 * An hour of the day. A phone opens its own wheel. With a mouse it is a plain box that takes what people type, always in
 * 24 hours and Persian digits, whatever language the computer speaks.
 */
export function Time({ name, value = "", required, label }: { name: string; value?: string; required?: boolean; label?: string }) {
  const [desk, setDesk] = useState(false), [v, set] = useState(value);
  useEffect(() => { setDesk(matchMedia("(pointer:fine)").matches); }, []);
  useEffect(() => { set(value); }, [value]);
  if (!desk) return <input type="time" name={name} value={v} onChange={(e) => set(e.target.value)} required={required} step={300} aria-label={label} />;
  return <input type="text" name={name} inputMode="numeric" dir="ltr" className="time" value={fa(v)} placeholder="--:--" maxLength={7} required={required} autoComplete="off" aria-label={label} pattern="[0-9۰-۹]{1,2}[:.]?[0-9۰-۹]{0,2}" title="مثل ۱۶:۳۰" onChange={(e) => set(latin(e.target.value))} onFocus={(e) => e.target.select()} onBlur={() => set((x) => readTime(x) ?? x)} />;
}
