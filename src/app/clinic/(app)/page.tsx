import { offices } from "@/content/practice";
import { sees } from "@/lib/access";
import { attention, placeNow, placeToday, SHOWN } from "@/lib/attention";
import { board, type Board } from "@/lib/board";
import { clockNow, dayName, faDigits, longDay, nextOpen, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { clinicalOn } from "@/lib/mode";
import { closedOn, closuresFrom, openDaysOf } from "@/lib/schedule";
import { clashes, dayVisits, sameNumber, type Visit } from "@/lib/visits";
import { need } from "../session";
import { Sheet } from "../ui/client";
import { FirstSteps } from "../ui/guide";
import { AiMark } from "../ui/mark";
import { BookForm, Empty, money, Panel, Top, VisitRow } from "../ui/parts";

const mins = (c: string) => Number(c.slice(0, 2)) * 60 + Number(c.slice(3));

/** The day as one line: where each visit sits, and where now is. */
function Ribbon({ list, now }: { list: Visit[]; now: string | null }) {
  const timed = list.filter((v) => v.clock && v.status !== "missed");
  if (timed.length < 2) return null;
  const from = Math.floor(Math.min(...timed.map((v) => mins(v.clock!))) / 60) * 60, to = Math.ceil(Math.max(...timed.map((v) => mins(v.clock!) + v.minutes)) / 60) * 60, span = Math.max(60, to - from);
  const at = (m: number) => `${((m - from) / span) * 100}%`;
  const n = now ? mins(now) : null;
  return (
    <div className="ribbon" aria-hidden="true">
      {Array.from({ length: span / 60 + 1 }, (_, i) => <i key={i} style={{ insetInlineStart: at(from + i * 60) }}><span>{faDigits((from / 60 + i) % 24)}</span></i>)}
      {timed.map((v) => <a key={v.id} className={v.status} href={`#v-${v.id}`} tabIndex={-1} style={{ insetInlineStart: at(mins(v.clock!)), width: `${(v.minutes / span) * 100}%` }} title={v.name}><span>{v.name.split(" ")[0]}</span></a>)}
      {n !== null && n >= from && n <= to && <em style={{ insetInlineStart: at(n) }} />}
    </div>
  );
}

/** Six numbers, each a way to the screen it comes from. */
function Tiles({ b, list, here }: { b: Board; list: Visit[]; here: boolean }) {
  const real = list.filter((v) => v.status !== "missed"), done = real.filter((v) => v.status === "done").length, next = list.find((v) => v.status === "confirmed"), week = b.before ? Math.round(((b.taken - b.before) / b.before) * 100) : null;
  return (
    <ul className="tiles" data-guide="today-tiles">
      <li><a href={next ? `#v-${next.id}` : "/clinic/calendar"}><small>نفر بعدی</small><b>{next ? <><bdi dir="ltr">{next.clock ? faDigits(next.clock) : "—"}</bdi></> : "—"}</b><i>{next?.name ?? "کسی در راه نیست"}</i></a></li>
      <li><a href="/clinic/calendar"><small>{here ? "انجام‌شده" : "نوبت‌ها"}</small><b>{here ? faDigits(done) : faDigits(real.length)}{here && <em>از {faDigits(real.length)}</em>}</b><u aria-hidden="true"><s style={{ inlineSize: `${real.length ? (done / real.length) * 100 : 0}%` }} /></u></a></li>
      <li><a href="/clinic/money"><small>دریافتی امروز</small><b>{money(b.taken)}</b><i>{week === null ? "تومان" : `${week >= 0 ? "بیشتر" : "کمتر"} از هفته‌ی پیش، ${faDigits(Math.abs(week))}٪`}</i></a></li>
      <li><a href="/clinic/calendar#asks"><small>منتظر تماس</small><b className={b.asks ? "hot" : ""}>{faDigits(b.asks)}</b><i>درخواست نوبت</i></a></li>
      <li><a href="/clinic/messages"><small>پیام باز</small><b className={b.msgs ? "hot" : ""}>{faDigits(b.msgs)}</b><i>{faDigits(b.due)} برگشت این هفته</i></a></li>
      <li><a href={b.free ? `/clinic/calendar?day=${b.free.day}` : "/clinic/calendar"}><small>پر بودن ۷ روز</small><b>{b.full === null ? "—" : `${faDigits(b.full)}٪`}</b><i>{b.free ? `${dayName(b.free.day)} ${faDigits(b.free.hours)} ساعت خالی` : "ساعت کار ثبت نشده"}</i></a></li>
    </ul>
  );
}

export default async function Today() {
  const s = await need(), db = pool(), day = today(), usual = placeToday(s, day), here = await placeNow(db, s, day), closed = await closuresFrom(db, day);
  const mine = s.offices, next = here ? null : mine.map((o) => [openDaysOf(o, closed, day, 1)[0] ?? nextOpen(o), o] as const).sort((a, b) => (a[0] < b[0] ? -1 : 1))[0]!;
  const shown = next ? next[0] : day;
  const [list, needs, b] = await Promise.all([dayVisits(db, s, shown), attention(db, s, day), board(db, s, closed, day)]);
  const clash = clashes(list), record = sees.record(s);
  const known = new Map(await Promise.all(list.filter((v) => v.status === "arrived" && !v.patient_id).map(async (v) => [v.id, await sameNumber(db, v.mobile)] as const)));
  const left = list.filter((v) => v.status === "confirmed").length, inside = list.filter((v) => v.status === "arrived").length;

  return (
    <>
      <Top guide="today-top" title={longDay(day)} sub={here ? `مطب ${offices[here].name}${list.length ? `، ${faDigits(left)} نفر در راه${inside ? `، ${faDigits(inside)} نفر در مطب` : ""}` : ""}` : `${usual && !here ? `امروز تعطیل است: ${closedOn(closed, usual, day)?.label ?? ""}. ` : "امروز مطبی باز نیست. "}نوبت‌های ${longDay(shown)}، ${offices[next![1]].name}:`}>
        <Sheet label="نوبت تازه" title="نوبت تازه" className="btn"><BookForm offices={mine} office={here ?? next?.[1]} /></Sheet>
        {here && <Sheet label="بدون نوبت آمد" title="بیمار بدون نوبت"><BookForm offices={[here]} office={here} walkin={clockNow()} /></Sheet>}
      </Top>
      {!clinicalOn() && <p className="notice">پرونده‌ی پزشکی هنوز خاموش است. نوبت، پرداخت، انبار و پیام‌ها کار می‌کنند.</p>}
      <Tiles b={b} list={list} here={Boolean(here)} />
      <FirstSteps />
      <div className="two">
        <Panel guide="today-visits" title="نوبت‌ها" side={list.length > 0 && <span>{faDigits(list.length)}</span>} className="flush">
          <Ribbon list={list} now={here ? clockNow() : null} />
          {list.length ? <ul>{list.map((v) => <VisitRow key={v.id} v={v} mine={mine} clash={clash.has(v.id)} record={record} known={known.get(v.id)} />)}</ul> : <Empty>نوبتی ثبت نشده است.</Empty>}
        </Panel>
        <Panel guide="today-needs" title="نیاز به توجه" className="flush">
          {needs.length ? (
            <ul className="needs">
              {needs.slice(0, SHOWN).map((x) => <li key={x.key} className={x.ai ? `${x.tone} from-ai` : x.tone}><a href={x.href}>{x.ai && <AiMark />}<b>{x.title}</b>{x.detail && <small>{x.detail}</small>}</a></li>)}
            </ul>
          ) : <Empty>چیزی منتظر شما نیست.</Empty>}
          {needs.length > SHOWN && <details className="more over"><summary>{faDigits(needs.length - SHOWN)} مورد کم‌اهمیت‌تر</summary><ul className="needs">{needs.slice(SHOWN).map((x) => <li key={x.key} className={x.ai ? `${x.tone} from-ai` : x.tone}><a href={x.href}>{x.ai && <AiMark />}<b>{x.title}</b>{x.detail && <small>{x.detail}</small>}</a></li>)}</ul></details>}
        </Panel>
      </div>
    </>
  );
}
