"use client";

import { useState } from "react";
import { Act, type Action } from "@/app/clinic/ui/client";

export const ByMobile = ({ action }: { action: Action }) => (
  <Act action={action} className="stack"><label className="f"><span>موبایل</span><input name="mobile" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" required placeholder="۰۹۱۲۳۴۵۶۷۸۹" /></label><button className="btn wide" type="submit">فرستادن کد به ایمیلم</button></Act>
);
export const ByCard = ({ action, card }: { action: Action; card?: string }) => (
  <Act action={action} className="stack">
    {card ? <input type="hidden" name="card" value={card} /> : <label className="f"><span>شماره‌ی روی کارت</span><input name="card" inputMode="numeric" dir="ltr" required autoComplete="off" /></label>}
    <label className="f"><span>چهار رقم آخر موبایل</span><input name="end" inputMode="numeric" dir="ltr" required minLength={4} maxLength={4} autoComplete="off" autoFocus={Boolean(card)} /></label>
    <button className="btn wide" type="submit">ورود</button>
  </Act>
);
const months = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"], fa = (n: number) => n.toLocaleString("fa-IR");
/** A birthday without its year: a day and a month, sent as "month/day". */
export function Born({ value }: { value?: [number, number] | null }) {
  const [d, setD] = useState(value?.[1] ?? 0), [m, setM] = useState(value?.[0] ?? 0), last = m > 6 ? 30 : 31;
  return (
    <div className="f"><span>تولد</span><div className="born">
      <input type="hidden" name="born" value={d && m ? `${m}/${Math.min(d, last)}` : ""} />
      <select value={d} onChange={(e) => setD(+e.target.value)} aria-label="روز تولد"><option value={0}>روز</option>{Array.from({ length: last }, (_, i) => <option key={i} value={i + 1}>{fa(i + 1)}</option>)}</select>
      <select value={m} onChange={(e) => setM(+e.target.value)} aria-label="ماه تولد"><option value={0}>ماه</option>{months.map((x, i) => <option key={x} value={i + 1}>{x}</option>)}</select>
    </div></div>
  );
}
