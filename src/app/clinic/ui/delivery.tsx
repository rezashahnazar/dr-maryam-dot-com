"use client";

import { useState } from "react";
import type { Box } from "@/lib/gs1";
import { delivery } from "../actions";
import { Act, Toman } from "./client";
import { Scan } from "./scan";

type P = { id: string; name: string; unit: string; gtins: string[] };
/** A box arrives. Its code fills the form; a product scanned once is recognised from then on. */
export function Delivery({ office, products, price }: { office: string; products: P[]; /** Only the doctor and the administrator write what was paid. */ price?: boolean }) {
  const [d, set] = useState({ product: "", lot: "", expires: "", code: "", gtin: "" });
  const put = (k: keyof typeof d) => (e: { target: { value: string } }) => set((x) => ({ ...x, [k]: e.target.value }));
  const box = (b: Box) => set((x) => ({ product: (b.gtin && products.find((p) => p.gtins.includes(b.gtin!))?.id) || x.product, lot: b.lot ?? x.lot, expires: b.expires ?? x.expires, code: b.code ?? x.code, gtin: b.gtin ?? x.gtin }));
  const fresh = d.gtin && !products.some((p) => p.gtins.includes(d.gtin));
  return (
    <Act action={delivery} className="stack">
      <Scan onBox={box} />
      <input type="hidden" name="office" value={office} /><input type="hidden" name="gtin" value={d.gtin} />
      <label className="f"><span>کالا</span><select name="product" required value={d.product} onChange={put("product")}><option value="" disabled>انتخاب کنید</option>{products.map((p) => <option key={p.id} value={p.id}>{`${p.name} (${p.unit})`}</option>)}</select>{fresh && <small>این جعبه بار اول است. کالا را انتخاب کنید تا دفعه‌ی بعد خودش شناخته شود.</small>}</label>
      <div className="cols"><label className="f"><span>سری ساخت (LOT)</span><input name="lot" dir="ltr" required maxLength={40} autoComplete="off" value={d.lot} onChange={put("lot")} /></label><label className="f"><span>انقضا (میلادی، روی جعبه)</span><input name="expires" type="month" required dir="ltr" value={d.expires} onChange={put("expires")} /></label></div>
      <div className="cols"><label className="f"><span>تعداد به واحد کالا</span><input name="qty" inputMode="decimal" required /></label><label className="f"><span>کد اصالت</span><input name="code" dir="ltr" maxLength={60} autoComplete="off" value={d.code} onChange={put("code")} /></label></div>
      {price && <><div className="f"><span>مبلغ خرید، همه‌ی این بسته</span><Toman name="paid" label="مبلغ خرید" /></div><label className="check"><input type="checkbox" name="spend" value="1" defaultChecked /><span>در هزینه‌ها هم ثبت شود</span></label></>}
      <button className="btn wide" type="submit">به انبار اضافه شود</button>
    </Act>
  );
}
