import { notFound } from "next/navigation";
import { offices } from "@/content/practice";
import { faDigits, near, shortDay, today, when } from "@/lib/days";
import { pool } from "@/lib/db";
import { batchOf, movesOf, recipients } from "@/lib/stock";
import { sees } from "@/lib/access";
import { batchPaid, stockFix } from "../../../actions";
import { need } from "../../../session";
import { Act, Sheet, Toman } from "../../../ui/client";
import { Empty, Hidden, Panel, Phone, Top } from "../../../ui/parts";

const kinds = { in: "رسید", use: "مصرف", waste: "دور ریخته شد", count: "اصلاح شمارش" } as const;

export default async function BatchPage({ params }: { params: Promise<{ batch: string }> }) {
  const s = await need(), db = pool(), b = await batchOf(db, (await params).batch);
  if (!b || !s.offices.includes(b.office)) notFound();
  const doctor = sees.record(s), [moves, people] = await Promise.all([movesOf(db, b.id), doctor ? recipients(db, b.product_id, b.lot) : []]);
  return (
    <>
      <Top title={<>{b.product}، سری <bdi dir="ltr">{b.lot}</bdi></>} sub={`مطب ${offices[b.office].name}، ${faDigits(b.left)} ${b.unit} مانده، انقضا ${near(b.expires)}`}>
        <a className="btn ghost" href={`/clinic/stock?office=${b.office}`}>انبار</a>
        <Sheet label="اصلاح موجودی" title="اصلاح موجودی">
          <Act action={stockFix} className="stack"><Hidden batch={b.id} kind="count" /><label className="f"><span>در قفسه چند {b.unit} هست؟</span><input name="qty" inputMode="decimal" required /></label><label className="f"><span>توضیح</span><input name="note" maxLength={200} /></label><button className="btn wide" type="submit">ثبت شمارش</button></Act>
          <h3>دور ریختن</h3>
          <Act action={stockFix} className="stack"><Hidden batch={b.id} kind="waste" /><label className="f"><span>چند {b.unit}</span><input name="qty" inputMode="decimal" required /></label><label className="f"><span>دلیل</span><input name="note" required maxLength={200} /></label><button className="btn ghost wide" type="submit">ثبت</button></Act>
        </Sheet>
      </Top>
      {s.role !== "assistant" && <Act action={batchPaid} className="set paid-for" stay><Hidden batch={b.id} /><label className="f row"><span>این سری را چند خریدید؟<small>برای دانستن هزینه‌ی مواد هر درمان</small></span><Toman name="paid" value={b.paid} label="قیمت خرید همه‌ی این سری" /></label><button className="btn ghost" type="submit">ذخیره</button></Act>}
      {b.code && <p className="hint">کد اصالت: <bdi dir="ltr">{b.code}</bdi></p>}
      <div className="two">
        {doctor && (
          <Panel title="چه کسانی از این سری گرفته‌اند" side={<span>{faDigits(people.length)}</span>} className="flush">
            {people.length ? <ul className="people">{people.map((p, i) => <li key={i}><a href={`/clinic/patients/${p.patient_id}`}><b>{p.name}</b><small>{offices[p.office].name}</small></a><Phone mobile={p.mobile} /><span>{shortDay(p.day)}</span><span>{p.amount ? `${faDigits(p.amount)} ${p.unit}` : ""}</span></li>)}</ul> : <Empty>این سری هنوز برای کسی مصرف نشده است.</Empty>}
          </Panel>
        )}
        <Panel title="گردش" className="flush">
          <ul className="lines">{moves.map((m) => <li key={m.id} className={m.void_at ? "void" : ""}><span>{kinds[m.kind]}{m.note && `، ${m.note}`}<small>{when(m.at)}، {shortDay(today(m.at))}{m.by && `، ${m.by}`}</small></span><b dir="ltr">{m.qty > 0 ? "+" : "−"}{faDigits(Math.abs(m.qty))}</b></li>)}</ul>
        </Panel>
      </div>
    </>
  );
}
