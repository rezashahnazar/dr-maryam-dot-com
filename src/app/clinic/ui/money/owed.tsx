import { offices } from "@/content/practice";
import { faDigits, longDay, near, shortDay, today, when } from "@/lib/days";
import { pool } from "@/lib/db";
import { ageOf, ages, owing, type Owing } from "@/lib/finance";
import { agreements, reminder } from "@/lib/instalments";
import { mailOn } from "@/lib/mail";
import type { Staff } from "@/lib/staff";
import { Empty, money, Panel } from "../parts";
import { PaySheet } from "../pay";
import { Remind } from "./client";

/** Who still has something to pay, the oldest first, and one thing to do about each. */
export async function Owed({ s }: { s: Staff }) {
  const db = pool(), now = today(), [list, plans] = await Promise.all([owing(db, s, now), agreements(db, s, now)]), total = list.reduce((n, o) => n + o.toman, 0), open = list.filter((o) => o.due > 0), parts = plans.flatMap((a) => a.parts.filter((p) => p.left > 0).map((p) => ({ ...p, a }))).sort((x, y) => (x.due < y.due ? -1 : 1)), late = parts.filter((p) => p.late);
  const groups = [...ages].reverse().map(([k, name]) => ({ k, name, list: open.filter((o) => ageOf(o.days) === k) })).filter((g) => g.list.length), mail = mailOn();
  const Row = ({ o }: { o: Owing }) => { const p = o.plan?.parts.find((x) => x.late); return (
    <li><span><a href={`/clinic/patients/${o.id}`}>{o.name}</a><small className={o.days > 90 || p ? "bad" : ""}>{p ? `قسط ${shortDay(p.due)} عقب افتاده` : `${near(o.since, now)}، ${offices[o.office].name}`}{o.asked && `، یادآوری ${near(today(o.asked), now)}`}</small></span><b>{money(o.due)}</b>
      <Remind patient={o.id} name={o.name} mobile={o.mobile} email={Boolean(o.email)} mail={mail} last={o.asked ? when(o.asked) : null} words={reminder({ name: o.name, office: o.office, toman: p?.left ?? o.due, due: p?.due, late: Boolean(p) })}><h3>پرداخت کرد</h3><PaySheet label="ثبت پرداخت" className="btn ghost wide" patient={o.id} name={o.name} office={s.offices.includes(o.office) ? o.office : s.offices[0]!} owed={o.toman} amount={p?.left ?? o.due} agreement={o.plan?.id} /></Remind></li>
  ); };
  return (
    <>
      <dl className="strip" data-guide="fin-owed">
        <div><dt>طلب از بیماران</dt><dd>{money(total)}</dd></div><div><dt>نفر</dt><dd>{faDigits(list.length)}</dd></div>
        <div><dt>قسط عقب‌افتاده</dt><dd className={late.length ? "bad" : ""}>{late.length ? money(late.reduce((n, p) => n + p.left, 0)) : "ندارد"}</dd></div>
      </dl>
      <div className="two">
        <div className="col">
          {groups.length ? groups.map((g) => <Panel key={g.k} title={g.name} side={<span>{money(g.list.reduce((n, o) => n + o.due, 0))}</span>} className="flush"><ul className="lines" data-glide="">{g.list.map((o) => <Row key={o.id} o={o} />)}</ul></Panel>) : <Panel><Empty>همه تسویه‌اند.</Empty></Panel>}
        </div>
        <Panel title="قسط‌ها" guide="fin-parts" className="flush">
          {parts.length ? <ul className="lines" data-glide="">{parts.slice(0, 30).map((p) => <li key={p.a.id + p.due}><span><a href={`/clinic/patients/${p.a.patient_id}`}>{p.a.name}</a><small className={p.late ? "bad" : ""}>{p.late ? `${near(p.due, now)}، عقب افتاده` : `${longDay(p.due)}، ${near(p.due, now)}`}</small></span><b>{money(p.left)}</b><PaySheet label="گرفتم" className={`btn small${p.due <= now ? "" : " ghost"}`} patient={p.a.patient_id} name={p.a.name} office={p.a.office} owed={p.left} amount={p.left} agreement={p.a.id} /></li>)}</ul> : <Empty>قسطی نیست. از «پرداخت» در پرونده، مانده را قسطی کنید.</Empty>}
        </Panel>
      </div>
    </>
  );
}
