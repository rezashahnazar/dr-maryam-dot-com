import { offices } from "@/content/practice";
import { sees } from "@/lib/access";
import { attention, placeNow, placeToday, SHOWN } from "@/lib/attention";
import { board, type Board } from "@/lib/board";
import { clockNow, dayName, faDigits, longDay, nextOpen, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { closedOn, closuresFrom, openDaysOf } from "@/lib/schedule";
import { clashes, dayVisits, sameNumber, type Visit } from "@/lib/visits";
import { need } from "../session";
import { Sheet } from "../ui/client";
import { Roll } from "@/client/roll";
import { nextFor, shownTo } from "@/lib/guides";
import { clinicalOn, demo } from "@/lib/mode";
import { FirstSteps } from "../ui/guide";
import { NextUp } from "../ui/start";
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
      {timed.map((v) => <a key={v.id} className={v.status} href={`#v-${v.id}`} tabIndex={-1} style={{ insetInlineStart: at(mins(v.clock!)), width: `${(v.minutes / span) * 100}%` }} title={v.name} />)}
      {n !== null && n >= from && n <= to && <em style={{ insetInlineStart: at(n) }} />}
    </div>
  );
}

/** Six numbers in one strip, each a way to the screen it comes from. */
function Tiles({ b, list }: { b: Board; list: Visit[] }) {
  const real = list.filter((v) => v.status !== "missed"), done = real.filter((v) => v.status === "done").length, next = list.find((v) => v.status === "confirmed");
  const Tile = ({ href, name, children, hot, note }: { href: string; name: string; children: React.ReactNode; hot?: boolean; note?: string }) => <a href={href} title={note}><small>{name}</small><b className={hot ? "hot" : ""}>{children}</b></a>;
  return (
    <nav className="strip" data-guide="today-tiles" aria-label="امروز در یک نگاه">
      <Tile href={next ? `#v-${next.id}` : "/clinic/calendar"} name="نفر بعدی" note={next?.name}>{next?.clock ? <bdi dir="ltr">{faDigits(next.clock)}</bdi> : "ندارد"}</Tile>
      <Tile href="/clinic/calendar" name="انجام‌شده"><Roll>{faDigits(done)}</Roll><i>از {faDigits(real.length)}</i></Tile>
      <Tile href="/clinic/money" name="دریافتی"><Roll>{money(b.taken)}</Roll></Tile>
      <Tile href="/clinic/calendar" name="منتظر تماس" hot={b.asks > 0}><Roll>{faDigits(b.asks)}</Roll></Tile>
      <Tile href="/clinic/messages" name="پیام بی‌پاسخ" hot={b.msgs > 0}><Roll>{faDigits(b.msgs)}</Roll></Tile>
      <Tile href={b.free ? `/clinic/calendar?day=${b.free.day}` : "/clinic/calendar"} name="پر بودن هفته" note={b.free ? `${dayName(b.free.day)} ${faDigits(b.free.hours)} ساعت خالی است` : undefined}>{b.full === null ? "نامشخص" : `${faDigits(b.full)}٪`}</Tile>
    </nav>
  );
}

export default async function Today() {
  const s = await need(), db = pool(), day = today(), usual = placeToday(s, day), here = await placeNow(db, s, day), closed = await closuresFrom(db, day);
  const mine = s.offices, next = here ? null : mine.map((o) => [openDaysOf(o, closed, day, 1)[0] ?? nextOpen(o), o] as const).sort((a, b) => (a[0] < b[0] ? -1 : 1))[0]!;
  const shown = next ? next[0] : day;
  const [list, needs, b, up] = await Promise.all([dayVisits(db, s, shown), attention(db, s, day), board(db, s, closed, day), shownTo(db, s).then((v) => nextFor(db, s, demo() ? {} : v))]);
  const clash = clashes(list), record = sees.record(s);
  const known = new Map(await Promise.all(list.filter((v) => v.status === "arrived" && !v.patient_id).map(async (v) => [v.id, await sameNumber(db, v.mobile)] as const)));

  return (
    <>
      <Top guide="today-top" title={longDay(day)} sub={here ? `مطب ${offices[here].name}` : `${usual && !here ? `امروز تعطیل است: ${closedOn(closed, usual, day)?.label ?? ""}. ` : "امروز مطبی باز نیست. "}نوبت‌های ${longDay(shown)}، ${offices[next![1]].name}:`}>
        <Sheet label="نوبت تازه" title="نوبت تازه" className="btn"><BookForm offices={mine} office={here ?? next?.[1]} /></Sheet>
        {here && <Sheet label="بدون نوبت" title="بیمار بدون نوبت"><BookForm offices={[here]} office={here} walkin={clockNow()} /></Sheet>}
      </Top>
      {!clinicalOn() && <p className="notice">پرونده‌ی پزشکی هنوز خاموش است. نوبت، پرداخت، انبار و پیام‌ها کار می‌کنند.</p>}
      {s.role === "doctor" ? <NextUp {...up} remember={!demo()} /> : <FirstSteps />}
      <Tiles b={b} list={list} />
      <div className="two">
        <Panel guide="today-visits" title="نوبت‌ها" className="flush">
          <Ribbon list={list} now={here ? clockNow() : null} />
          {list.length ? <ul data-glide="">{list.map((v) => <VisitRow key={v.id} v={v} mine={mine} clash={clash.has(v.id)} record={record} known={known.get(v.id)} />)}</ul> : <Empty>نوبتی ثبت نشده است.</Empty>}
        </Panel>
        <Panel guide="today-needs" title="کارهای مانده" className="flush">
          {needs.length ? (
            <ul className="needs" data-glide="">
              {needs.slice(0, SHOWN).map((x) => <li key={x.key} className={x.ai ? `${x.tone} from-ai` : x.tone}><a href={x.href}>{x.ai && <AiMark />}<b>{x.title}</b>{x.detail && <small>{x.detail}</small>}</a></li>)}
            </ul>
          ) : <Empty>چیزی منتظر شما نیست.</Empty>}
          {needs.length > SHOWN && <details className="more over"><summary>{faDigits(needs.length - SHOWN)} مورد دیگر</summary><ul className="needs">{needs.slice(SHOWN).map((x) => <li key={x.key} className={x.ai ? `${x.tone} from-ai` : x.tone}><a href={x.href}>{x.ai && <AiMark />}<b>{x.title}</b>{x.detail && <small>{x.detail}</small>}</a></li>)}</ul></details>}
        </Panel>
      </div>
    </>
  );
}
