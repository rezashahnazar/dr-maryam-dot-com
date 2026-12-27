import { isOfficeId, officeIds, offices, type OfficeId } from "@/content/practice";
import { placeToday } from "@/lib/attention";
import { addDays, addPersianMonths, dayName, faDigits, longDay, monthName, near, persianMonth, persianParts, shortDay, today } from "@/lib/days";
import { many, pool } from "@/lib/db";
import { closeOf, expenseKinds, expensesIn, methods, month, obligations, openDays, periods, takings, workingDays, type ExpenseKind, type Method, type Period } from "@/lib/money";
import { twoReports, type Rate } from "@/lib/report";
import { dayClose, expense, lineVoid, obligation, obligationDone, obligationDrop } from "../../actions";
import { need } from "../../session";
import { Act, Sheet, Toman } from "../../ui/client";
import { Empty, Hidden, Money, money, Panel, Tabs, Top } from "../../ui/parts";

const M = Object.keys(methods) as Method[];

export default async function MoneyPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await need(), q = await searchParams, db = pool(), now = today(), boss = s.role !== "assistant";
  const view = ["day", "month", "spent", "dates", "practice"].includes(q.view ?? "") ? q.view! : "day";
  const office: OfficeId = isOfficeId(q.office) && s.offices.includes(q.office) ? q.office : placeToday(s) ?? s.offices[0]!;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(q.day ?? "") && q.day! <= now ? q.day! : now;
  const officeSelect = (all: boolean) => <label className="f"><span>مطب</span><select name="office" defaultValue={office}>{s.offices.map((o) => <option key={o} value={o}>{offices[o].name}</option>)}{all && boss && <option value="">هر دو مطب</option>}</select></label>;

  return (
    <>
      <Top title="حساب" />
      <Tabs guide="money-tabs" base="/clinic/money" now={view} items={[["day", "روز"], ...(boss ? [["month", "ماه"]] as [string, string][] : []), ["spent", "هزینه‌ها"], ...(boss ? [["dates", "سررسیدها"], ["practice", "کار مطب"]] as [string, string][] : [])]} />
      {view === "day" && <Day />}
      {view === "month" && boss && <MonthView />}
      {view === "spent" && <Spent />}
      {view === "dates" && boss && <Dates />}
      {view === "practice" && boss && <Practice />}
    </>
  );

  async function Day() {
    const [sum, close, left, paid] = await Promise.all([takings(db, office, day), closeOf(db, office, day), openDays(db, s.offices),
      many<{ id: string; patient_id: string; name: string; method: Method; toman: number; by: string | null; void_at: Date | null }>(db, "select m.id, m.patient_id, p.name, m.method, m.toman, s.name as by, m.void_at from clinic.payments m join clinic.patients p on p.id = m.patient_id left join clinic.staff s on s.id = m.staff_id where m.office = $1 and m.day = $2 order by m.at desc", [office, day])]);
    const total = M.reduce((n, m) => n + sum[m], 0);
    return (
      <>
        <div className="pick">
          {s.offices.length > 1 && <nav className="tabs">{s.offices.map((o) => <a key={o} href={`/clinic/money?office=${o}&day=${day}`} aria-current={o === office ? "page" : undefined}>{offices[o].name}</a>)}</nav>}
          <p><a className="text" href={`/clinic/money?office=${office}&day=${addDays(day, -1)}`}>روز قبل</a><b>{longDay(day)}</b>{day < now && <a className="text" href={`/clinic/money?office=${office}&day=${addDays(day, 1)}`}>روز بعد</a>}</p>
        </div>
        {left.length > 0 && <p className="notice">حساب این روزها بسته نشده: {left.slice(0, 6).map((d) => <a key={d.office + d.day} href={`/clinic/money?office=${d.office}&day=${d.day}`}>{shortDay(d.day)} {offices[d.office].name}</a>)}</p>}
        <div className="two">
          <Panel guide="money-day" title="دریافتی‌ها" side={<Money n={total} />} className="flush">
            {paid.length ? <ul className="lines">{paid.map((m) => <li key={m.id} className={m.void_at ? "void" : ""}><span><a href={`/clinic/patients/${m.patient_id}`}>{m.name}</a><small>{methods[m.method]}{m.by && `، ${m.by}`}</small></span><b>{money(m.toman)}</b></li>)}</ul> : <Empty>دریافتی ثبت نشده است.</Empty>}
          </Panel>
          <Panel guide="money-close" title="بستن حساب روز">
            {close ? (
              <>
                <table className="count"><thead><tr><th /><th>در سیستم</th><th>شمرده‌شده</th><th>اختلاف</th></tr></thead><tbody>
                  {M.map((m) => { const d = close.counted[m] - close.expected[m]; return <tr key={m}><th>{methods[m]}</th><td>{money(close.expected[m])}</td><td>{money(close.counted[m])}</td><td className={d ? "bad" : "ok"}>{d ? <bdi dir="ltr">{d > 0 ? "+" : "−"}{money(Math.abs(d))}</bdi> : "درست"}</td></tr>; })}
                </tbody></table>
                <p className="hint">بسته شد{close.by && `، ${close.by}`}{close.note && `. ${close.note}`}</p>
                {M.some((m) => sum[m] !== close.expected[m]) && <p className="bad">بعد از بستن، دریافتی این روز تغییر کرده است.</p>}
              </>
            ) : (
              <Act action={dayClose} className="stack">
                <Hidden office={office} day={day} />
                {M.map((m) => <div key={m} className="f row"><span>{methods[m]}<small>در سیستم {money(sum[m])}</small></span><Toman name={m} value={sum[m] === 0 ? 0 : null} required label={methods[m]} /></div>)}
                <label className="f"><span>توضیح</span><input name="note" maxLength={300} autoComplete="off" /></label>
                <button className="btn wide" type="submit">بستن {dayName(day)}</button>
              </Act>
            )}
          </Panel>
        </div>
      </>
    );
  }

  async function MonthView() {
    const at = /^\d{4}-\d{2}-\d{2}$/.test(q.at ?? "") ? q.at! : now, m = await month(db, s.offices, at, true);
    const total = Object.values(m.income).reduce((a, b) => a + b, 0), top = Math.max(1, ...m.days.map((d) => d.n));
    const days = officeIds.flatMap((o) => (s.offices.includes(o) ? workingDays(o, m.first, m.last).map((d) => ({ d, o })) : [])).sort((a, b) => (a.d < b.d ? -1 : 1));
    for (const x of m.days) if (!days.some((y) => y.d === x.day && y.o === x.office)) days.push({ d: x.day, o: x.office });
    days.sort((a, b) => (a.d < b.d ? -1 : 1));
    return (
      <>
        <div className="pick"><p><a className="text" href={`/clinic/money?view=month&at=${addPersianMonths(m.first, -1)}`}>ماه قبل</a><b>{monthName(at)}</b>{persianMonth(now)[0] > m.first && <a className="text" href={`/clinic/money?view=month&at=${addPersianMonths(m.first, 1)}`}>ماه بعد</a>}</p></div>
        <dl className="glance">
          <div><dt>دریافتی</dt><dd><Money n={total} /><small>{officeIds.filter((o) => m.income[o]).map((o) => `${offices[o].name} ${money(m.income[o]!)}`).join("، ")}</small></dd></div>
          <div><dt>هزینه</dt><dd><Money n={m.spent} /></dd></div>
          <div><dt>مانده</dt><dd className={total < m.spent ? "bad" : ""}><bdi dir="ltr">{total < m.spent ? "−" : ""}{money(Math.abs(total - m.spent))}</bdi><i> تومان</i></dd></div>
          <div><dt>آمدند</dt><dd>{faDigits(m.came)}<small>{m.missed ? `${faDigits(m.missed)} نفر نیامد` : ""}</small></dd></div>
        </dl>
        <Panel title="دریافتی هر روز کاری" side={<span className="key"><i className="karaj" />کرج<i className="tehran" />تهران</span>}>
          <ol className="bars">{days.map(({ d, o }) => { const n = m.days.find((x) => x.day === d && x.office === o)?.n ?? 0; return <li key={d + o}><a href={`/clinic/money?office=${o}&day=${d}`} title={`${longDay(d)}، ${offices[o].name}: ${money(n)} تومان`} aria-label={`${longDay(d)}، ${offices[o].name}، ${money(n)} تومان`}><i className={o} style={{ height: `${Math.max(n ? 3 : 0, (n / top) * 100)}%` }} /><span>{faDigits(persianParts(d)[2])}</span></a></li>; })}</ol>
        </Panel>
        <Panel title="از کجا آمدند">
          {m.bySource.length ? <ul className="lines">{m.bySource.map((x) => <li key={x.title}><span>{x.title || "بدون لینک (تماس، معرفی، قبلی)"}<small>{faDigits(x.visits)} ویزیت</small></span><b>{money(x.toman)}</b></li>)}</ul> : <Empty>این ماه ویزیتی ثبت نشده است.</Empty>}
        </Panel>
      </>
    );
  }

  async function Practice() {
    const { now: a, before: b } = await twoReports(db, s.offices), sum = (r: typeof a, k: "fresh" | "again") => r.came.reduce((n, x) => n + x[k], 0), pc = (r: Rate) => Math.round((r.n / r.of) * 100);
    // A share of three or four people says nothing, so it is not shown as one.
    const Share = ({ name, r, was, why }: { name: string; r: Rate; was: Rate; why: string }) => <div><dt>{name}</dt><dd>{r.of < 5 ? "هنوز کم است" : <>{faDigits(pc(r))}٪</>}<small>{r.of ? `${faDigits(r.n)} از ${faDigits(r.of)} ${why}` : why}{r.of >= 5 && was.of >= 5 && `، سه ماه قبل ${faDigits(pc(was))}٪`}</small></dd></div>;
    return (
      <>
        <div className="pick"><p><b>{monthName(a.first)} تا امروز</b></p></div>
        <dl className="glance">
          <div><dt>بار اول آمدند</dt><dd>{faDigits(sum(a, "fresh"))}<small>سه ماه قبل {faDigits(sum(b, "fresh"))}</small></dd></div>
          <div><dt>دوباره آمدند</dt><dd>{faDigits(sum(a, "again"))}<small>سه ماه قبل {faDigits(sum(b, "again"))}</small></dd></div>
          {a.days !== null && <div><dt>فاصله تا درمان بعدی</dt><dd>{faDigits(a.days)} روز<small>میانه، برای همان درمان</small></dd></div>}
        </dl>
        <dl className="glance">
          <Share name="سر نوبت آمدند" r={a.shown} was={b.shown} why="نوبت" />
          <Share name="برای بررسی برگشتند" r={a.reviews} was={b.reviews} why="بررسی" />
          <Share name="برای تکرار برگشتند" r={a.again} was={b.again} why="تکرار" />
          <Share name="حساب روز درست بود" r={a.closes} was={b.closes} why="روز" />
          {a.ai && <Share name="آماده‌شده‌های AI پذیرفته شد" r={a.ai} was={b.ai ?? { n: 0, of: 0 }} why="مورد" />}
        </dl>
        <div className="two">
          <Panel title="بیمار تازه از کجا آمد" className="flush">{a.sources.length ? <ul className="lines">{a.sources.map((x) => <li key={x.title}><span>{x.title || "بدون لینک (تماس، معرفی)"}</span><b>{faDigits(x.people)}</b></li>)}</ul> : <Empty>هنوز کسی ثبت نشده است.</Empty>}</Panel>
          <Panel title="دور ریخته شد" className="flush">{a.lost.length ? <ul className="lines">{a.lost.map((x) => <li key={x.name}><span>{x.name}</span><b>{faDigits(x.qty)} {x.unit}</b></li>)}</ul> : <Empty>چیزی دور ریخته نشده است.</Empty>}</Panel>
        </div>
      </>
    );
  }

  async function Spent() {
    const [first] = persianMonth(now), list = await expensesIn(db, s.offices, addPersianMonths(first, -1), now, boss);
    return (
      <div className="two">
        <Panel title="این ماه و ماه پیش" className="flush">
          {list.length ? <ul className="lines">{list.map((e) => <li key={e.id} className={e.void_at ? "void" : ""}><span>{e.label}<small>{expenseKinds[e.kind]}، {shortDay(e.day)}، {e.office ? offices[e.office].name : "هر دو مطب"}</small></span><b>{money(e.toman)}</b>{boss && !e.void_at && <details className="more"><summary>خط زدن</summary><Act action={lineVoid} className="set" now="void"><Hidden id={e.id} table="expenses" /><input name="why" required minLength={3} placeholder="چرا؟" aria-label="دلیل" /><button className="btn danger small" type="submit">خط بخورد</button></Act></details>}</li>)}</ul> : <Empty>هزینه‌ای ثبت نشده است.</Empty>}
        </Panel>
        <Panel title="هزینه‌ی تازه">
          <Act action={expense} className="stack">
            <label className="f"><span>شرح</span><input name="label" required maxLength={120} autoComplete="off" /></label>
            <div className="f"><span>مبلغ</span><Toman name="toman" required label="مبلغ" /></div>
            <div className="cols"><label className="f"><span>نوع</span><select name="kind">{(Object.keys(expenseKinds) as ExpenseKind[]).map((k) => <option key={k} value={k}>{expenseKinds[k]}</option>)}</select></label>{officeSelect(true)}</div>
            <label className="f"><span>روز</span><select name="day">{Array.from({ length: 31 }, (_, i) => addDays(now, -i)).map((d) => <option key={d} value={d}>{d === now ? "امروز" : longDay(d)}</option>)}</select></label>
            <button className="btn wide" type="submit">ثبت هزینه</button>
          </Act>
        </Panel>
      </div>
    );
  }

  async function Dates() {
    const list = await obligations(db, s.offices, true);
    return (
      <div className="two">
        <Panel title="سررسیدها" className="flush">
          {list.length ? (
            <ul className="lines">{list.map((o) => (
              <li key={o.id}><span>{o.label}<small className={o.due < now ? "bad" : ""}>{near(o.due, now)}، {shortDay(o.due)}، {periods[o.every]}{o.office && `، ${offices[o.office].name}`}</small></span>{o.toman ? <b>{money(o.toman)}</b> : <b />}
                <Sheet label="انجام شد" title={o.label} className="btn ghost small">
                  <Act action={obligationDone} className="stack" now="gone"><Hidden id={o.id} /><div className="f"><span>چقدر پرداخت شد؟ (اگر پولی نبود خالی بگذارید)</span><Toman name="toman" value={o.toman} label="مبلغ" /></div><label className="f"><span>نوع هزینه</span><select name="kind" defaultValue={o.label.includes("اجاره") ? "rent" : o.label.includes("دستگاه") ? "device" : "other"}>{(Object.keys(expenseKinds) as ExpenseKind[]).map((k) => <option key={k} value={k}>{expenseKinds[k]}</option>)}</select></label><button className="btn wide" type="submit">ثبت{o.every !== "once" && " و رفتن به نوبت بعد"}</button></Act>
                  <details className="more wide"><summary>دیگر لازم نیست</summary><Act action={obligationDrop} now="gone"><Hidden id={o.id} /><button className="btn danger small" type="submit">حذف شود</button></Act></details>
                </Sheet>
              </li>
            ))}</ul>
          ) : <Empty>اجاره، قسط، مجوز یا سرویس دستگاه را اینجا بگذارید تا ده روز قبل یادآوری شود.</Empty>}
        </Panel>
        <Panel title="سررسید تازه">
          <Act action={obligation} className="stack">
            <label className="f"><span>شرح</span><input name="label" required maxLength={120} placeholder="مثل اجاره یا تمدید مجوز" autoComplete="off" /></label>
            <div className="cols"><label className="f"><span>تاریخ</span><input name="due" required placeholder="۱۴۰۵/۱۱/۰۱" inputMode="numeric" /></label><label className="f"><span>تکرار</span><select name="every" defaultValue="month">{(Object.keys(periods) as Period[]).map((k) => <option key={k} value={k}>{periods[k]}</option>)}</select></label></div>
            <div className="cols"><div className="f"><span>مبلغ</span><Toman name="toman" label="مبلغ" /></div>{officeSelect(true)}</div>
            <button className="btn wide" type="submit">ثبت</button>
          </Act>
        </Panel>
      </div>
    );
  }
}
