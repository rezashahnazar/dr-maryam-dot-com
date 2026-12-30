import { eventNames } from "@/content/money";
import { offices } from "@/content/practice";
import { events } from "@/lib/books";
import { faDigits, monthName, near, persianMonth, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { filterUrl, hands, readFilter, rowsOf, whatName, type What } from "@/lib/finance";
import { expenseKinds, methods } from "@/content/money";
import { itemName } from "@/lib/pricebook";
import { moneyAsks } from "@/lib/money";
import type { Staff } from "@/lib/staff";
import { eventOk, moneyAnswer } from "../../actions";
import { Act } from "../client";
import { Empty, Hidden, money, Panel } from "../parts";
import { Signed } from "./home";
import { shortDay } from "@/lib/days";

const kinds = { discount: "تخفیف", refund: "برگشت پول", expense: "هزینه" } as const;
/** What waits for her yes, what was unusual, and who did what. */
export async function Look({ s }: { s: Staff }) {
  const db = pool(), now = today(), [first] = persianMonth(now), [asks, fresh, seen, people] = await Promise.all([moneyAsks(db, s), events(db, s.offices), events(db, s.offices, true, 20), hands(db, s.offices, first, now)]);
  const Told = ({ e, old }: { e: (typeof fresh)[number]; old?: boolean }) => <li className={old ? "other" : ""}><span><a href={e.link}>{eventNames[e.kind]}</a><small>{near(e.day, now)}{e.office && !e.detail.where && `، ${offices[e.office].name}`}{e.by && `، ${e.by}`}{e.detail.where && `، ${faDigits(e.detail.where)}`}{e.detail.why && `، ${e.detail.why}`}{e.detail.name && `، ${e.detail.name}`}{e.detail.account && `، ${faDigits(e.detail.n ?? 0)} پرداخت، ${e.detail.account}`}{e.detail.month && `، ${e.detail.month}`}</small></span><b>{e.toman ? <Signed n={e.toman} /> : ""}</b>{!old && <Act action={eventOk} now="gone"><Hidden id={e.id} /><button className="text soft" type="submit">دیدم</button></Act>}</li>;
  return (
    <div className="two">
      <div className="col">
        <Panel title="منتظر تأیید" guide="fin-asks" className="flush">
          {asks.length ? <ul className="lines asks" data-glide="">{asks.map((a) => <li key={a.id}><span>{kinds[a.kind]}{a.name && <>، <a href={`/clinic/patients/${a.patient_id}`}>{a.name}</a></>}<small>{a.by}، {offices[a.office].name}: {a.why}</small></span><b>{money(a.toman)}</b>{s.role === "doctor" && <div className="do"><Act action={moneyAnswer} now="gone"><Hidden id={a.id} yes="1" /><button className="btn small" type="submit">تأیید</button></Act><Act action={moneyAnswer} now="gone"><Hidden id={a.id} yes="0" /><button className="btn small ghost" type="submit">نه</button></Act></div>}</li>)}</ul> : <Empty>چیزی منتظر تأیید نیست.</Empty>}
        </Panel>
        <Panel title="نیاز به نگاه" side={fresh.length > 1 ? <Act action={eventOk}><Hidden id="all" /><button className="text soft" type="submit">همه را دیدم</button></Act> : undefined} className="flush">
          {fresh.length ? <ul className="lines" data-glide="">{fresh.map((e) => <Told key={e.id} e={e} />)}</ul> : <Empty>چیز غیرعادی نیست.</Empty>}
          {seen.length > 0 && <details className="more over"><summary>دیده‌شده‌ها</summary><ul className="lines">{seen.map((e) => <Told key={e.id} e={e} old />)}</ul></details>}
        </Panel>
      </div>
      <Panel title={`چه کسی چه کرد، ${monthName(first)}`} guide="fin-hands" className="flush">
        {people.length ? <ul className="lines">{people.map((h) => <li key={h.id}><span>{h.name}<small>{[h.took && <a key="t" href={filterUrl({ what: "in", from: first, to: now, staff: h.id })}>{faDigits(h.took)} پرداخت گرفت</a>, h.off && <a key="o" href={filterUrl({ what: "off", from: first, to: now, staff: h.id })}>{money(h.off)} تخفیف</a>, h.back && `${money(h.back)} برگرداند`, h.voids && `${faDigits(h.voids)} بار خط زد`, h.undone && `${faDigits(h.undone)} بار همان لحظه برگرداند`].filter(Boolean).map((x, i) => <span key={i}>{i > 0 && "، "}{x}</span>)}</small></span><b>{money(h.toman)}</b></li>)}</ul> : <Empty>این ماه هنوز کسی پولی نگرفته است.</Empty>}
      </Panel>
    </div>
  );
}

/** The entries a number is made of. */
export async function Rows({ s, q }: { s: Staff; q: Record<string, string | undefined> }) {
  const f = readFilter(q, s), { rows, n, sum } = await rowsOf(pool(), s, f), about = [f.office && offices[f.office].name, f.way && methods[f.way as keyof typeof methods], f.kind && expenseKinds[f.kind as keyof typeof expenseKinds], f.item && (f.item === "visit" ? "ویزیت" : f.item === "other" ? "دیگر" : itemName(f.item)), f.link !== null && f.link !== undefined && (f.link || "بدون لینک"), f.from === f.to ? shortDay(f.from) : `${shortDay(f.from)} تا ${shortDay(f.to)}`].filter(Boolean).join("، ");
  const tabs: What[] = ["in", "bill", "off", "back", "void", ...(s.role === "assistant" ? [] : (["out"] as const))];
  return (
    <>
      <nav className="tabs many">{tabs.map((w) => <a key={w} href={filterUrl({ what: w, from: f.from, to: f.to, office: f.office })} aria-current={w === f.what ? "page" : undefined}>{whatName[w]}</a>)}{!tabs.includes(f.what) && <a href={filterUrl(f)} aria-current="page">{whatName[f.what]}</a>}</nav>
      <Panel title={about} side={<span className="money"><b><Signed n={sum} /></b><i> تومان، {faDigits(n)} ردیف</i></span>} className="flush">
        {rows.length ? <ul className="lines">{rows.map((r) => <li key={r.id}><span>{r.href ? <a href={r.href}>{r.title}</a> : r.title}<small>{shortDay(r.day)}{r.sub && `، ${r.sub}`}</small></span><b><Signed n={r.toman} /></b></li>)}</ul> : <Empty>در این بازه چیزی نیست.</Empty>}
        {n > rows.length && <p className="hint pad">{faDigits(rows.length)} ردیف تازه‌تر نشان داده شده است. برای همه، از «گزارش» خروجی بگیرید.</p>}
      </Panel>
    </>
  );
}
