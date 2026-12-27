"use client";

import { useRef } from "react";

const latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g, "").slice(0, 6);
/** Six digits, sent as soon as the last one is there. */
export function CodeBox() {
  const last = useRef("");
  return <input name="code" className="code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" required autoFocus aria-label="کد شش رقمی" onChange={(e) => {
    const v = latin(e.target.value);
    e.target.value = v;
    if (v.length === 6 && v !== last.current) { last.current = v; e.target.form?.requestSubmit(); }
  }} />;
}
