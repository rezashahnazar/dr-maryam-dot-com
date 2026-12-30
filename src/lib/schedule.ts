/** When each office is open, when it is not, and which times are still free. */
import type { Lang } from "@/content/lang";
import { offices, officeIds, type OfficeId, type Weekday } from "@/content/practice";
import { weekIn } from "@/content/said";
import { addDays, clockNow, DAYS_OFFERED, faDigits, today, weekdayOf } from "./days";
import { many, one, transaction, type Db, type Q } from "./db";
import { mayWorkAt } from "./access";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

export type Hours = Record<OfficeId, Partial<Record<Weekday, { opens: string; closes: string }>>>;
export type Closure = { id: string; office: OfficeId | null; first: string; last: string; label: string };
export type Booking = { minutes: number; hoursBefore: number };
export const STEP: Booking = { minutes: 20, hoursBefore: 3 };

export const toMinutes = (c: string) => Number(c.slice(0, 2)) * 60 + Number(c.slice(3));
export const toClock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export async function hoursOf(q: Q): Promise<Hours> {
  const out: Hours = { karaj: {}, tehran: {} };
  for (const h of await many<{ office: OfficeId; weekday: Weekday; opens: string; closes: string }>(q, "select office, weekday, opens, closes from clinic.hours where opens < closes")) out[h.office][h.weekday] = { opens: h.opens, closes: h.closes };
  return out;
}
export const closuresFrom = (q: Q, from = today()) => many<Closure>(q, "select id, office, first, last, label from clinic.closures where last >= $1 order by first", [from]);
export const closedOn = (list: readonly Closure[], office: OfficeId, day: string) => list.find((c) => (c.office === null || c.office === office) && c.first <= day && c.last >= day);
export const bookingRules = async (q: Q): Promise<Booking> => ({ ...STEP, ...((await one<{ value: Partial<Booking> }>(q, "select value from clinic.settings where key = 'booking'"))?.value ?? {}) });

/** Whether the site takes requests at all. Someone here has to say so; nothing else opens it. */
export const onlineOn = async (q: Q) => (await one<{ value: { on?: boolean } }>(q, "select value from clinic.settings where key = 'online'"))?.value.on === true;
export async function setOnline(db: Db, s: Staff, on: boolean) {
  if (s.role === "assistant") throw new Refused("این کار با شما نیست.");
  await db.query("insert into clinic.settings (key, value) values ('online', $1) on conflict (key) do update set value = excluded.value, at = now()", [JSON.stringify({ on })]);
  await log(db, s.id, on ? "online.on" : "online.off");
}

/** Working days of an office, closed ones left out. */
export function openDaysOf(office: OfficeId, closed: readonly Closure[], from: string, count: number, span = 75) {
  const out: string[] = [];
  for (let i = 0, d = from; i < span && out.length < count; i++, d = addDays(d, 1)) if (offices[office].days.includes(weekdayOf(d)) && !closedOn(closed, office, d)) out.push(d);
  return out;
}

export type Busy = { day: string; clock: string; minutes: number };
/** The starts still free on one day. A visit that is only asked for holds its time too. */
export function freeStarts(open: { opens: string; closes: string }, busy: readonly Busy[], step: number, notBefore = -1) {
  const out: string[] = [], end = toMinutes(open.closes);
  for (let m = toMinutes(open.opens); m + step <= end; m += step) {
    if (m < notBefore) continue;
    if (!busy.some((b) => m < toMinutes(b.clock) + b.minutes && toMinutes(b.clock) < m + step)) out.push(toClock(m));
  }
  return out;
}
const busyOn = (q: Q, office: OfficeId, first: string, last: string) =>
  many<Busy>(q, `select day, clock, minutes from clinic.visits where office = $1 and day between $2 and $3 and clock is not null and status in ('new', 'confirmed', 'arrived', 'done')
    union all select day, clock, minutes from clinic.pairs where office = $1 and day between $2 and $3 and state = 'open' and until > now()`, [office, first, last]);
/** The free start just after this one, or just before it, so that two people come one after the other. */
export const beside = (times: readonly string[] | null | undefined, clock: string, minutes: number) => [toMinutes(clock) + minutes, toMinutes(clock) - minutes].filter((m) => m >= 0).map(toClock).find((t) => times?.includes(t)) ?? null;

/** `times` is null when the office has not set its hours for that day: people then ask for the day, and the office phones. */
export type Offer = { day: string; times: string[] | null };
export type Offers = Record<OfficeId, Offer[]>;
export async function offers(q: Q, now = new Date()): Promise<Offers> {
  const from = today(now), [hours, closed, rules] = await Promise.all([hoursOf(q), closuresFrom(q, from), bookingRules(q)]);
  const out = {} as Offers;
  for (const office of officeIds) {
    // Today is offered only when its hours are known.
    const days = openDaysOf(office, closed, from, DAYS_OFFERED + 1).filter((d) => d > from || hours[office][weekdayOf(d)]);
    const busy = days.length ? await busyOn(q, office, days[0]!, days.at(-1)!) : [];
    out[office] = days.map((day) => {
      const open = hours[office][weekdayOf(day)];
      return { day, times: open ? freeStarts(open, busy.filter((b) => b.day === day), rules.minutes, day === from ? toMinutes(clockNow(now)) + rules.hoursBefore * 60 : -1) : null };
    }).filter((o) => o.times === null || o.times.length > 0).slice(0, DAYS_OFFERED);
  }
  return out;
}
/** Whether this start is still free, asked again while the day is locked. */
export async function isFree(q: Q, office: OfficeId, day: string, clock: string, now = new Date()) {
  return Boolean((await offers(q, now))[office].find((o) => o.day === day)?.times?.includes(clock));
}

/** "ساعت ۱۵ تا ۲۰" or "15:00 to 20:00", or day by day when the days differ. Null when the hours were never written. */
export function hoursText(office: OfficeId, hours: Hours, lang: Lang = "fa"): string | null {
  const fa = lang === "fa", short = (c: string) => (fa ? faDigits(c.endsWith(":00") ? String(Number(c.slice(0, 2))) : c.replace(/^0/, "")) : c);
  const list = offices[office].days.map((d) => ({ d, h: hours[office][d] })).filter((x) => x.h);
  if (list.length < offices[office].days.length) return null;
  const say = (h: { opens: string; closes: string }) => `${short(h.opens)} ${fa ? "تا" : "to"} ${short(h.closes)}`;
  if (new Set(list.map((x) => say(x.h!))).size === 1) return `${fa ? "ساعت " : ""}${say(list[0]!.h!)}`;
  return list.map((x) => `${weekIn(lang).find((w) => w.day === x.d)!.full} ${say(x.h!)}`).join(fa ? "، " : ", ");
}

/* set by the practice */
const isClock = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export async function saveHours(db: Db, s: Staff, next: { office: OfficeId; weekday: Weekday; opens: string; closes: string }[], rules: Booking) {
  if (s.role === "assistant") throw new Refused("ساعت کار را پزشک تعیین می‌کند.");
  if (!Number.isInteger(rules.minutes) || rules.minutes < 5 || rules.minutes > 120) throw new Refused("طول هر نوبت باید بین ۵ و ۱۲۰ دقیقه باشد.");
  if (!Number.isInteger(rules.hoursBefore) || rules.hoursBefore < 0 || rules.hoursBefore > 72) throw new Refused("فاصله تا نوبت باید بین صفر و ۷۲ ساعت باشد.");
  await transaction(db, async (c) => {
    for (const h of next) {
      if (!offices[h.office].days.includes(h.weekday)) continue;
      // A cleared day is kept as an empty one, so the office computer hears of it.
      if (!h.opens && !h.closes) { await c.query("update clinic.hours set opens = '00:00', closes = '00:00' where office = $1 and weekday = $2", [h.office, h.weekday]); continue; }
      if (!isClock(h.opens) || !isClock(h.closes) || h.opens >= h.closes) throw new Refused("ساعت شروع و پایان را درست وارد کنید.");
      await c.query("insert into clinic.hours (office, weekday, opens, closes) values ($1, $2, $3, $4) on conflict (office, weekday) do update set opens = excluded.opens, closes = excluded.closes", [h.office, h.weekday, h.opens, h.closes]);
    }
    await c.query("insert into clinic.settings (key, value) values ('booking', $1) on conflict (key) do update set value = excluded.value, at = now()", [JSON.stringify(rules)]);
    await log(c, s.id, "hours.save");
  });
}
export async function addClosure(db: Db, s: Staff, c: { office: string | null; first: string | null; last: string | null; label: string }) {
  if (c.office) mayWorkAt(s, c.office);
  else if (s.role === "assistant") throw new Refused("مطب را انتخاب کنید.");
  const last = c.last ?? c.first;
  if (!c.first || !last || last < c.first || last < today()) throw new Refused("تاریخ تعطیلی را درست وارد کنید، مثل ۱۴۰۵/۱۱/۲۲.");
  if (c.label.trim().length < 2) throw new Refused("بنویسید چرا تعطیل است.");
  await db.query("insert into clinic.closures (office, first, last, label, staff_id) values ($1, $2, $3, $4, $5)", [c.office, c.first, last, c.label.trim().slice(0, 80), s.id]);
  await log(db, s.id, "closure.add", { detail: { label: c.label.trim() } });
  // Whoever already has a visit on those days still has to be told.
  return (await one<{ n: number }>(db, "select count(*)::int as n from clinic.visits where day between $1 and $2 and ($3::text is null or office = $3) and status in ('new', 'confirmed')", [c.first, last, c.office]))!.n;
}
/** Opens a closed span again. The row stays, ending before it began to matter. */
export async function endClosure(db: Db, s: Staff, id: string) {
  const row = await one<{ office: string | null }>(db, "select office from clinic.closures where id::text = $1", [id]);
  if (!row) throw new Refused("پیدا نشد.");
  if (row.office) mayWorkAt(s, row.office); else if (s.role === "assistant") throw new Refused("این کار با پزشک است.");
  await db.query("update clinic.closures set first = '2000-01-01', last = '2000-01-01' where id::text = $1", [id]);
}
