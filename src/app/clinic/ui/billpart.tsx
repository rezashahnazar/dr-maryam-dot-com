import { priceGroups } from "@/content/price-list";
import { offices, type OfficeId } from "@/content/practice";
import { methodName, methods, VISIT, type Method } from "@/content/money";
import { accounts } from "@/lib/accounts";
import { finance } from "@/lib/books";
import { addPersianMonths, longDay, near, shortDay, today } from "@/lib/days";
import { one, pool } from "@/lib/db";
import { factsOf } from "@/lib/facts";
import { agreementOf } from "@/lib/instalments";
import { mailOn } from "@/lib/mail";
import { billOf, type Line } from "@/lib/money";
import type { Patient } from "@/lib/patients";
import { currentPrices } from "@/lib/pricebook";
import type { Staff } from "@/lib/staff";
import { lineVoid, partsEnd, payBack, payWay, receiptMail } from "../actions";
import { LineForm, OffForm, PartsForm } from "./billadd";
import { Act, Sheet, Toman } from "./client";
import { Hidden, money, Panel } from "./parts";
import { PayForm, PaySheet } from "./pay";

const Minus = ({ n }: { n: number }) => <bdi dir="ltr">{n < 0 ? "−" : ""}{money(Math.abs(n))}</bdi>;
/** Everything about one person's money, in the order it is needed at the desk: the bill, the payment, and what came before. */
export async function BillPart({ s, p, visit, live, office, owed, credit, lines }: { s: Staff; p: Patient; visit: string | null; live: boolean; office: OfficeId; owed: number; credit: number; lines: Line[] }) {
  const db = pool(), now = today(), [bill, prices, tills, plan, set, facts, before] = await Promise.all([billOf(db, p.id, visit), currentPrices(), accounts(db, [office]), agreementOf(db, p.id, now), finance(db), factsOf(db),
    one<{ toman: number }>(db, "select unit_toman as toman from clinic.charges where label = $1 and office = $2 and unit_toman is not null and void_at is null order by at desc limit 1", [VISIT, office])]);
  const at = office === "karaj" ? 0 : 1, groups = priceGroups.map((g) => ({ name: g.name, items: g.items.flatMap((i) => { const n = prices?.figures[i.id]?.[at]; return n ? [{ id: i.id, name: i.name, toman: n * 1000 }] : []; }) })).filter((g) => g.items.length), x = { patient: p.id, visit, office };
  const next = plan?.parts.find((k) => k.left > 0), boss = s.role !== "assistant", bank = tills.filter((t) => t.kind !== "box"), days = Array.from({ length: 7 }, (_, i) => addPersianMonths(now, i)).map((d) => ({ value: shortDay(d), label: d === now ? "امروز" : longDay(d) }));
  return (
    <Panel guide="rec-pay" title="پرداخت" side={<b className={owed > 0 ? "owes" : "ok"}>{owed > 0 ? `${money(owed)} مانده` : owed < 0 ? `${money(-owed)} پیش‌پرداخت` : "تسویه"}</b>}>
      {bill.lines.length > 0 && (
        <ul className="lines bill">{bill.lines.map((l) => (
          <li key={l.id}><span>{l.label}{l.qty > 1 && ` × ${money(l.qty)}`}{l.why && <small>{l.why}</small>}</span><b><Minus n={l.toman} /></b>
            {!l.treatment && <details className="more"><summary>خط زدن</summary><Act action={lineVoid} className="set" now="void"><Hidden id={l.id} table="charges" /><input name="why" required minLength={3} placeholder="چرا؟" aria-label="دلیل" /><button className="btn danger small" type="submit">خط بخورد</button></Act></details>}</li>
        ))}</ul>
      )}
      <div className="do start">
        <Sheet label="افزودن به صورت‌حساب" title="افزودن به صورت‌حساب" className="btn ghost small"><LineForm {...x} fee={facts.visit ?? before?.toman ?? null} groups={groups} /></Sheet>
        {bill.gross > 0 && <Sheet label="تخفیف" title="تخفیف" className="btn ghost small"><OffForm {...x} gross={bill.gross} off={bill.off} limit={s.role === "doctor" ? null : set.discount[s.role]} /></Sheet>}
      </div>
      {next && (
        <div className="due"><p><b>{next.late ? "قسط عقب‌افتاده" : "قسط بعدی"}</b><small className={next.late ? "bad" : ""}>{near(next.due, now)}، {shortDay(next.due)}</small></p><b>{money(next.left)}</b>
          <PaySheet label="گرفتم" patient={p.id} name={p.name} visit={visit} office={office} owed={owed} amount={next.left} agreement={plan!.id} tills={bank} /></div>
      )}
      <PayForm key={owed} patient={p.id} name={p.name} visit={visit} office={office} owed={plan ? Math.max(0, owed - plan.left) || (next?.left ?? owed) : owed} leaves={live && s.role === "assistant"} tills={bank} look={{ owed: plan ? Math.max(0, owed - plan.left) || (next?.left ?? owed) : owed, credit, lines: [] }} />
      {plan ? (
        <details className="more wide"><summary>قسط‌ها، {money(plan.left)} مانده</summary>
          <ul className="lines">{plan.parts.map((k) => <li key={k.due}><span>{longDay(k.due)}<small className={k.late ? "bad" : ""}>{k.left === 0 ? "پرداخت شد" : k.late ? "عقب افتاده" : near(k.due, now)}</small></span><b className={k.left ? "" : "ok"}>{money(k.left || k.toman)}</b></li>)}</ul>
          <Act action={partsEnd} className="set"><Hidden id={plan.id} /><input name="why" required minLength={3} placeholder="چرا بسته شود؟" aria-label="دلیل" /><button className="btn ghost small" type="submit">بستن قرار</button></Act></details>
      ) : owed > 0 && <Sheet label="قسطی کردن" title="قسطی کردن مانده" className="text soft"><PartsForm {...x} owed={owed} days={days} /></Sheet>}
      {lines.filter((l) => l.type === "payment" || l.visit !== visit || l.void_at).length > 0 && <History />}
    </Panel>
  );

  function History() {
    const list = lines.filter((l) => l.type === "payment" || l.visit !== visit || l.void_at), Row = (l: Line) => (
      <li key={l.id} className={`${l.type}${l.void_at ? " void" : ""}`}>
        <span>{l.type === "payment" ? `${l.toman < 0 ? "برگشت پول، " : ""}${methodName[l.label as Method]}` : `${l.label}${l.qty > 1 ? ` × ${money(l.qty)}` : ""}`}<small>{shortDay(l.day)}{l.by && `، ${l.by}`}{l.office !== office && `، ${offices[l.office].name}`}{l.void_at && l.why && `، ${l.why}`}</small></span>
        <b><Minus n={l.toman} /></b>
        {!l.void_at && (l.receipt || l.back > 0) && l.type === "payment" ? <Sheet icon className="dots" title={`${money(Math.abs(l.toman))} تومان`} label={<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><g fill="currentColor"><circle cx="4" cy="10" r="1.6" /><circle cx="10" cy="10" r="1.6" /><circle cx="16" cy="10" r="1.6" /></g></svg>}><Detail l={l} /></Sheet>
          : !l.void_at && !l.treatment && (boss || l.type === "charge") ? <details className="more"><summary>خط زدن</summary><Act action={lineVoid} className="set" now="void"><Hidden id={l.id} table={l.type === "charge" ? "charges" : "payments"} /><input name="why" required minLength={3} placeholder="چرا؟" aria-label="دلیل" /><button className="btn danger small" type="submit">خط بخورد</button></Act></details> : null}
      </li>
    );
    return (
      <>
        <ul className="lines">{list.slice(0, 4).map(Row)}</ul>
        {list.length > 4 && <details className="more wide"><summary>همه‌ی حساب</summary><ul className="lines">{list.slice(4).map(Row)}</ul></details>}
      </>
    );
  }
  /** What can be done with one payment: its receipt, money back, another way, and crossing it out. */
  function Detail({ l }: { l: Line }) {
    return (
      <>
        <p className="line"><span>{methodName[l.label as Method]}{l.ref && `، پیگیری ${l.ref}`}</span><span>{longDay(l.day)}{l.by && `، ${l.by}`}</span></p>
        {l.receipt && (
          <div className="stack">
            <a className="btn wide" href={`/clinic/money/receipt/${l.receipt}`} target="_blank" rel="noopener">رسید</a>
            <a className="btn ghost wide" href={`/clinic/money/receipt/${l.receipt}?names=1`} target="_blank" rel="noopener">رسید با نام خدمات، اگر خودش خواست</a>
            {mailOn() && p.email && <Act action={receiptMail}><Hidden id={l.receipt} /><button className="btn ghost wide" type="submit">فرستادن به ایمیلش</button></Act>}
          </div>
        )}
        {l.back > 0 && <><h3>برگشت پول</h3><Act action={payBack} className="stack"><Hidden id={l.id} /><div className="cols"><div className="f"><span>مبلغ</span><Toman name="toman" value={l.back} required label="مبلغ" /></div><label className="f"><span>از راه</span><select name="method" defaultValue={l.label}>{(Object.keys(methods) as Method[]).map((m) => <option key={m} value={m}>{methods[m]}</option>)}</select></label></div><label className="f"><span>دلیل</span><input name="why" required minLength={3} maxLength={200} autoComplete="off" /></label><label className="check"><input type="checkbox" name="bill" value="1" defaultChecked /><span>از صورت‌حسابش هم کم شود</span></label><button className="btn ghost wide" type="submit">{boss ? "برگردانده شد" : "درخواست از پزشک"}</button></Act></>}
        {l.back > 0 && <details className="more"><summary>روش را اشتباه زده‌ام</summary><Act action={payWay} className="set"><Hidden id={l.id} /><select name="account" aria-label="حساب درست">{bank.filter((t) => t.kind !== l.label || t.name !== l.account).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select><button className="btn ghost small" type="submit">اصلاح شود</button></Act></details>}
        {boss && <details className="more"><summary>خط زدن این پرداخت</summary><Act action={lineVoid} className="set" now="void"><Hidden id={l.id} table="payments" /><input name="why" required minLength={3} placeholder="چرا؟" aria-label="دلیل" /><button className="btn danger small" type="submit">خط بخورد</button></Act></details>}
      </>
    );
  }
}
