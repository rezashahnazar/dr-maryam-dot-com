"use client";

import { cardHand, giftSell, giftUse } from "../actions";
import { Act, Toman } from "./client";
import { Choose } from "./club";

const Keep = (x: Record<string, string>) => <>{Object.entries(x).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}</>;
export const GiveCard = ({ code }: { code: string }) => <Choose>{(p) => <Act action={cardHand}><Keep card={code} patient={p.id} open="1" /><button className="btn wide" type="submit">کارت را بگیرد</button></Act>}</Choose>;
export const GiveGift = ({ code }: { code: string }) => <Choose>{(p) => <Act action={giftUse}><Keep card={code} patient={p.id} /><button className="btn wide" type="submit">به اعتبارش اضافه شود</button></Act>}</Choose>;
export const SellGift = ({ code, offices }: { code: string; offices: { id: string; name: string }[] }) => (
  <Choose>{(p) => (
    <Act action={giftSell} className="stack">
      <Keep card={code} patient={p.id} />
      <div className="f"><span>مبلغ هدیه</span><Toman name="toman" required label="مبلغ هدیه" /></div>
      <div className="seg">{[["pos", "کارت‌خوان"], ["card", "کارت به کارت"], ["cash", "نقد"]].map(([k, name], i) => <label key={k}><input type="radio" name="method" value={k} defaultChecked={!i} /><span>{name}</span></label>)}</div>
      {offices.length > 1 ? <div className="seg">{offices.map((o, i) => <label key={o.id}><input type="radio" name="office" value={o.id} defaultChecked={!i} /><span>{o.name}</span></label>)}</div> : <Keep office={offices[0]!.id} />}
      <button className="btn wide" type="submit">فروخته شد</button>
    </Act>
  )}</Choose>
);
