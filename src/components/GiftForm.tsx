"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { reach } from "@/client/reach";
import { giftSizes } from "@/content/community";
import { saidBy } from "./AskDoctor";

const fa = new Intl.NumberFormat("fa-IR"), latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g, "");
/** What the other one will see stands beside the form and follows it, so nobody has to imagine it. */
export function GiftForm({ faces, days }: { faces: { id: string; name: string; face: ReactNode }[]; days: [string, string][] }) {
  const id = useId(), router = useRouter(), form = useRef<HTMLFormElement>(null), [size, setSize] = useState(String(giftSizes[1])), [other, setOther] = useState(""), [design, setDesign] = useState(faces[0]!.id), [to, setTo] = useState(""), [from, setFrom] = useState(""), [say, setSay] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function send(e: FormEvent) {
    e.preventDefault();
    const f = new FormData(form.current!), body = { ...Object.fromEntries(f), toman: size === "other" ? latin(other) : size, design };
    setBusy(true); setError("");
    try {
      const { own } = await reach<{ own: string }>("/api/gift", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, { wait: 25_000, again: true });
      if (own) router.push(`/gift/${own}`); else setBusy(false);
    } catch (x) { setError(saidBy(x, "ثبت نشد. دوباره بزنید.")); setBusy(false); }
  }
  const chosen = faces.find((x) => x.id === design)!;
  return (
    <div className="giving">
      <form ref={form} onSubmit={(e) => void send(e)} noValidate>
        <fieldset><legend>مبلغ، به تومان</legend>
          <div className="sizes">{giftSizes.map((n) => <label key={n}><input type="radio" name="size" value={n} checked={size === String(n)} onChange={() => setSize(String(n))} /><span>{fa.format(n)}</span></label>)}</div>
          <div className="other-size"><input className="text" inputMode="numeric" placeholder="مبلغ دیگر" aria-label="مبلغ دیگر، به تومان" value={other} onFocus={() => setSize("other")} onChange={(e) => { const n = latin(e.target.value).slice(0, 10); setOther(n ? fa.format(Number(n)) : ""); setSize(n ? "other" : String(giftSizes[1])); }} /><i>تومان</i></div>
        </fieldset>
        <fieldset><legend>طرح</legend><div className="sizes">{faces.map((x) => <label key={x.id}><input type="radio" name="face" value={x.id} checked={x.id === design} onChange={() => setDesign(x.id)} /><span>{x.name}</span></label>)}</div></fieldset>
        <div>
          <div className="pair-of">
            <div><label className="field" htmlFor={`${id}-to`}>برای</label><input className="text" id={`${id}-to`} name="for_name" maxLength={60} value={to} onChange={(e) => setTo(e.target.value)} placeholder="مثلاً نازنین" autoComplete="off" /></div>
            <div><label className="field" htmlFor={`${id}-by`}>از طرف</label><input className="text" id={`${id}-by`} name="from_name" maxLength={60} value={from} onChange={(e) => setFrom(e.target.value)} autoComplete="off" /></div>
          </div>
          <label className="field" htmlFor={`${id}-say`}>یک جمله برایش (اختیاری)</label><textarea className="text" id={`${id}-say`} name="words" rows={3} maxLength={300} value={say} onChange={(e) => setSay(e.target.value)} />
          <label className="field" htmlFor={`${id}-day`}>چه روزی باز شود</label><select className="text" id={`${id}-day`} name="send_on" defaultValue={days[0]![0]}>{days.map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select>
          <label className="field" htmlFor={`${id}-mail`}>ایمیل او (اختیاری؛ لینک را خودتان هم می‌توانید بفرستید)</label><input className="text ltr" id={`${id}-mail`} name="to_email" type="email" inputMode="email" dir="ltr" maxLength={120} autoComplete="off" />
        </div>
        <div>
          <div className="pair-of">
            <div><label className="field" htmlFor={`${id}-me`}>نام و نام خانوادگی شما</label><input className="text" id={`${id}-me`} name="buyer_name" maxLength={80} autoComplete="name" /></div>
            <div><label className="field" htmlFor={`${id}-tel`}>موبایل شما</label><input className="text ltr" id={`${id}-tel`} name="buyer_mobile" type="tel" inputMode="tel" dir="ltr" maxLength={20} autoComplete="tel" /></div>
          </div>
          <p className="note">پرداخت در مطب است. تا پرداخت نشود، چیزی فرستاده نمی‌شود.</p>
          <div className="hp" aria-hidden="true"><label htmlFor={`${id}-w`}>website</label><input id={`${id}-w`} name="website" tabIndex={-1} autoComplete="off" /></div>
          <p className="err" role="alert">{error}</p>
          <button className="btn wide" type="submit" disabled={busy}>{busy ? "در حال ثبت" : "ثبت هدیه"}</button>
        </div>
      </form>
      <aside aria-label="آنچه او می‌بیند"><div className="gift-face">{chosen.face}<p className="to">{to.trim() ? `برای ${to.trim()}` : "برای کسی که دوستش دارید"}</p>{say.trim() && <p className="say">{say.trim()}</p>}{from.trim() && <p className="by">از {from.trim()}</p>}</div></aside>
    </div>
  );
}
