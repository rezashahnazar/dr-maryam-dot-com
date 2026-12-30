import { agenda, kinds, topics } from "@/lib/agenda";
import { may } from "@/lib/ai";
import { addDays, addPersianMonths, dayName, faDigits, longDay, monthName, persianMonth, persianParts, shortDay, today, weekdayOf } from "@/lib/days";
import { pool } from "@/lib/db";
import { demo } from "@/lib/mode";
import { voiceOn } from "@/lib/model";
import { allPieces, type Saved } from "@/lib/pieces";
import { REEL_SAID } from "@/lib/samples";
import { Empty, Panel, Stepper } from "../parts";
import { ReelIn } from "../piece";
import { Month, Plan } from "./client";

const n = (x: number) => faDigits(x), at = "/clinic/growth?view=plan", ORDER = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"];
const state = (p: Saved) => (p.published_at ? "در سایت" : p.doubts.some((d) => !d.ok) ? `${n(p.doubts.filter((d) => !d.ok).length)} مورد باید تأیید شود` : "پیش‌نویس");
const list = Object.entries(kinds);
/** The month, the ideas people's own questions give, and what is being written. */
export async function PlanView({ month }: { month?: string }) {
  const db = pool(), now = today(), [first, last] = persianMonth(month && /^20\d\d-\d\d-\d\d$/.test(month) ? month : now), from = addDays(first, -ORDER.indexOf(weekdayOf(first))), to = addDays(last, 6 - ORDER.indexOf(weekdayOf(last)));
  const [items, asked, pieces, on] = await Promise.all([agenda(db, from, to), topics(db, now), allPieces(db), may(db, "piece")]), cells = [];
  for (let d = from; d <= to; d = addDays(d, 1)) cells.push({ day: d, n: n(persianParts(d)[2]), name: longDay(d), out: d < first || d > last, past: d < now, today: d === now });
  const days = Array.from({ length: 45 }, (_, i) => addDays(now, i)).map((d, i) => [d, i ? longDay(d) : `امروز، ${longDay(d)}`] as const), open = days.find(([d]) => d > now && !items.some((i) => i.day === d) && dayName(d) !== "جمعه")?.[0] ?? days[1]![0];
  return (
    <div className="two">
      <Panel guide="growth-plan" title={<Stepper label={monthName(first)} back={`${at}&month=${addPersianMonths(first, -1)}`} next={`${at}&month=${addPersianMonths(first, 1)}`} home={first === persianMonth(now)[0] ? null : at} />} side={<Plan label="برنامه‌ی تازه" className="btn small" kinds={list} days={days} day={open} />}>
        <Month cells={cells} kinds={list} items={items.map((i) => ({ ...i, kindName: kinds[i.kind] }))} />
      </Panel>
      <div className="col">
        <Panel guide="growth-asked" title="بیماران از چه می‌پرسند" side={<span>سه ماه گذشته</span>} className="flush">
          {asked.length ? <ul className="ideas asked">{asked.slice(0, 6).map((t) => <li key={t.slug}><span><b>{t.name}</b><small>{[t.wrote > 0 && `${n(t.wrote)} نفر در پیام‌ها`, t.asked > 0 && `${n(t.asked)} بار در سایت`].filter(Boolean).join("، ")}{t.planned && "، در تقویم هست"}</small></span>{!t.planned && <Plan label="در تقویم" className="btn ghost small" kinds={list} days={days} day={open} topic={t.slug} title={`پاسخ به پرسش‌های ${t.name}`} />}</li>)}</ul> : <Empty>وقتی دست‌کم سه نفر درباره‌ی یک موضوع بپرسند، اینجا می‌آید؛ بدون نام و بدون متن کسی.</Empty>}
        </Panel>
        <Panel guide="content-list" title="نوشته‌ها" className="flush">
          {pieces.length ? <ul className="pieces">{pieces.slice(0, 8).map((p) => <li key={p.id}><a href={`/clinic/content?id=${p.id}`}><b>{p.title || p.said.slice(0, 60)}</b><small>{state(p)}، {shortDay(today(p.updated_at))}</small></a></li>)}</ul> : <Empty>هنوز نوشته‌ای نیست.</Empty>}
        </Panel>
        <details className="panel more wide" data-guide="content-new"><summary>نوشته از یک ریل تازه</summary><ReelIn on={on} voice={on && voiceOn()} sample={demo() ? REEL_SAID : undefined} /></details>
      </div>
    </div>
  );
}
