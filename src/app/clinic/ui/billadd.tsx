"use client";

import { useState } from "react";
import { billAdd, billOff, partsMake } from "../actions";
import { Act, Toman } from "./client";

const fa = (n: number) => n.toLocaleString("fa-IR", { useGrouping: true }), num = (s: string) => Number(s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/\D/g, "")) || 0;
type Item = { id: string; name: string; toman: number | null };
const Same = ({ patient, visit, office }: { patient: string; visit: string | null; office: string }) => <><input type="hidden" name="patient" value={patient} /><input type="hidden" name="visit" value={visit ?? ""} /><input type="hidden" name="office" value={office} /></>;
type For = { patient: string; visit: string | null; office: string };

/** A line for the bill. The visit fee is there to be pressed; anything else comes from the price list with its price, or is written. */
export function LineForm({ fee, groups, ...x }: For & { fee: number | null; groups: { name: string; items: Item[] }[] }) {
  const [item, setItem] = useState(""), [n, setN] = useState(1), hit = groups.flatMap((g) => g.items).find((i) => i.id === item), own = item === "own", price = item === "fee" ? fee : hit?.toman ?? null;
  return (
    <Act action={billAdd} className="stack">
      <Same {...x} />
      <label className="f"><span>چه چیزی</span>
        <select name="item" value={item} onChange={(e) => setItem(e.target.value)} required>
          <option value="" disabled>انتخاب کنید</option><option value="fee">ویزیت{fee ? `، ${fa(fee)}` : ""}</option>
          {groups.map((g) => <optgroup key={g.name} label={g.name}>{g.items.map((i) => <option key={i.id} value={i.id}>{i.name}{i.toman ? `، ${fa(i.toman)}` : ""}</option>)}</optgroup>)}
          <option value="own">چیز دیگر</option>
        </select></label>
      {own ? <label className="f"><span>شرح</span><input name="label" required maxLength={120} autoComplete="off" /></label> : <input type="hidden" name="label" value={item === "fee" ? "ویزیت" : hit?.name ?? ""} />}
      {item && <div className="cols"><div className="f"><span>قیمت هر کدام</span><Toman key={item} name="toman" value={price} required label="قیمت" /></div><label className="f"><span>تعداد</span><input name="qty" inputMode="numeric" value={fa(n)} onChange={(e) => setN(Math.min(999, num(e.target.value)) || 1)} /></label></div>}
      {price !== null && n > 1 && <p className="hint">جمع {fa(price * n)} تومان</p>}
      <button className="btn wide" type="submit">اضافه شود</button>
    </Act>
  );
}

const WHY = ["بیمار قدیمی", "همکار یا آشنا", "چند خدمت با هم", "جبران"];
/** Something off the bill, in percent or in tomans, always with a reason. What is above this person's share is said before it is pressed. */
export function OffForm({ gross, off, limit, ...x }: For & { gross: number; off: number; limit: number | null }) {
  const [how, setHow] = useState<"percent" | "toman">("percent"), [pct, setPct] = useState(5), [toman, setToman] = useState(0), [why, setWhy] = useState(""), n = how === "percent" ? Math.floor((gross * pct) / 100 / 1000) * 1000 : toman, over = limit !== null && (off + n) * 100 > gross * limit;
  return (
    <Act action={billOff} className="stack">
      <Same {...x} /><input type="hidden" name="how" value={how} /><input type="hidden" name="percent" value={pct} />
      <div className="seg">{([["percent", "درصد"], ["toman", "مبلغ"]] as const).map(([k, t]) => <label key={k}><input type="radio" name="kind" checked={how === k} onChange={() => setHow(k)} /><span>{t}</span></label>)}</div>
      {how === "percent" ? <div className="chips">{[5, 10, 15, 20, 30, 50].map((k) => <button key={k} type="button" aria-pressed={pct === k} onClick={() => setPct(k)}>{fa(k)}٪</button>)}</div> : <div className="f" onInput={(e) => setToman(num((e.target as HTMLInputElement).value))}><span>مبلغ تخفیف</span><Toman name="toman" required label="مبلغ تخفیف" /></div>}
      <div className="f"><span>دلیل</span><input name="why" required minLength={3} maxLength={200} value={why} onChange={(e) => setWhy(e.target.value)} autoComplete="off" /><div className="chips">{WHY.map((w) => <button key={w} type="button" aria-pressed={why === w} onClick={() => setWhy(w)}>{w}</button>)}</div></div>
      <p className="hint">{fa(n)} تومان کم می‌شود و {fa(Math.max(0, gross - off - n))} می‌ماند.{over && " از حد شما بیشتر است و منتظر تأیید پزشک می‌ماند."}</p>
      <button className="btn wide" type="submit">{over ? "درخواست تخفیف" : "ثبت تخفیف"}</button>
    </Act>
  );
}

/** A debt in equal parts, a month apart. Whoever wants other amounts or days opens the list and writes them. */
export function PartsForm({ owed, days, ...x }: For & { owed: number; /** The same day of the coming months, ready to choose. */ days: { value: string; label: string }[] }) {
  const [n, setN] = useState(3), [own, setOwn] = useState(false), each = Math.floor(owed / n / 1000) * 1000;
  return (
    <Act action={partsMake} className="stack">
      <Same {...x} />
      <div className="f"><span>{fa(owed)} تومان در چند قسط</span><div className="chips">{[2, 3, 4, 6].map((k) => <button key={k} type="button" aria-pressed={n === k} onClick={() => setN(k)}>{fa(k)}</button>)}</div></div>
      {!own ? (
        <><input type="hidden" name="n" value={n} /><input type="hidden" name="toman" value={owed} />
          <label className="f"><span>اولین قسط</span><select name="first" defaultValue={days[1]?.value}>{days.slice(0, 4).map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select></label>
          <p className="hint">هر قسط {fa(each)} تومان{owed - each * n ? `، اولی ${fa(owed - each * (n - 1))}` : ""}، هر ماه یکی</p></>
      ) : Array.from({ length: n }, (_, i) => <div key={`${n}-${i}`} className="cols"><div className="f"><span>قسط {fa(i + 1)}</span><Toman name="part" value={i ? each : owed - each * (n - 1)} label={`مبلغ قسط ${fa(i + 1)}`} /></div><label className="f"><span>تاریخ</span><input name="due" inputMode="numeric" defaultValue={days[i + 1]?.value} required /></label></div>)}
      <button type="button" className="text" onClick={() => setOwn(!own)}>{own ? "قسط‌های برابر" : "مبلغ و تاریخ هر قسط را خودم می‌نویسم"}</button>
      <button className="btn wide" type="submit">ثبت قسط‌ها</button>
    </Act>
  );
}
