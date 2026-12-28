import { Fragment } from "react";
import { expenseKinds, type ExpenseKind } from "@/content/money";
import { offices, type OfficeId } from "@/content/practice";
import { finance, shutMonths } from "@/lib/books";
import { addPersianMonths, faDigits, monthName, near, persianMonth, shortDay, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { byMethod, bySource, earnings, filterUrl, months, perHour, type MonthLine } from "@/lib/finance";
import { mailOn } from "@/lib/mail";
import { clinicalOn } from "@/lib/mode";
import { looseIn, outs, sharesOf } from "@/lib/monthpack";
import { twoReports, type Rate } from "@/lib/report";
import type { Staff } from "@/lib/staff";
import { monthSend, monthShut, monthUnsend } from "../../actions";
import { Act, Sheet } from "../client";
import { Empty, Hidden, money, Panel, Stepper } from "../parts";
import { short, Signed } from "./home";

const parts = { months: "ماه‌ها", work: "هر درمان", from: "از کجا و چطور", practice: "کار مطب" } as const;
type Part = keyof typeof parts;
/** Lists for a spreadsheet: what, for how long, as what. The names of patients leave only when the doctor asks for them. */
function Take({ s, at }: { s: Staff; at: string }) {
  const [first, last] = persianMonth(at), year = addPersianMonths(first, -11);
  return (
    <Sheet label="خروجی" title="خروجی برای اکسل" className="btn small ghost">
      {([["این ماه", first, last], ["دوازده ماه", year, last]] as const).map(([name, a, b]) => <Fragment key={name}><h3>{name === "این ماه" ? monthName(first) : name}</h3><ul className="plain outs">{(["payments", "bills", "expenses", "journal"] as const).map((w) => <li key={w}><span>{outs[w]}</span><span className="do"><a className="btn small ghost" href={`/clinic/money/export?what=${w}&from=${a}&to=${b}`} download>اکسل</a><a className="btn small ghost" href={`/clinic/money/export?what=${w}&from=${a}&to=${b}&as=csv`} download>CSV</a></span></li>)}</ul></Fragment>)}
      {s.role === "doctor" && <details className="more"><summary>با نام بیمار و خدمت</summary><p className="hint">این فایل اطلاعات بیماران را دارد. آن را برای کسی نفرستید.</p><div className="do start"><a className="btn small ghost" href={`/clinic/money/export?what=payments&from=${first}&to=${last}&names=1`} download>دریافت‌های این ماه</a><a className="btn small ghost" href={`/clinic/money/export?what=bills&from=${first}&to=${last}&names=1`} download>صورت‌حساب‌های این ماه</a></div></details>}
    </Sheet>
  );
}
/** Twelve months side by side: what came in, by office, and a mark where the spending stood. */
function Twelve({ list, of }: { list: MonthLine[]; of: readonly OfficeId[] }) {
  const top = Math.max(1, ...list.map((m) => Math.max(m.income, m.spent)));
  return <ol className="bars twelve">{list.map((m) => <li key={m.first}><a href={`/clinic/money?view=report&at=${m.first}`} title={`${m.name}: دریافتی ${money(m.income)}، هزینه ${money(m.spent)}`} aria-label={`${m.name}، دریافتی ${money(m.income)}، هزینه ${money(m.spent)} تومان`}><span className="stackbar" style={{ height: "100%" }}>{m.spent > 0 && <em style={{ bottom: `${(m.spent / top) * 100}%` }} />}{of.map((o) => { const n = Math.max(0, m.by[o] ?? 0); return n ? <i key={o} className={o} style={{ height: `${(n / top) * 100}%` }} /> : null; })}</span><span>{m.name.split(" ")[0]!.slice(0, 3)}</span></a></li>)}</ol>;
}
export async function Report({ s, part, at }: { s: Staff; part?: string; at?: string }) {
  const db = pool(), now = today(), p: Part = part && Object.hasOwn(parts, part) ? (part as Part) : "months", day = at && /^\d{4}-\d{2}-\d{2}$/.test(at) && at <= now ? at : now, [first, last] = persianMonth(day), to = last < now ? last : now, url = (d: string, k: Part = p) => `/clinic/money?view=report&part=${k}&at=${d}`;
  return (
    <>
      <div className="pick" data-guide="fin-report">
        <nav className="tabs">{(Object.keys(parts) as Part[]).map((k) => <a key={k} href={url(first, k)} aria-current={k === p ? "page" : undefined}>{parts[k]}</a>)}</nav>
        {p !== "practice" && <div className="do"><Stepper label={monthName(day)} back={url(addPersianMonths(first, -1))} next={persianMonth(now)[0] > first ? url(addPersianMonths(first, 1)) : null} /><Take s={s} at={day} /></div>}
      </div>
      {p === "months" && <Months />}{p === "work" && <Work />}{p === "from" && <From />}{p === "practice" && <Practice />}
    </>
  );

  async function Months() {
    const list = await months(db, s.offices, 12, day), m = list.at(-1)!, shut = await shutMonths(db), closed = shut.find((x) => x.first === first), over = last < now, [loose, shares, set] = await Promise.all([over && !closed ? looseIn(db, first) : [], closed ? sharesOf(db, first) : [], finance(db)]);
    const Row = ({ name, n, href, strong }: { name: string; n: number; href?: string; strong?: boolean }) => <li className={strong ? "strong" : ""}><span>{href ? <a href={href}>{name}</a> : name}</span><b className={n < 0 ? "bad" : ""}><Signed n={n} /></b></li>;
    return (
      <div className="two">
        <div className="col">
          <Panel title="دوازده ماه" side={<span className="key">{s.offices.map((o) => <span key={o}><i className={o} />{offices[o].name}</span>)}<span><em />هزینه</span></span>}><Twelve list={list} of={s.offices} /></Panel>
          <Panel className="flush wide-table"><table className="count months"><thead><tr><th>ماه</th><th>دریافتی</th><th>هزینه</th><th>مانده</th></tr></thead><tbody>{[...list].reverse().filter((x) => x.income || x.spent).map((x) => <tr key={x.first} aria-current={x.first === first ? "true" : undefined}><th><a href={url(x.first)}>{x.name}</a>{shut.some((y) => y.first === x.first) && <small> بسته</small>}</th><td><a href={filterUrl({ what: "in", from: x.first, to: x.last < now ? x.last : now })}>{money(x.income)}</a></td><td><a href={filterUrl({ what: "out", from: x.first, to: x.last < now ? x.last : now })}>{money(x.spent)}</a></td><td className={x.left < 0 ? "bad" : ""}><Signed n={x.left} /></td></tr>)}</tbody></table></Panel>
        </div>
        <div className="col">
          <Panel title={`سود و زیان ${m.name}`} guide="fin-profit">
            <ul className="lines sheet-of">
              <Row name="دریافتی" n={m.income} href={filterUrl({ what: "in", from: first, to })} strong />
              {(Object.entries(m.kinds) as [ExpenseKind, number][]).sort((a, b) => b[1] - a[1]).map(([k, n]) => <Row key={k} name={expenseKinds[k]} n={-n} href={filterUrl({ what: "out", from: first, to, kind: k })} />)}
              <Row name="مانده" n={m.left} strong />
            </ul>
            <details className="more wide"><summary>جریان نقد و صورت‌حساب‌ها</summary><ul className="lines sheet-of"><Row name="صورت‌حساب‌ها" n={m.billed} href={filterUrl({ what: "bill", from: first, to })} /><Row name="تخفیف" n={-m.off} href={filterUrl({ what: "off", from: first, to })} /><Row name="پزشک برداشت" n={-m.drawn} href={filterUrl({ what: "move", from: first, to })} /><Row name="پزشک گذاشت" n={m.put} /><Row name="در حساب‌ها ماند" n={m.left - m.drawn + m.put} strong /></ul></details>
          </Panel>
          {over && s.role === "doctor" && (
            <Panel title={closed ? "این ماه بسته است" : "بستن ماه"} guide="fin-shut">
              {!closed ? (
                <>
                  {loose.length > 0 && <ul className="plain">{loose.map((l) => <li key={l.text}><a href={l.href}>{l.text}</a></li>)}</ul>}
                  <p className="hint">بعد از بستن، چیزی به این ماه اضافه یا از آن کم نمی‌شود. اصلاح با تاریخ همان روز ثبت می‌شود.</p>
                  <Act action={monthShut}><Hidden first={first} /><button className="btn wide" type="submit">بستن {monthName(first)}</button></Act>
                </>
              ) : (
                <div className="stack">
                  <p className="hint">{shortDay(today(closed.at))}{closed.by && `، ${closed.by}`}</p>
                  <Act action={monthSend}><Hidden first={first} /><button className="btn wide" type="submit">{set.accountant && mailOn() ? `فرستادن برای حسابدار` : "ساختن لینک برای حسابدار"}</button></Act>
                  {set.accountant ? <p className="hint"><bdi dir="ltr">{set.accountant}</bdi>، بدون نام بیمار و درمان</p> : <p className="hint">ایمیل حسابدار را در <a href="/clinic/settings?view=finance">تنظیمات حساب</a> بنویسید تا خودش برود.</p>}
                  {shares.length > 0 && <><ul className="plain">{shares.map((x, i) => <li key={i}><span>{x.opens ? `${faDigits(x.opens)} بار باز شده` : "هنوز باز نشده"}<small>تا {near(today(x.until), now)} کار می‌کند</small></span></li>)}</ul><Act action={monthUnsend}><Hidden first={first} /><button className="btn ghost small" type="submit">بستن لینک‌ها</button></Act></>}
                  <a className="btn ghost wide" href={`/clinic/money/export?what=pack&from=${first}&to=${last}`} download>گرفتن همان فایل</a>
                </div>
              )}
            </Panel>
          )}
        </div>
      </div>
    );
  }
  async function Work() {
    const e = await earnings(db, s.offices, first, to), top = Math.max(1, ...e.items.map((x) => x.toman)), blind = e.items.reduce((n, x) => n + x.unknown, 0);
    return (
      <div className="two">
        <Panel title="چه می‌ماند، پس از مواد" guide="fin-work" className="flush">
          {e.items.length ? <ul className="lines earn">{e.items.map((x) => { const hour = perHour(x); return <li key={x.key}><a href={filterUrl({ what: "bill", from: first, to, item: x.key })}><span>{x.name}<small>{faDigits(x.n)} بار{x.material > 0 && `، مواد ${money(x.material)}`}{hour !== null && `، ساعتی ${short(hour)}`}</small></span><b><Signed n={x.left} /></b><span className="earn-bar" aria-hidden="true"><i style={{ width: `${(Math.max(0, x.left) / top) * 100}%` }} /><em style={{ width: `${(Math.min(x.material, x.toman) / top) * 100}%` }} /></span></a></li>; })}</ul> : <Empty>این ماه صورت‌حسابی نوشته نشده است.</Empty>}
          <p className="hint pad"><span className="key"><i className="ink" />می‌ماند<em className="mat" />مواد</span> سهم هر درمان از تخفیف کم شده است.{blind > 0 && ` قیمت خرید مواد ${faDigits(blind)} مورد نوشته نشده؛ در انبار، صفحه‌ی همان سری را باز کنید.`}{!clinicalOn() && " تا پرونده‌ی پزشکی خاموش است، مواد هر درمان معلوم نیست."}</p>
        </Panel>
        <div className="col">
          <Panel title="هر مطب" className="flush"><ul className="lines">{e.offices.map((o) => <li key={o.key}><span>{o.name}<small>{faDigits(o.n)} خدمت، مواد {money(o.material)}</small></span><b>{money(o.left)}</b></li>)}</ul></Panel>
          <Panel title="مواد مصرف‌شده" className="flush">{e.products.length ? <ul className="lines">{e.products.map((x) => <li key={x.key}><span>{x.name}<small>{faDigits(x.n)} بار</small></span><b>{x.toman ? money(x.toman) : "بی‌قیمت"}</b></li>)}</ul> : <Empty>موادی مصرف نشده است.</Empty>}</Panel>
        </div>
      </div>
    );
  }
  async function From() {
    const [ways, from] = await Promise.all([byMethod(db, s.offices, first, to), bySource(db, s.offices, first, to)]), List = ({ list, href, unit }: { list: { key: string; name: string; n: number; toman: number }[]; href: (k: string) => string; unit: string }) => { const top = Math.max(1, ...list.map((x) => x.toman)); return <ul className="lines earn">{list.map((x) => <li key={x.key}><a href={href(x.key)}><span>{x.name}<small>{faDigits(x.n)} {unit}</small></span><b><Signed n={x.toman} /></b><span className="earn-bar" aria-hidden="true"><i style={{ width: `${(Math.max(0, x.toman) / top) * 100}%` }} /></span></a></li>)}</ul>; };
    return (
      <div className="two even">
        <Panel title="با چه روشی پرداخت شد" className="flush">{ways.length ? <List list={ways} unit="بار" href={(k) => filterUrl({ what: "in", from: first, to, way: k })} /> : <Empty>دریافتی ثبت نشده است.</Empty>}</Panel>
        <Panel title="بیمار از کجا آمده بود" className="flush">{from.length ? <List list={from} unit="ویزیت" href={(k) => filterUrl({ what: "in", from: first, to, link: k })} /> : <Empty>این ماه ویزیتی ثبت نشده است.</Empty>}</Panel>
      </div>
    );
  }
  async function Practice() {
    const { now: a, before: b } = await twoReports(db, s.offices), sum = (r: typeof a, k: "fresh" | "again") => r.came.reduce((n, x) => n + x[k], 0), pc = (r: Rate) => Math.round((r.n / r.of) * 100);
    // A share of three or four people says nothing, so it is not shown as one.
    const Share = ({ name, r, was, why }: { name: string; r: Rate; was: Rate; why: string }) => <div title={r.of ? `${faDigits(r.n)} از ${faDigits(r.of)} ${why}` : why}><dt>{name}</dt><dd>{r.of < 5 ? <i>داده کم است</i> : <>{faDigits(pc(r))}٪{was.of >= 5 && <i>({faDigits(pc(was))}٪)</i>}</>}</dd></div>;
    return (
      <>
        <div className="pick"><p><b>{monthName(a.first)} تا امروز</b><small>در پرانتز، سه ماه پیش از آن</small></p></div>
        <dl className="strip">
          <div><dt>بار اول آمدند</dt><dd>{faDigits(sum(a, "fresh"))}<i>({faDigits(sum(b, "fresh"))})</i></dd></div>
          <div><dt>دوباره آمدند</dt><dd>{faDigits(sum(a, "again"))}<i>({faDigits(sum(b, "again"))})</i></dd></div>
          {a.days !== null && <div title="میانه، برای همان درمان"><dt>فاصله تا درمان بعدی</dt><dd>{faDigits(a.days)}<i>روز</i></dd></div>}
        </dl>
        <dl className="strip">
          <Share name="سر نوبت آمدند" r={a.shown} was={b.shown} why="نوبت" />
          <Share name="برای بررسی برگشتند" r={a.reviews} was={b.reviews} why="بررسی" />
          <Share name="برای تکرار برگشتند" r={a.again} was={b.again} why="تکرار" />
          <Share name="حساب روز درست بود" r={a.closes} was={b.closes} why="روز" />
          {a.ai && <Share name="پیش‌نویس هوش مصنوعی پذیرفته شد" r={a.ai} was={b.ai ?? { n: 0, of: 0 }} why="مورد" />}
        </dl>
        <div className="two">
          <Panel title="بیمار تازه از کجا آمد" className="flush">{a.sources.length ? <ul className="lines">{a.sources.map((x) => <li key={x.title}><span>{x.title || "بدون لینک (تماس، معرفی)"}</span><b>{faDigits(x.people)}</b></li>)}</ul> : <Empty>هنوز کسی ثبت نشده است.</Empty>}</Panel>
          <Panel title="دور ریخته شد" className="flush">{a.lost.length ? <ul className="lines">{a.lost.map((x) => <li key={x.name}><span>{x.name}</span><b>{faDigits(x.qty)} {x.unit}</b></li>)}</ul> : <Empty>چیزی دور ریخته نشده است.</Empty>}</Panel>
        </div>
      </>
    );
  }
}
