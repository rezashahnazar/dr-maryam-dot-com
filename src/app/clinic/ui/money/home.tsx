import { Roll } from "@/client/roll";
import { eventNames } from "@/content/money";
import { offices, type OfficeId } from "@/content/practice";
import { inHand } from "@/lib/accounts";
import { events } from "@/lib/books";
import { faDigits, longDay, monthName, near, persianMonth, persianParts, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { ahead, change, filterUrl, home } from "@/lib/finance";
import { aiOn } from "@/lib/model";
import { month, moneyAsks, workingDays } from "@/lib/money";
import { monthWaiting } from "@/lib/monthpack";
import { wordsReady } from "@/lib/monthwords";
import type { Staff } from "@/lib/staff";
import { Empty, money, Panel } from "../parts";
import { Words } from "./client";

export const Signed = ({ n }: { n: number }) => <bdi dir="ltr">{n < 0 ? "−" : ""}{money(Math.abs(n))}</bdi>;
/** How much more or less than then, in one quiet line. */
export const Than = ({ now, was, name, href }: { now: number; was: number; name: string; href?: string }) => { const c = change(now, was); if (c === null) return null; const text = <><b className={c < 0 ? "bad" : "ok"}>{faDigits(Math.abs(c))}٪ {c < 0 ? "کمتر" : "بیشتر"}</b> از {name}</>; return href ? <a href={href}>{text}</a> : <span>{text}</span>; };
export const short = (n: number) => (Math.abs(n) >= 1_000_000 ? `${(Math.trunc(n / 100_000) / 10).toLocaleString("fa-IR")} میلیون` : money(n));
/** The bars of a month: what came in on each working day, by office. Each opens its own day. */
export async function Days({ s, day }: { s: Staff; day: string }) {
  const m = await month(pool(), s.offices, day, true), top = Math.max(1, ...m.days.map((d) => d.n)), days = s.offices.flatMap((o) => workingDays(o, m.first, m.last).map((d) => ({ d, o })));
  for (const x of m.days) if (!days.some((y) => y.d === x.day && y.o === x.office)) days.push({ d: x.day, o: x.office });
  days.sort((a, b) => (a.d < b.d ? -1 : 1));
  return <ol className="bars">{days.map(({ d, o }) => { const n = m.days.find((x) => x.day === d && x.office === o)?.n ?? 0; return <li key={d + o}><a href={`/clinic/money?view=day&office=${o}&day=${d}`} title={`${longDay(d)}، ${offices[o].name}: ${money(n)} تومان`} aria-label={`${longDay(d)}، ${offices[o].name}، ${money(n)} تومان`}><i className={o} style={{ height: `${Math.max(n > 0 ? 3 : 0, (n / top) * 100)}%` }} /><span>{faDigits(persianParts(d)[2])}</span></a></li>; })}</ol>;
}
export const Key = ({ of }: { of: readonly OfficeId[] }) => (of.length > 1 ? <span className="key">{of.map((o) => <span key={o}><i className={o} />{offices[o].name}</span>)}</span> : null);

/** The doctor's first question, answered before anything is pressed: how much this month, against what it should be read. */
export async function Home({ s }: { s: Staff }) {
  const db = pool(), now = today(), [h, next, asks, told, hand, words, on, waiting] = await Promise.all([home(db, s, now), ahead(db, s, 28, now), moneyAsks(db, s), events(db, s.offices, false, 5), inHand(db, s.offices, now), aiOn() ? wordsReady(db, s, persianMonth(now)[0]) : null, aiOn(), monthWaiting(db, now)]);
  const left = h.month.all - h.spent, f = { from: h.first, to: now } as const, goal = s.offices.reduce((n, o) => n + (h.goals[o] ?? 0), 0), cash = hand.filter((t) => t.kind === "cash").reduce((n, t) => n + t.expected, 0);
  return (
    <>
      <section className="panel month-now" data-guide="fin-now">
        <a className="sum" href={filterUrl({ what: "in", ...f })}><small>{monthName(h.first)}، تا امروز</small><b><Roll>{money(h.month.all)}</Roll><i>تومان</i></b></a>
        <p className="than"><Than now={h.month.all} was={h.before.all} name={`همین روزها در ${monthName(h.spans.before[0]).split(" ")[0]}`} href={filterUrl({ what: "in", from: h.spans.before[0], to: h.spans.before[1] })} /><Than now={h.month.all} was={h.year.all} name={`${monthName(h.spans.year[0])}`} href={filterUrl({ what: "in", from: h.spans.year[0], to: h.spans.year[1] })} />{!h.before.all && !h.year.all && <span>هنوز ماه دیگری برای مقایسه نیست</span>}</p>
        <ul className="places-of">{s.offices.map((o) => { const n = h.month.by[o] ?? 0, g = h.goals[o]; return <li key={o}><a href={filterUrl({ what: "in", ...f, office: o })}><span>{offices[o].name}</span><b>{money(n)}</b></a><div className="level" aria-hidden="true"><i className={o} style={{ width: `${Math.min(100, (n / Math.max(1, g ?? Math.max(...s.offices.map((x) => h.month.by[x] ?? 0)))) * 100)}%` }} /></div>{g ? <small>{faDigits(Math.min(999, Math.floor((n / g) * 100)))}٪ از هدف {short(g)}</small> : null}</li>; })}</ul>
        {goal > 0 && h.left > 0 && h.month.all < goal && <p className="hint">برای رسیدن به هدف، روزی {short(Math.ceil((goal - h.month.all) / h.left / 100_000) * 100_000)} در {faDigits(h.left)} روز کاری مانده.</p>}
      </section>
      <nav className="strip" aria-label="حساب در یک نگاه" data-guide="fin-strip">
        <a href="/clinic/money?view=day"><small>امروز</small><b><Roll>{money(h.today.all)}</Roll></b></a>
        <a href={filterUrl({ what: "out", ...f })}><small>هزینه‌ی این ماه</small><b>{money(h.spent)}</b></a>
        <a href="/clinic/money?view=report"><small>مانده پس از هزینه</small><b className={left < 0 ? "hot" : ""}><Signed n={left} /></b></a>
        <a href="/clinic/money?view=owed"><small>طلب از بیماران</small><b><Roll>{money(h.owed.toman)}</Roll></b></a>
        <a href="/clinic/money?view=bank"><small>نقد در صندوق‌ها</small><b><Signed n={cash} /></b></a>
      </nav>
      {(on || words) && <Words first={h.first} ready={words} />}
      <div className="two">
        <div className="col">
          <Panel title="دریافتی هر روز کاری" side={<Key of={s.offices} />}><Days s={s} day={now} /></Panel>
          <Panel title="چهار هفته‌ی پیش رو" guide="fin-ahead" side={<a href="/clinic/calendar">{faDigits(next.visits)} نوبت</a>}>
            {next.thin ? <p className="hint">{next.high ? `${money(next.high)} تومان قسط در این روزها می‌رسد. ` : ""}برای پیش‌بینی نوبت‌ها، دست‌کم یک ماه کار ثبت‌شده لازم است.</p> : <><p className="range"><b>{short(next.low)}</b><i /> <b>{short(next.high)}</b></p><p className="hint">از نوبت‌های گرفته‌شده{next.returns > 0 && `، ${faDigits(next.returns)} تکرار درمان`}{next.parts > 0 && ` و ${short(next.parts)} قسط`}. بین هفته‌های کم‌رونق و پررونق شش ماه گذشته.</p></>}
            {next.due > 0 && <p className="line"><span>سررسیدهای همین روزها</span><a href="/clinic/money?view=spent"><b>{money(next.due)}</b></a></p>}
          </Panel>
        </div>
        <Panel title="نیاز به نگاه" guide="fin-look" side={<a href="/clinic/money?view=look">همه</a>} className="flush">
          {asks.length + told.length + (waiting ? 1 : 0) ? <ul className="needs" data-glide="">
            {asks.map((a) => <li key={a.id} className="now"><a href="/clinic/money?view=look"><b>{a.kind === "discount" ? "تخفیف" : a.kind === "refund" ? "برگشت پول" : "هزینه"} {money(a.toman)}، {a.by}</b><small>{a.why}</small></a></li>)}
            {waiting && s.role === "doctor" && <li className="soon"><a href={`/clinic/money?view=report&at=${waiting}`}><b>حساب {monthName(waiting)} آماده‌ی بستن است</b><small>بعد از آن برای حسابدار می‌رود</small></a></li>}
            {told.map((e) => <li key={e.id} className="soon"><a href={e.link}><b>{eventNames[e.kind]}{e.toman ? `، ${money(Math.abs(e.toman))}` : ""}</b><small>{near(e.day, now)}{e.detail.where ? `، ${faDigits(e.detail.where)}` : e.office && `، ${offices[e.office].name}`}{e.by && `، ${e.by}`}</small></a></li>)}
          </ul> : <Empty>چیز غیرعادی نیست.</Empty>}
        </Panel>
      </div>
    </>
  );
}
