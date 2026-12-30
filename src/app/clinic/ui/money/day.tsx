import { methods, type Method } from "@/content/money";
import { offices, type OfficeId } from "@/content/practice";
import { accounts, dayTills } from "@/lib/accounts";
import { explain, reasonText } from "@/lib/bank";
import { addDays, dayName, longDay, shortDay, today, clockNow, faDigits } from "@/lib/days";
import { many, pool } from "@/lib/db";
import { closeOf, methodName, openDays, takings } from "@/lib/money";
import type { Staff } from "@/lib/staff";
import { lineVoid, moneyMove, payWay } from "../../actions";
import { Act, Sheet, Toman } from "../client";
import { Empty, Hidden, Money, money, Panel, Stepper } from "../parts";
import { CloseForm } from "./client";
import { Signed } from "./home";

const M = Object.keys(methods) as Method[];
/** Cash that leaves the drawer: to the bank, to the small-cash box, or home with the doctor. */
export async function MoveSheet({ s, office, className = "btn small ghost" }: { s: Staff; office?: OfficeId; className?: string }) {
  const all = await accounts(pool(), s.offices), boss = s.role !== "assistant", from = all.filter((a) => boss || a.kind === "cash" || a.kind === "box"), first = from.find((a) => a.kind === "cash" && (!office || a.office === office));
  return (
    <Sheet label="جابه‌جایی پول" title="جابه‌جایی پول" className={className}>
      <Act action={moneyMove} className="stack">
        <label className="f"><span>از</span><select name="from" defaultValue={first?.id}>{from.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}{boss && <option value="doctor">پول خود پزشک</option>}</select></label>
        <label className="f"><span>به</span><select name="to" defaultValue={all.find((a) => a.kind === "card")?.id}>{all.filter((a) => a.kind !== "pos").map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}<option value="doctor">پزشک برداشت</option></select></label>
        <div className="cols"><div className="f"><span>مبلغ</span><Toman name="toman" required label="مبلغ" /></div><label className="f"><span>شماره‌ی پیگیری</span><input name="ref" dir="ltr" inputMode="numeric" maxLength={40} autoComplete="off" /></label></div>
        <button className="btn wide" type="submit">ثبت</button>
      </Act>
    </Sheet>
  );
}
export async function Day({ s, office, day }: { s: Staff; office: OfficeId; day: string }) {
  const db = pool(), now = today(), at = (o: string, d?: string) => `/clinic/money?view=day&office=${o}${d ? `&day=${d}` : ""}`;
  const [sum, close, left, tills, paid] = await Promise.all([takings(db, office, day), closeOf(db, office, day), openDays(db, s.offices), dayTills(db, office, day),
    many<{ id: string; patient_id: string; name: string; method: Method; toman: number; by: string | null; void_at: Date | null; at: Date; receipt_id: string | null; why: string | null }>(db, "select m.id, m.patient_id, p.name, m.method, m.toman, s.name as by, m.void_at, m.at, m.receipt_id, m.void_why as why from clinic.payments m join clinic.patients p on p.id = m.patient_id left join clinic.staff s on s.id = m.staff_id where m.office = $1 and m.day = $2 and m.method <> 'credit' order by m.at desc", [office, day])]);
  const total = M.reduce((n, m) => n + sum[m], 0), parts = close ? Object.entries(close.parts) : [], why = close && s.role !== "admin" ? await explain(db, office, day) : [], live = (id: string) => tills.find((t) => t.id === id)?.expected;
  return (
    <>
      <div className="pick">
        {s.offices.length > 1 && <nav className="tabs">{s.offices.map((o) => <a key={o} href={at(o, day)} aria-current={o === office ? "page" : undefined}>{offices[o].name}</a>)}</nav>}
        <Stepper label={longDay(day)} back={at(office, addDays(day, -1))} next={day < now ? at(office, addDays(day, 1)) : null} home={day === now ? null : at(office)} />
      </div>
      {left.length > 0 && <p className="notice">بسته نشده: {left.slice(0, 6).map((d) => <a key={d.office + d.day} href={at(d.office, d.day)}>{shortDay(d.day)} {offices[d.office].name}</a>)}</p>}
      <div className="two">
        <Panel guide="money-day" title="دریافتی‌ها" side={<Money n={total} />} className="flush">
          {paid.length > 0 && <p className="by-way">{M.filter((m) => sum[m]).map((m) => <span key={m}>{methods[m]} <b><Signed n={sum[m]} /></b></span>)}</p>}
          {paid.length ? <ul className="lines" data-glide="">{paid.map((m) => <li key={m.id} className={m.void_at ? "void" : ""}><span><a href={`/clinic/patients/${m.patient_id}`}>{m.name}</a><small>{faDigits(clockNow(m.at))}، {m.toman < 0 && "برگشت، "}{methodName[m.method]}{m.by && `، ${m.by}`}{m.void_at && m.why && `، ${m.why}`}</small></span><b><Signed n={m.toman} /></b></li>)}</ul> : <Empty>دریافتی ثبت نشده است.</Empty>}
        </Panel>
        <Panel guide="money-close" title="بستن حساب روز" side={<MoveSheet s={s} office={office} />}>
          {close ? (
            <>
              <ul className="tills">{parts.map(([id, p]) => { const was = p.counted - p.expected, is = p.counted - (live(id) ?? p.expected); return <li key={id}><span>{p.name}{was !== 0 && <small>{p.why ?? close.note}</small>}</span><span className="soft">{money(p.counted)}</span><b className={is ? "bad" : "ok"}>{is ? <bdi dir="ltr">{is > 0 ? "+" : "−"}{money(Math.abs(is))}</bdi> : was ? "روشن شد" : "درست"}</b></li>; })}</ul>
              {!parts.length && <table className="count"><thead><tr><th /><th>در سیستم</th><th>شمرده‌شده</th><th>اختلاف</th></tr></thead><tbody>{M.map((m) => { const d = close.counted[m] - close.expected[m]; return <tr key={m}><th>{methods[m]}</th><td>{money(close.expected[m])}</td><td>{money(close.counted[m])}</td><td className={d ? "bad" : "ok"}>{d ? <bdi dir="ltr">{d > 0 ? "+" : "−"}{money(Math.abs(d))}</bdi> : "درست"}</td></tr>; })}</tbody></table>}
              {why.length > 0 && <ul className="reasons">{why.map((r, i) => <li key={i}><p>{reasonText(r)}</p>{r.kind === "way" ? <Act action={payWay} now="gone"><Hidden id={r.payment} account={r.account} /><button className="btn small" type="submit">همین است، اصلاح شود</button></Act> : r.kind === "twice" && s.role !== "assistant" ? <Act action={lineVoid} now="gone"><Hidden id={r.payment} table="payments" why="دو بار ثبت شده بود" /><button className="btn small" type="submit">یکی خط بخورد</button></Act> : r.kind === "unwritten" ? <a className="btn small ghost" href={`/clinic/patients/${r.patient}`}>باز کردن حسابش</a> : null}</li>)}</ul>}
              <p className="hint">بسته شد{close.by && `، ${close.by}`}{close.note && `. ${close.note}`}</p>
              {M.some((m) => sum[m] !== close.expected[m]) && <p className="bad">بعد از بستن، دریافتی این روز تغییر کرده است.</p>}
              {s.role !== "assistant" && <details className="more"><summary>شمارش دوباره</summary><CloseForm key={close.at.getTime()} office={office} day={day} label={dayName(day)} tills={tills.map((t) => ({ id: t.id, name: t.name, expected: t.expected, note: noteOf(t), free: t.kind === "box" }))} /></details>}
            </>
          ) : <CloseForm key={`${office}${day}${total}`} office={office} day={day} label={dayName(day)} tills={tills.map((t) => ({ id: t.id, name: t.name, expected: t.expected, note: noteOf(t), free: t.kind === "box" }))} />}
        </Panel>
      </div>
    </>
  );
}
/** How a drawer came to what it should hold, when it was not only today's cash. */
const noteOf = (t: { kind: string; opening: number; spent: number; moved: number }) => (t.kind === "pos" || t.kind === "card" ? null : [t.opening ? `${money(t.opening)} از قبل` : "", t.spent ? `${money(t.spent)} خرج` : "", t.moved ? `${money(Math.abs(t.moved))} ${t.moved < 0 ? "برداشت" : "واریز"}` : ""].filter(Boolean).join("، ") || null);
