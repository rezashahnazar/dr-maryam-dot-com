import { expenseKinds, type ExpenseKind } from "@/content/money";
import { offices } from "@/content/practice";
import { accounts, inHand } from "@/lib/accounts";
import { addDays, addPersianMonths, faDigits, longDay, monthName, near, persianMonth, shortDay, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { budgets, filterUrl } from "@/lib/finance";
import { aiOn } from "@/lib/model";
import { expensesIn, obligations, periods, type Period } from "@/lib/money";
import type { Staff } from "@/lib/staff";
import { lineVoid, obligation, obligationDone, obligationDrop } from "../../actions";
import { Act, Sheet, Toman } from "../client";
import { Empty, Hidden, money, Panel } from "../parts";
import { ExpenseForm } from "./client";
import { MoveSheet } from "./day";
import { Signed } from "./home";

/** What the clinic pays: the bills of the day, what is due and when, and how the budgets stand. */
export async function Spent({ s }: { s: Staff }) {
  const db = pool(), now = today(), boss = s.role !== "assistant", [first] = persianMonth(now), [list, due, plans, hand, tills] = await Promise.all([expensesIn(db, s.offices, addPersianMonths(first, -1), now, boss), boss ? obligations(db, s.offices, true) : [], boss ? budgets(db, s.offices, now) : [], inHand(db, s.offices, now), accounts(db, s.offices)]);
  const names = s.offices.map((o): [string, string] => [o, offices[o].name]), days = Array.from({ length: 45 }, (_, i) => addDays(now, -i)).map((d): [string, string] => [d, d === now ? "امروز" : longDay(d)]), from = tills.filter((t) => t.kind !== "pos").map((t): [string, string] => [t.id, t.name]), box = hand.filter((t) => t.kind === "box"), months = [first, addPersianMonths(first, -1)].map((m) => ({ m, list: list.filter((e) => persianMonth(e.day)[0] === m) })).filter((x) => x.list.length);
  const Kinds = ({ value }: { value: string }) => <select name="kind" defaultValue={value}>{(Object.keys(expenseKinds) as ExpenseKind[]).map((k) => <option key={k} value={k}>{expenseKinds[k]}</option>)}</select>;
  return (
    <>
      <div className="pick" data-guide="fin-spent">
        <p>{box.map((t) => <span key={t.id} className="soft">{t.name} <b><Signed n={t.expected} /></b></span>)}</p>
        <div className="do">{boss && <MoveSheet s={s} />}<Sheet label="هزینه‌ی تازه" title="هزینه‌ی تازه" className="btn small"><ExpenseForm offices={names} both={boss} days={days} tills={boss ? from : []} ai={aiOn()} /></Sheet></div>
      </div>
      <div className={boss ? "two" : undefined}>
        <div className="col">
          {months.length ? months.map(({ m, list: l }) => (
            <Panel key={m} title={monthName(m)} side={<a href={filterUrl({ what: "out", from: m, to: persianMonth(m)[1] })}>{money(l.filter((e) => !e.void_at).reduce((n, e) => n + e.toman, 0))}</a>} className="flush">
              <ul className="lines">{l.map((e) => <li key={e.id} className={e.void_at ? "void" : ""}><span>{e.label}<small>{shortDay(e.day)}، {expenseKinds[e.kind]}{e.payee && `، ${e.payee}`}، {e.office ? offices[e.office].name : "هر دو مطب"}{e.account && `، ${e.account}`}</small></span><b><Signed n={e.toman} /></b>{e.paper && <a className="text soft" href={`/clinic/money/paper/${e.paper}`} target="_blank" rel="noopener">فاکتور</a>}{boss && !e.void_at && <details className="more"><summary>خط زدن</summary><Act action={lineVoid} className="set" now="void"><Hidden id={e.id} table="expenses" /><input name="why" required minLength={3} placeholder="چرا؟" aria-label="دلیل" /><button className="btn danger small" type="submit">خط بخورد</button></Act></details>}</li>)}</ul>
            </Panel>
          )) : <Panel><Empty>هزینه‌ای ثبت نشده است. از فاکتور عکس بگیرید تا خودش پر شود.</Empty></Panel>}
        </div>
        {boss && (
          <div className="col">
            {plans.length > 0 && <Panel title={`بودجه‌ی ${monthName(first)}`} guide="fin-budget"><ul className="plain budgets">{plans.map((b) => <li key={b.kind}><a href={filterUrl({ what: "out", from: first, to: now, kind: b.kind })}><span>{b.name}<small className={b.percent >= 100 ? "bad" : b.percent >= 80 ? "owes" : ""}>{faDigits(b.percent)}٪ از {money(b.toman)}</small></span><b>{money(b.spent)}</b></a><div className="level" aria-hidden="true"><i className={b.percent >= 80 ? "near" : ""} style={{ width: `${Math.min(100, Math.max(0, b.percent))}%` }} /></div></li>)}</ul></Panel>}
            <Panel title="سررسیدها" guide="fin-due" className="flush" side={<Sheet label="+" title="سررسید تازه" className="add" icon><Act action={obligation} className="stack">
              <label className="f"><span>شرح</span><input name="label" required maxLength={120} placeholder="مثل اجاره یا تمدید مجوز" autoComplete="off" /></label>
              <div className="cols"><label className="f"><span>تاریخ</span><input name="due" required placeholder="۱۴۰۵/۱۱/۰۱" inputMode="numeric" /></label><label className="f"><span>تکرار</span><select name="every" defaultValue="month">{(Object.keys(periods) as Period[]).map((k) => <option key={k} value={k}>{periods[k]}</option>)}</select></label></div>
              <div className="cols"><div className="f"><span>مبلغ</span><Toman name="toman" label="مبلغ" /></div><label className="f"><span>نوع</span><Kinds value="rent" /></label></div>
              <div className="cols"><label className="f"><span>به چه کسی</span><input name="payee" maxLength={80} autoComplete="off" /></label><label className="f"><span>مطب</span><select name="office">{names.map(([k, v]) => <option key={k} value={k}>{v}</option>)}<option value="">هر دو مطب</option></select></label></div>
              <button className="btn wide" type="submit">ثبت</button></Act></Sheet>}>
              {due.length ? <ul className="lines">{due.map((o) => (
                <li key={o.id}><span>{o.label}<small className={o.due < now ? "bad" : ""}>{near(o.due, now)}، {shortDay(o.due)}، {periods[o.every]}{o.office && `، ${offices[o.office].name}`}</small></span>{o.toman ? <b>{money(o.toman)}</b> : <b />}
                  <Sheet label="انجام شد" title={o.label} className="btn ghost small">
                    <Act action={obligationDone} className="stack" now="gone"><Hidden id={o.id} /><div className="f"><span>چقدر پرداخت شد؟ (اگر پولی نبود خالی بگذارید)</span><Toman name="toman" value={o.toman} label="مبلغ" /></div><div className="cols"><label className="f"><span>نوع هزینه</span><Kinds value={o.kind ?? (o.label.includes("اجاره") ? "rent" : o.label.includes("دستگاه") ? "device" : "other")} /></label><label className="f"><span>از کجا</span><select name="account"><option value="">از حساب پزشک</option>{from.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div><button className="btn wide" type="submit">ثبت{o.every !== "once" && " و رفتن به سررسید بعد"}</button></Act>
                    <details className="more wide"><summary>دیگر لازم نیست</summary><Act action={obligationDrop} now="gone"><Hidden id={o.id} /><button className="btn danger small" type="submit">حذف شود</button></Act></details>
                  </Sheet></li>
              ))}</ul> : <Empty>اجاره، قسط دستگاه یا مجوزی را که تاریخ دارد اینجا بگذارید.</Empty>}
            </Panel>
          </div>
        )}
      </div>
    </>
  );
}
