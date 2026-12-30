/**
 * Filling an empty hour with the right person. A time that opened, or a day soon that is nearly empty, is laid beside who
 * is waiting for one and who is expected about now and usually comes at that office, on that day, at that hour. A person
 * here sees the names and the reason and presses once. The offer goes the way an earlier time always has (lib/sooner.ts):
 * the first to take it gets it, and the others hear that it is gone only if they press.
 */
import { at as addressIn, type Lang } from "@/content/lang";
import { offices as facts, type OfficeId } from "@/content/practice";
import { officeIn } from "@/content/said";
import { mayWorkAt } from "./access";
import { addDays, dayIn, dayName, daysBetween, faDigits, longDay, today, weekdayOf } from "./days";
import { many, one, transaction, type Db, type Q } from "./db";
import { mailOn, moment, slot, soonerLetter } from "./mail";
import { demo } from "./mode";
import { notify } from "./notify";
import { ORIGIN } from "./origin";
import { partName, partOf, reachable, senses, why, type Sense } from "./patient-sense";
import { Refused } from "./refused";
import { bookingRules, closedOn, closuresFrom, hoursOf, offers, toMinutes } from "./schedule";
import { log, type Staff } from "./staff";

/** A day is quiet when less than a third of it is given. */
export const QUIET = 33;
/** For one time, no more people than this. Most of them would only find it gone. */
export const PER_TIME = 3;
/** On one day, no more offers than this. */
export const PER_DAY = 8;
/** After an offer someone is left alone for so many days, whatever opens. */
export const REST = 14;
const AHEAD = 10;

export type DayOf = { day: string; office: OfficeId; /** In per cent; null when its hours were never written. */ full: number | null; visits: number };
/** How full each working day is. A request that waits for a call holds its time too. */
export async function fullness(q: Q, mine: readonly OfficeId[], from = today(), days = 14): Promise<DayOf[]> {
  const last = addDays(from, days - 1), [hours, closed, used, rules] = await Promise.all([hoursOf(q), closuresFrom(q, from), many<{ office: OfficeId; day: string; minutes: number; n: number }>(q, "select office, day, sum(minutes)::int as minutes, count(*)::int as n from clinic.visits where day between $1 and $2 and status in ('new', 'confirmed', 'arrived', 'done') group by 1, 2", [from, last]), bookingRules(q)]), out: DayOf[] = [];
  for (let d = from; d <= last; d = addDays(d, 1)) for (const o of mine) {
    if (!facts[o].days.includes(weekdayOf(d)) || closedOn(closed, o, d)) continue;
    const h = hours[o][weekdayOf(d)], u = used.find((x) => x.office === o && x.day === d);
    // A visit without a time of its own has no minutes in the day yet, but it will.
    out.push({ day: d, office: o, visits: u?.n ?? 0, full: h ? Math.min(100, Math.round(((u?.minutes ?? 0) / Math.max(rules.minutes, toMinutes(h.closes) - toMinutes(h.opens))) * 100)) : null });
  }
  return out;
}

export type Opening = { key: string; office: OfficeId; day: string; /** One time that opened. Null for a whole quiet day. */ clock: string | null; full: number | null; people: Fit[]; /** Offers that are already on their way for it. */ sent: number };
export type Fit = { id: string; /** Their row on the list of people who asked for an earlier time, if they did. */ wait: string | null; name: string; mobile: string; clock: string; why: string; /** Without an email or a yes to news, only the phone reaches them. */ by: "letter" | "phone" };
type Wait = { id: string; patient_id: string | null; name: string; mobile: string; email: string | null; office: OfficeId; day: string | null; clock: string | null; visit_id: string | null; lang: Lang | null };

/** How well a person's usual visit fits: their office always, and at least the day of the week or the part of the day. */
export function suits(x: Sense, o: { office: OfficeId; day: string; clock: string | null }): number {
  if (!x.usual || x.usual.office !== o.office || x.next || x.matter || x.early || !["due", "late"].includes(x.stage)) return 0;
  const day = x.usual.weekday === weekdayOf(o.day), part = x.usual.part !== null && (o.clock === null || x.usual.part === partOf(o.clock));
  return (day ? 2 : 0) + (part && (o.clock !== null || day) ? 2 : part ? 1 : 0);
}
type Empty = { key: string; office: OfficeId; day: string; clock: string | null; full: number | null; times: readonly string[] };
/** Who is named for which empty time. Nobody is named twice: one good reason to come is worth more than two. */
function matched(list: readonly Empty[], all: readonly Sense[], waits: readonly Wait[], resting: ReadonlySet<string>, now: string): Map<string, Fit[]> {
  const out = new Map(list.map((o) => [o.key, [] as Fit[]])), given = new Map<string, number>(), named = new Set<string>();
  const put = (o: Empty, f: Omit<Fit, "clock">, wish: string) => {
    const mine = out.get(o.key)!, used = (t: string) => given.get(`${o.key} ${t}`) ?? 0, near = [...o.times].sort((a, b) => Math.abs(toMinutes(a) - toMinutes(wish)) - Math.abs(toMinutes(b) - toMinutes(wish)));
    const clock = near.find((t) => !used(t)) ?? near.find((t) => used(t) < PER_TIME);
    if (!clock || mine.length >= (o.clock ? PER_TIME : PER_DAY) || named.has(f.id)) return;
    named.add(f.id); given.set(`${o.key} ${clock}`, used(clock) + 1); mine.push({ ...f, clock });
  };
  // First those who asked, in the order they asked, each for the soonest time that is before the visit they have.
  for (const w of waits) {
    const o = list.find((y) => y.office === w.office && (!w.day || w.day > y.day || (w.day === y.day && y.clock && (w.clock ?? "99") > y.clock)));
    if (o && all.find((y) => y.id === w.patient_id)?.matter !== "warning") put(o, { id: w.patient_id ?? w.id, wait: w.id, name: w.name, mobile: w.mobile, why: w.day ? `وقت زودتر خواسته؛ نوبتش ${longDay(w.day)} است` : "وقت زودتر خواسته است", by: w.email ? "letter" : "phone" }, w.clock ?? "16:00");
  }
  // Then each person for the time that is most like their own, and of two that are alike the sooner one.
  const best = all.filter((x) => !resting.has(x.id)).flatMap((x) => { const o = list.map((y) => ({ y, n: suits(x, y) })).filter((y) => y.n).sort((a, b) => b.n - a.n)[0]; return o ? [{ x, o: o.y, n: o.n }] : []; });
  for (const { x, o } of best.sort((a, b) => b.n - a.n || ((a.x.expected ?? "9") < (b.x.expected ?? "9") ? -1 : 1))) put(o, { id: x.id, wait: null, name: x.name, mobile: x.mobile, why: `${[x.usual!.weekday === weekdayOf(o.day) && `${dayName(o.day)}‌ها`, x.usual!.part && partName[x.usual!.part]].filter(Boolean).join(" ")} می‌آید؛ ${why(x, now).split("؛ ").at(-1)}`, by: reachable(x) ? "letter" : "phone" }, x.usual!.clock ?? o.clock ?? "16:00");
  // Whoever a letter reaches first, by the hour; then the ones to phone.
  for (const l of out.values()) l.sort((a, b) => Number(a.by === "phone") - Number(b.by === "phone") || (a.clock < b.clock ? -1 : 1));
  return out;
}
const waitsNow = (q: Q, mine: readonly OfficeId[], now: string) => many<Wait>(q, "select w.id, w.patient_id, w.name, w.mobile, w.email, w.office, w.visit_id, v.day, v.clock, v.lang from clinic.waitlist w left join clinic.visits v on v.id = w.visit_id where w.status = 'open' and w.only_for is null and w.office = any($2) and (w.visit_id is null or (v.status in ('new', 'confirmed') and v.day >= $1)) order by w.created_at limit 200", [now, mine]);
const restingNow = async (q: Q, now: string) => new Set((await many<{ id: string }>(q, `select distinct patient_id as id from clinic.notices where event = 'visit.offer' and patient_id is not null and made_at > $1::date - ${REST}`, [now])).map((x) => x.id));

/** Offers that went out for each time still ahead. */
const sentTo = (q: Q, now: string) => many<{ office: OfficeId; day: string; clock: string; n: number }>(q, `select f.office, f.day, f.clock, count(distinct n.id)::int as n from clinic.freed f join clinic.notices n on n.about = 'freed:' || f.id
  where f.day >= $1 and exists (select 1 from clinic.notice_sends s where s.notice_id = n.id and s.state in ('waiting', 'held', 'sending', 'sent', 'reached', 'opened')) group by 1, 2, 3`, [now]);

/** Every empty time worth filling in the next ten days, the soonest first, with who fits it. */
export async function openings(q: Q, s: Pick<Staff, "offices">, now = new Date(), given?: readonly Sense[]): Promise<Opening[]> {
  const day = today(now), [all, days, freed, free, waits, resting, sent] = await Promise.all([given ?? senses(q, day), fullness(q, s.offices, day, AHEAD + 1), many<{ id: string; office: OfficeId; day: string; clock: string }>(q, "select id, office, day, clock from clinic.freed where taken_at is null and not offered and day between $1 and $1::date + 14 and office = any($2) order by day, clock", [day, s.offices]), offers(q, now), waitsNow(q, s.offices, day), restingNow(q, day), sentTo(q, day)]);
  const list: Empty[] = [], at = (o: OfficeId, d: string) => free[o].find((x) => x.day === d)?.times ?? [];
  for (const d of days) { const times = at(d.office, d.day); if (d.day > day && d.full !== null && d.full < QUIET && times.length >= 3) list.push({ key: `${d.office}.${d.day}`, office: d.office, day: d.day, clock: null, full: d.full, times }); }
  // A time that opened on a day that is empty anyway is part of that day.
  for (const f of freed) if (at(f.office, f.day).includes(f.clock) && !list.some((o) => o.office === f.office && o.day === f.day && (!o.clock || o.clock === f.clock))) list.push({ key: `${f.office}.${f.day}.${f.clock.replace(":", "")}`, office: f.office, day: f.day, clock: f.clock, full: days.find((d) => d.office === f.office && d.day === f.day)?.full ?? null, times: [f.clock] });
  list.sort((a, b) => (`${a.day}${a.clock ?? ""}` < `${b.day}${b.clock ?? ""}` ? -1 : 1));
  const who = matched(list, all, waits, resting, day);
  return list.map(({ times: _, ...o }) => ({ ...o, people: who.get(o.key)!, sent: sent.filter((x) => x.office === o.office && x.day === o.day && (!o.clock || x.clock === o.clock)).reduce((n, x) => n + x.n, 0) }));
}

/** Whether the desk may send these offers as well. Off until she says so. */
export const deskMay = async (q: Q) => (await one<{ value: { desk?: boolean } }>(q, "select value from clinic.settings where key = 'growth'"))?.value.desk === true;
export async function setDesk(db: Db, s: Staff, on: boolean) {
  if (s.role === "assistant") throw new Refused("این کار با شما نیست.");
  await db.query("insert into clinic.settings (key, value) values ('growth', $1) on conflict (key) do update set value = clinic.settings.value || excluded.value, at = now()", [JSON.stringify({ desk: on })]);
  await log(db, s.id, on ? "offers.desk.on" : "offers.desk.off");
}
export const mayOffer = async (q: Q, s: Staff) => s.role !== "assistant" || (await deskMay(q));

export type Sent = { sent: number; /** Someone they were not told, by name, and could be phoned. */ missed: string[] };
/**
 * Offers times to the people who were ticked. What was true when the list was drawn is looked at again: the time is still
 * free, they still have no visit, nothing is open, and nobody is offered more than one time at once.
 */
export async function offer(db: Db, s: Staff, x: { office: string; day: string; picks: readonly { id: string; clock: string }[] }, now = new Date()): Promise<Sent> {
  if (!(await mayOffer(db, s))) throw new Refused("پیشنهاد وقت خالی با پزشک است. می‌تواند در «رشد» این کار را به شما هم بسپارد.");
  mayWorkAt(s, x.office);
  if (!mailOn() && !demo()) throw new Refused("فرستادن ایمیل هنوز روشن نیست. می‌توانید به این افراد زنگ بزنید.");
  const office = x.office as OfficeId, day = today(now), rules = await bookingRules(db);
  if (!/^20\d\d-\d\d-\d\d$/.test(x.day) || x.day < day || daysBetween(day, x.day) > 30) throw new Refused("این روز گذشته یا دور است.");
  if (!x.picks.length) throw new Refused("دست‌کم یک نفر را انتخاب کنید.");
  if (x.picks.length > PER_DAY) throw new Refused(`برای یک روز بیشتر از ${faDigits(PER_DAY)} پیشنهاد نفرستید. به بقیه می‌رسد که وقت پر شده است.`);
  const all = await senses(db, day), waits = await waitsNow(db, [office], day), resting = await restingNow(db, day), free = (await offers(db, now))[office].find((o) => o.day === x.day)?.times ?? [], out: Sent = { sent: 0, missed: [] };
  for (const p of x.picks) {
    const w = waits.find((y) => (y.patient_id ?? y.id) === p.id || y.id === p.id), who = all.find((y) => y.id === (w?.patient_id ?? p.id));
    if (!w && !who) throw new Refused("این فهرست تازه نیست. صفحه را تازه کنید.");
    if (!free.includes(p.clock) || moment(x.day, p.clock).getTime() - now.getTime() < rules.hoursBefore * 36e5) throw new Refused(`ساعت ${faDigits(p.clock)} دیگر خالی نیست. صفحه را تازه کنید.`);
    if (who?.matter === "warning" || (!w && (who!.matter || who!.next || who!.early || resting.has(who!.id)))) { out.missed.push(who!.name); continue; }
    const went = await transaction(db, async (q) => {
      await q.query("select pg_advisory_xact_lock(hashtext($1))", [`offer ${office} ${x.day}`]);
      const f = await one<{ id: string }>(q, "select id from clinic.freed where office = $1 and day = $2 and clock = $3 and taken_at is null limit 1", [office, x.day, p.clock]) ?? (await one<{ id: string }>(q, "insert into clinic.freed (office, day, clock, offered) values ($1, $2, $3, true) returning id", [office, x.day, p.clock]))!;
      if (((await sentTo(q, day)).find((y) => y.office === office && y.day === x.day && y.clock === p.clock)?.n ?? 0) >= PER_TIME) return false;
      const t = { office, day: x.day, clock: p.clock };
      // They asked to come sooner, so this is the answer to that and not an offer.
      if (w) return soonerLetter(q, { email: w.email, name: w.name, lang: w.lang, has: Boolean(w.day), patient: w.patient_id, visit: w.visit_id }, t, `/sooner/${w.id}?time=${f.id}`);
      // Two of us may have pressed at once, for this time or for another one. They are offered one.
      await q.query("select 1 from clinic.patients where id = $1 for update", [who!.id]);
      if ((await restingNow(q, day)).has(who!.id)) return false;
      const row = await one<{ id: string; lang: Lang | null }>(q, `insert into clinic.waitlist (office, name, mobile, email, patient_id, only_for, created_by) select $1, name, mobile, email, id, $3, $4 from clinic.patients where id = $2 and email is not null
        on conflict (office, mobile, name) where status = 'open' do update set only_for = excluded.only_for, patient_id = excluded.patient_id, email = excluded.email where clinic.waitlist.only_for is not null
        returning id, (select v.lang from clinic.visits v where v.patient_id = $2 order by v.created_at desc limit 1) as lang`, [office, who!.id, f.id, s.id]);
      if (!row) return false;
      const l = row.lang ?? "fa", path = addressIn(l, `/sooner/${row.id}?time=${f.id}`);
      const told = await notify(q, "visit.offer", { to: { patient: who!.id }, about: `freed:${f.id}`, key: path, href: path, until: new Date(moment(x.day, p.clock).getTime() - rules.hoursBefore * 36e5), facts: { office: officeIn(l, office).label, when: slot(l, t), day: dayIn.long(l, x.day), link: `${ORIGIN}${path}` } }, now);
      if (!told.went) await q.query("delete from clinic.waitlist where id = $1", [row.id]);
      return told.went > 0;
    });
    if (went) out.sent++; else out.missed.push(who?.name ?? w!.name);
  }
  await log(db, s.id, "offer.send", { detail: { office, day: x.day, n: out.sent } });
  return out;
}
