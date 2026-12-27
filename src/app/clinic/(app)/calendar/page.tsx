import { officeOn, offices } from "@/content/practice";
import { sees } from "@/lib/access";
import { addDays, dayName, dayDate, faDigits, longDay, monthName, today, weekdayOf } from "@/lib/days";
import { many, pool } from "@/lib/db";
import { closedOn, closuresFrom } from "@/lib/schedule";
import { clashes, dayVisits, perDay, sameNumber, visitOf, waiting, type Visit } from "@/lib/visits";
import { need } from "../../session";
import { Sheet } from "../../ui/client";
import { BookForm, Empty, Panel, RequestRow, Top, VisitRow } from "../../ui/parts";

type Props = { searchParams: Promise<Record<string, string | undefined>> };

export default async function Calendar({ searchParams }: Props) {
  const s = await need(), q = await searchParams, db = pool(), now = today();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(q.day ?? "") ? q.day! : now;
  // The Iranian week begins on Saturday.
  const back = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"].indexOf(weekdayOf(day)), first = addDays(day, -back);
  const week = Array.from({ length: 7 }, (_, i) => addDays(first, i));
  const [counts, asks, list, closed] = await Promise.all([perDay(db, s, first, 7), waiting(db, s), dayVisits(db, s, day), closuresFrom(db, first)]);
  let open: Visit[] = [];
  if (q.view === "open") {
    const ids = await many<{ id: string }>(db, "select id from clinic.visits where status = 'arrived' and day < $1 and office = any($2) order by day desc limit 50", [now, s.offices]);
    open = (await Promise.all(ids.map((x) => visitOf(db, s, x.id)))).filter((x) => x !== undefined);
  }
  const rows = async (vs: Visit[]) => {
    const clash = clashes(vs), known = new Map(await Promise.all(vs.filter((v) => v.status === "arrived" && !v.patient_id).map(async (v) => [v.id, await sameNumber(db, v.mobile)] as const)));
    return vs.map((v) => <VisitRow key={v.id} v={v} mine={s.offices} clash={clash.has(v.id)} record={sees.record(s)} known={known.get(v.id)} />);
  };
  const office = officeOn(weekdayOf(day));

  return (
    <>
      <Top title="تقویم" sub={monthName(day)}>
        <Sheet label="نوبت تازه" title="نوبت تازه" className="btn"><BookForm offices={s.offices} office={office && s.offices.includes(office) ? office : undefined} day={day} /></Sheet>
        <a className="btn ghost" href={`/clinic/calendar?day=${addDays(first, -7)}`}>هفته‌ی پیش</a>
        <a className="btn ghost" href={`/clinic/calendar?day=${addDays(first, 7)}`}>هفته‌ی بعد</a>
      </Top>
      <ol className="wk">
        {week.map((d) => {
          const o = officeOn(weekdayOf(d)), mine = o && s.offices.includes(o), holiday = o ? closedOn(closed, o, d) : undefined, c = o ? counts.get(`${d} ${o}`) : undefined;
          return (
            <li key={d}>
              <a href={`/clinic/calendar?day=${d}`} aria-current={d === day ? "date" : undefined} className={`${d === now ? "now" : ""}${mine && !holiday ? "" : " off"}`}>
                <span>{dayName(d)}</span><b>{dayDate(d)}</b>
                <small>{mine ? offices[o].name : ""}</small>
                <i>{holiday && mine ? holiday.label : mine ? `${faDigits(c?.sure ?? 0)} نوبت` : ""}</i>
                {mine && c?.fresh ? <em>{faDigits(c.fresh)}</em> : null}
              </a>
            </li>
          );
        })}
      </ol>
      <div className="two">
        {q.view === "open" ? (
          <Panel title="ویزیت‌های بازمانده" className="flush">{open.length ? <ul>{await rows(open)}</ul> : <Empty>ویزیت بازی نمانده است.</Empty>}</Panel>
        ) : (
          <Panel title={longDay(day)} side={office && s.offices.includes(office) ? <span>مطب {offices[office].name}</span> : undefined} className="flush">
            {list.length ? <ul>{await rows(list)}</ul> : <Empty>{office && s.offices.includes(office) ? "نوبتی ثبت نشده است." : "این روز مطب ندارد."}</Empty>}
          </Panel>
        )}
        <Panel title="منتظر تماس" side={asks.length ? <span>{faDigits(asks.length)}</span> : undefined} className="flush">
          {asks.length ? <ul>{asks.map((v) => <RequestRow key={v.id} v={v} />)}</ul> : <Empty>درخواست تازه‌ای نیست.</Empty>}
        </Panel>
      </div>
    </>
  );
}
