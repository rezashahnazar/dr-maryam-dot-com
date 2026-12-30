import { officeOn, offices } from "@/content/practice";
import { sees } from "@/lib/access";
import { addDays, dayName, dayDate, faDigits, longDay, monthName, shortDay, today, weekdayOf } from "@/lib/days";
import { many, pool } from "@/lib/db";
import { closedOn, closuresFrom } from "@/lib/schedule";
import { mayOffer } from "@/lib/fill";
import { isHub } from "@/lib/hub";
import { freedTimes, waitlist } from "@/lib/sooner";
import { Fill } from "../../ui/growth/fill";
import { clashes, dayVisits, perDay, sameNumber, visitOf, waiting, type Visit } from "@/lib/visits";
import { need } from "../../session";
import { waitAdd, waitEnd } from "../../actions";
import { Act, Sheet } from "../../ui/client";
import { BookForm, Empty, Hidden, Panel, Phone, RequestRow, Stepper, Top, VisitRow } from "../../ui/parts";

type Props = { searchParams: Promise<Record<string, string | undefined>> };

export default async function Calendar({ searchParams }: Props) {
  const s = await need(), q = await searchParams, db = pool(), now = today();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(q.day ?? "") ? q.day! : now;
  // The Iranian week begins on Saturday.
  const back = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"].indexOf(weekdayOf(day)), first = addDays(day, -back);
  const week = Array.from({ length: 7 }, (_, i) => addDays(first, i));
  const [counts, asks, list, closed, early, opened] = await Promise.all([perDay(db, s, first, 7), waiting(db, s), dayVisits(db, s, day), closuresFrom(db, first), waitlist(db, s), freedTimes(db, s.offices)]);
  let open: Visit[] = [];
  if (q.view === "open") {
    const ids = await many<{ id: string }>(db, "select id from clinic.visits where status = 'arrived' and day < $1 and office = any($2) order by day desc limit 50", [now, s.offices]);
    open = (await Promise.all(ids.map((x) => visitOf(db, s, x.id)))).filter((x) => x !== undefined);
  }
  const rows = async (vs: Visit[]) => {
    const clash = clashes(vs), known = new Map(await Promise.all(vs.filter((v) => v.status === "arrived" && !v.patient_id).map(async (v) => [v.id, await sameNumber(db, v.mobile)] as const)));
    return vs.map((v) => <VisitRow key={v.id} v={v} mine={s.offices} clash={clash.has(v.id)} record={sees.record(s)} known={known.get(v.id)} />);
  };
  const office = officeOn(weekdayOf(day)), offers = !isHub() && (await mayOffer(db, s));
  if (q.view === "fill" && offers) return <><Top title="پر کردن وقت خالی"><a className="btn ghost" href="/clinic/calendar">تقویم</a></Top><Fill s={s} /></>;

  return (
    <>
      <Top title={<Stepper label={monthName(day)} back={`/clinic/calendar?day=${addDays(first, -7)}`} next={`/clinic/calendar?day=${addDays(first, 7)}`} home={week.includes(now) ? null : "/clinic/calendar"} />}>
        <Sheet label="نوبت تازه" title="نوبت تازه" className="btn"><BookForm offices={s.offices} office={office && s.offices.includes(office) ? office : undefined} day={day} /></Sheet>
      </Top>
      <ol className="wk" data-guide="cal-week">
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
          <Panel title="ویزیت‌های بسته‌نشده" className="flush">{open.length ? <ul>{await rows(open)}</ul> : <Empty>همه‌ی ویزیت‌ها بسته شده است.</Empty>}</Panel>
        ) : (
          <Panel title={longDay(day)} side={office && s.offices.includes(office) ? <span>مطب {offices[office].name}</span> : undefined} className="flush">
            {list.length ? <ul>{await rows(list)}</ul> : <Empty>{office && s.offices.includes(office) ? "نوبتی ثبت نشده است." : "در این روز مطبی باز نیست."}</Empty>}
          </Panel>
        )}
        <div className="col">
        <Panel guide="cal-asks" title="منتظر تماس" side={asks.length ? <span>{faDigits(asks.length)}</span> : undefined} className="flush">
          {asks.length ? <ul>{asks.map((v) => <RequestRow key={v.id} v={v} />)}</ul> : <Empty>درخواست‌های نوبت از سایت اینجا می‌آید. الان کسی منتظر نیست.</Empty>}
        </Panel>
        <Panel guide="cal-early" title="وقت زودتر می‌خواهند" side={<Sheet label="+" title="وقت زودتر می‌خواهد" className="add" icon><Act action={waitAdd} className="stack">
            <div className="cols"><label className="f"><span>نام و نام خانوادگی</span><input name="name" required minLength={3} maxLength={80} autoComplete="off" /></label><label className="f"><span>موبایل</span><input name="mobile" type="tel" dir="ltr" required maxLength={20} autoComplete="off" /></label></div>
            <div className="cols"><label className="f"><span>ایمیل (اختیاری)</span><input name="email" type="email" dir="ltr" maxLength={120} autoComplete="off" /></label><label className="f"><span>مطب</span><select name="office">{s.offices.map((o) => <option key={o} value={o}>{offices[o].name}</option>)}</select></label></div>
            <button className="btn ghost" type="submit">اضافه شود</button>
          </Act></Sheet>} className="early">
          {opened.map((f) => <p key={f.id} className="notice">{longDay(f.day)}، ساعت {faDigits(f.clock)}، {offices[f.office].name} خالی است.</p>)}
          {early.length > 0 && <ul className="plain">{early.map((w) => <li key={w.id}><span>{w.name}<small>{offices[w.office].name}{w.day && `، نوبتش ${shortDay(w.day)}`}</small></span><Phone mobile={w.mobile} /><Act action={waitEnd} now="gone"><Hidden id={w.id} /><button className="text" type="submit">برداشتن</button></Act></li>)}</ul>}
{offers && <a className="text to-fill" href={s.role === "assistant" ? "/clinic/calendar?view=fill" : "/clinic/growth?view=fill"}>چه کسی مناسب وقت‌های خالی است؟</a>}
{!opened.length && !early.length && <Empty>کسی وقت زودتر نخواسته است. با دکمه‌ی + اضافه کنید.</Empty>}
        </Panel>
        </div>
      </div>
    </>
  );
}
