import type { Source as Source_ } from "@/content/found";
import type { Lang } from "@/content/lang";
import { afterVisit, inviter } from "./club";
import { randomInt } from "node:crypto";
import type { OfficeId } from "@/content/practice";
import { mayWorkAt } from "./access";
import { addDays, today } from "./days";
import { letters, tellCancelled } from "./mail";
import { beside } from "./beside";
import { bookingRules, isFree, offers } from "./schedule";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { normalMobile, tidyName, type NewRequest } from "./input";
import { openRecord } from "./patients";
import { Refused } from "./refused";
import { holdBeside } from "./pairs";
import { timeFreed } from "./sooner";
import type { Staff } from "./staff";

export type Status = "new" | "confirmed" | "arrived" | "done" | "missed" | "cancelled";
export type Source = "web" | "phone" | "walkin";
export type Visit = {
  id: string; code: string; office: OfficeId; day: string; clock: string | null; minutes: number; name: string; mobile: string;
  patient_id: string | null; status: Status; source: Source; link: string | null; created_at: Date; before: number; owed: number;
  /** Someone comes together with this one, or was asked to. */
  pair: { clock: string | null; open: boolean } | null;
};

export const statusName: Record<Status, string> = { new: "منتظر تماس", confirmed: "قطعی", arrived: "در مطب", done: "انجام شد", missed: "نیامد", cancelled: "لغو شد" };
/** Which moves can be made from each status. */
export const moves: Record<Status, readonly Status[]> = {
  new: ["confirmed", "cancelled"],
  confirmed: ["confirmed", "arrived", "missed", "cancelled"],
  arrived: ["done", "confirmed"],
  done: ["arrived"],
  missed: ["confirmed"],
  cancelled: ["new"],
};
/** A person can have this many requests waiting at once. */
export const OPEN_LIMIT = 3;
export const isClock = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

const ALPHABET = "23456789ACDEFHJKMNPRTUVWXY";
const newCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
const columns = `v.id, v.code, v.office, v.day, v.clock, v.minutes, v.name, v.mobile, v.patient_id, v.status, v.source, l.title as link, v.created_at,
  (select count(*)::int from clinic.visits o where o.patient_id = v.patient_id and o.status = 'done' and o.id <> v.id) as before,
  (coalesce((select sum(toman) from clinic.charges c where c.patient_id = v.patient_id and c.void_at is null), 0) - coalesce((select sum(toman) from clinic.payments m where m.patient_id = v.patient_id and m.void_at is null), 0))::bigint as owed,
  (select jsonb_build_object('clock', case when p.second_visit = v.id then (select f.clock from clinic.visits f where f.id = p.first_visit) else coalesce((select f.clock from clinic.visits f where f.id = p.second_visit), p.clock) end, 'open', p.state = 'open') from clinic.pairs p where (p.first_visit = v.id or p.second_visit = v.id) and ((p.state = 'yes' and not exists (select 1 from clinic.visits x where x.id in (p.first_visit, p.second_visit) and x.status = 'cancelled')) or (p.state = 'open' and p.until > now())) order by p.created_at desc limit 1) as pair`;
const from = "from clinic.visits v left join clinic.links l on l.id = v.link_id";

export type Created = { ok: true; id: string; code: string; clock: string | null; repeat: boolean; /** The address for whoever comes along. */ with?: string } | { ok: false; why: "too_many" | "taken" | "alone" };
type More = { id?: string; link?: string | null; /** The invitation of a member who sent them, and whether that member may hear that they came. */ friend?: string | null; friendOk?: boolean | null; /** The kind of place that led to it, as the site saw it. */ found?: Source_ | null; patient?: string | null; staff?: string | null; /** They come with someone else: the time beside theirs is held, and `as` is the name the other one will read. */ together?: { as: string } | null };

export async function createRequest(db: Db, r: NewRequest, source: Source = "web", now = new Date(), more: More = {}): Promise<Created> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await transaction(db, (c) => requestIn(c, r, source, now, more));
    } catch (e) {
      // A code already in use is the one collision worth another try.
      if ((e as { constraint?: string }).constraint !== "visits_code_key" || attempt > 3) throw e;
    }
  }
}
/** The same inside a transaction that is already open. */
export async function requestIn(c: Q, r: NewRequest, source: Source, now: Date, more: More): Promise<Created> {
  // Two quick presses from the same number wait for each other.
  await c.query("select pg_advisory_xact_lock(hashtext($1))", [r.mobile]);
  const same = await one<{ id: string; code: string; clock: string | null }>(c, "select id, code, clock from clinic.visits where mobile = $1 and name = $2 and office = $3 and day = $4 and status in ('new', 'confirmed', 'arrived')", [r.mobile, r.name, r.office, r.day]);
  if (same) return { ok: true, id: same.id, code: same.code, clock: same.clock, repeat: true };
  if (source === "web") {
    // Someone signed in is counted by themselves: one mobile may look after the visits of a whole family.
    const open = await one<{ n: number }>(c, `select count(*)::int as n from clinic.visits where ${more.patient ? "patient_id = $1::uuid" : "mobile = $1"} and status in ('new', 'confirmed') and day >= $2`, [more.patient ?? r.mobile, today(now)]);
    if (open!.n >= OPEN_LIMIT) return { ok: false, why: "too_many" };
  }
  const { minutes } = await bookingRules(c);
  let next: string | null = null;
  if (more.together && !r.clock) return { ok: false, why: "alone" };
  if (r.clock) {
    // Two people reaching for the same time wait for each other, and the second is told.
    await c.query("select pg_advisory_xact_lock(hashtext($1))", [`${r.office} ${r.day}`]);
    if (!(await isFree(c, r.office, r.day, r.clock, now))) return { ok: false, why: "taken" };
    if (more.together && !(next = beside((await offers(c, now))[r.office].find((o) => o.day === r.day)?.times, r.clock, minutes))) return { ok: false, why: "alone" };
  }
  // The same name and number is the same person. Anything less certain is left for the desk to join.
  const patient = more.patient ?? (await one<{ id: string }>(c, "select id from clinic.patients where mobile = $1 and name = $2 order by created_at limit 1", [r.mobile, r.name]))?.id ?? null;
  const by = more.link ? await one<{ id: string; about: string | null }>(c, "select id, about from clinic.links where slug = $1", [more.link]) : undefined, link = by?.id ?? null;
  const friend = more.friend ? await inviter(c, more.friend) : null;
  const code = newCode();
  // A visit the desk writes down keeps the language this person last booked in.
  const made = await one<{ id: string }>(c, "insert into clinic.visits (id, code, office, day, name, mobile, patient_id, source, link_id, clock, email, minutes, friend, friend_ok, news, found, lang) values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $17, coalesce($16, (select lang from clinic.visits where patient_id = $7 order by created_at desc limit 1), 'fa')) returning id", [more.id ?? null, code, r.office, r.day, r.name, r.mobile, patient, source, link, r.clock ?? null, r.email ?? null, minutes, friend === patient ? null : friend, friend && friend !== patient ? more.friendOk ?? null : null, r.news ?? false, r.lang ?? null,
    // The link they came by says more than the place it was put in. A page someone handed on is not one of her reels.
    friend && friend !== patient ? "friend" : by ? (by.about ? "share" : "reel") : more.found ?? null]);
  await c.query("insert into clinic.visit_events (visit_id, staff_id, status) values ($1, $2, 'new')", [made!.id, more.staff ?? null]);
  const key = next && more.together ? await holdBeside(c, { visit: made!.id, office: r.office, day: r.day, clock: next, minutes, as: more.together.as, of: r.clock! }, now) : undefined;
  return { ok: true, id: made!.id, code, clock: r.clock ?? null, repeat: false, ...(key && { with: key }) };
}

/** The same request, saved a moment ago. Read from the raw form, before it is held against what is still free. */
export async function alreadyAsked(q: Q, data: Record<string, unknown>) {
  const text = (k: string) => (typeof data[k] === "string" ? (data[k] as string).slice(0, 200) : ""), mobile = normalMobile(text("mobile")), day = text("day");
  if (!mobile || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  return one<{ code: string; day: string; clock: string | null; with: string | null }>(q, "select code, day, clock, (select p.key from clinic.pairs p where p.first_visit = visits.id and p.state = 'open' and p.created_at > now() - interval '3 minutes' limit 1) as with from clinic.visits where mobile = $1 and name = $2 and office = $3 and day::text = $4 and source = 'web' and status in ('new', 'confirmed') and created_at > now() - interval '15 minutes'", [mobile, tidyName(text("name")), text("office"), day]);
}

export const visitOf = async (q: Q, s: Staff, id: string) =>
  isId(id) ? one<Visit>(q, `select ${columns} ${from} where v.id = $1 and v.office = any($2)`, [id, s.offices]) : undefined;

/** Everyone expected on a day, by hour. Cancelled and unanswered ones are elsewhere. */
export const dayVisits = (q: Q, s: Staff, day: string, offices: readonly OfficeId[] = s.offices) =>
  many<Visit>(q, `select ${columns} ${from} where v.day = $1 and v.office = any($2) and v.office = any($3) and v.status in ('confirmed', 'arrived', 'done', 'missed') order by v.clock nulls last, v.created_at`, [day, offices, s.offices]);
/** Requests nobody has phoned back yet. */
export const waiting = (q: Q, s: Staff, now = new Date()) =>
  many<Visit>(q, `select ${columns} ${from} where v.status = 'new' and v.office = any($1) and v.day >= $2::date - 7 order by v.day, v.created_at limit 200`, [s.offices, today(now)]);
export const visitsOf = (q: Q, s: Staff, patient: string) =>
  many<Visit>(q, `select ${columns} ${from} where v.patient_id = $1 and v.office = any($2) order by v.day desc, v.clock desc nulls last limit 100`, [patient, s.offices]);

export async function perDay(q: Q, s: Staff, first: string, days: number) {
  const rows = await many<{ day: string; office: OfficeId; sure: number; fresh: number }>(q, "select day, office, count(*) filter (where status in ('confirmed', 'arrived', 'done'))::int as sure, count(*) filter (where status = 'new')::int as fresh from clinic.visits where office = any($1) and day between $2 and $3 group by 1, 2", [s.offices, first, addDays(first, days - 1)]);
  return new Map(rows.map((r) => [`${r.day} ${r.office}`, r]));
}

/** Moves a visit one step and records who did it. */
export async function move(db: Db, s: Staff, id: string, to: Status, clock: string | null = null) {
  if (!isId(id)) throw new Refused("نوبت پیدا نشد.");
  return transaction(db, async (c) => {
    const v = await one<{ status: Status; office: OfficeId; day: string; clock: string | null; mobile: string; name: string; patient_id: string | null; link_id: string | null; email: string | null; friend: string | null; friend_ok: boolean | null; news: boolean }>(c, "select status, office, day, clock, mobile, name, patient_id, link_id, email, friend, friend_ok, news from clinic.visits where id = $1 for update", [id]);
    if (!v) throw new Refused("نوبت پیدا نشد.");
    mayWorkAt(s, v.office);
    if (v.status === to && to !== "confirmed") return v.patient_id;
    if (!moves[v.status].includes(to)) throw new Refused("وضعیت این نوبت همین حالا عوض شده است. صفحه را تازه کنید.");
    let at = to === "confirmed" ? clock ?? v.clock : v.clock;
    if (to === "confirmed" && !(at && isClock(at))) throw new Refused("ساعت نوبت را وارد کنید.");
    if (to === "confirmed") {
      await c.query("select pg_advisory_xact_lock(hashtext($1))", [`${v.office} ${v.day}`]);
      // Its time was open to others while it stood cancelled. Two at once is for the desk to choose, by giving the hour itself.
      const other = !clock && ["cancelled", "missed"].includes(v.status) && (await takenBy(c, v.office, v.day, at!, id, (await bookingRules(c)).minutes));
      if (other) throw new Refused(`این ساعت حالا برای ${other.name} است. ساعت دیگری بدهید.`);
    }
    // Reopened as a request: its old hour comes back only if nobody has it now.
    if (to === "new" && v.clock && (await takenBy(c, v.office, v.day, v.clock, id, (await bookingRules(c)).minutes))) at = null;
    let patient = v.patient_id;
    if (to === "arrived" && !patient) {
      // Someone new, or someone whose number is known under another name: the desk joins those by hand.
      const known = await many<{ id: string; name: string }>(c, "select id, name from clinic.patients where mobile = $1", [v.mobile]);
      patient = known.find((k) => k.name === v.name)?.id ?? null;
      if (!patient && !known.length) patient = await openRecord(c, { ...v, link: v.link_id, by: s.id });
    }
    try {
      await c.query("savepoint step");
      await c.query("update clinic.visits set status = $2, clock = $3, patient_id = $4, updated_at = now() where id = $1", [id, to, at, patient]);
    } catch (e) {
      // Reopening would make a second open visit for the same person, office and day.
      if ((e as { constraint?: string }).constraint !== "visits_one_open") throw e;
      await c.query("rollback to savepoint step");
      throw new Refused("این بیمار برای همین روز یک نوبت باز دیگر دارد.");
    }
    await c.query("insert into clinic.visit_events (visit_id, staff_id, status, clock) values ($1, $2, $3, $4)", [id, s.id, to, to === "confirmed" ? at : null]);
    if (to === "confirmed" || to === "cancelled") await letters(c, id);
    if (to === "cancelled") await timeFreed(c, v);
    // They ticked "send me news too" when they booked, with the address that is now on their record.
    if (to === "arrived" && patient && v.news && v.email) await c.query("update clinic.patients set news = true, news_at = now(), updated_at = now() where id = $1 and email = $2 and news_at is null", [patient, v.email]);
    if (to === "done" && patient) await afterVisit(c, { id, patient, day: v.day, friend: v.friend, allowed: v.friend_ok }, s.id);
    return patient;
  });
}

/** Moves a visit to another day. */
export async function reschedule(db: Db, s: Staff, id: string, day: string, clock: string) {
  if (!isClock(clock) || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day < today()) throw new Refused("روز و ساعت را وارد کنید.");
  await transaction(db, async (c) => {
    const v = isId(id) ? await one<{ status: Status; office: OfficeId; day: string; clock: string | null }>(c, "select status, office, day, clock from clinic.visits where id = $1 for update", [id]) : undefined;
    if (!v) throw new Refused("نوبت پیدا نشد.");
    mayWorkAt(s, v.office);
    if (!["new", "confirmed", "missed"].includes(v.status)) throw new Refused("وضعیت این نوبت همین حالا عوض شده است. صفحه را تازه کنید.");
    await c.query("select pg_advisory_xact_lock(hashtext($1))", [`${v.office} ${day}`]);
    await c.query("update clinic.visits set day = $2, clock = $3, status = 'confirmed', updated_at = now() where id = $1", [id, day, clock]).catch((e: { constraint?: string }) => {
      throw e.constraint === "visits_one_open" ? new Refused("این بیمار برای همین روز یک نوبت باز دیگر دارد.") : e;
    });
    await c.query("insert into clinic.visit_events (visit_id, staff_id, status, clock) values ($1, $2, 'confirmed', $3)", [id, s.id, clock]);
    await letters(c, id);
    if (v.status !== "missed") await timeFreed(c, v);
  });
}

/** Joins a visit to a record that already exists, or opens a new one for it. */
export async function joinPatient(db: Db, s: Staff, id: string, patient: string | "new") {
  return transaction(db, async (c) => {
    const v = isId(id) ? await one<{ office: OfficeId; name: string; mobile: string; link_id: string | null; email: string | null }>(c, "select office, name, mobile, link_id, email from clinic.visits where id = $1 for update", [id]) : undefined;
    if (!v) throw new Refused("نوبت پیدا نشد.");
    mayWorkAt(s, v.office);
    let to: string | undefined = patient;
    if (patient === "new") to = await openRecord(c, { ...v, link: v.link_id, by: s.id });
    // Only someone with the same number can be meant.
    else to = isId(patient) ? (await one<{ id: string }>(c, "select id from clinic.patients where id = $1 and mobile = $2", [patient, v.mobile]))?.id : undefined;
    if (!to) throw new Refused("پرونده پیدا نشد.");
    await c.query("update clinic.visits set patient_id = $2, updated_at = now() where id = $1", [id, to]);
    return to;
  });
}
/** Whoever already has part of this time, other than this visit itself. Two at once is allowed here, but nobody should do it unknowingly. */
export const takenBy = (q: Q, office: string, day: string, clock: string, except: string | null = null, minutes = 20) =>
  one<{ name: string; clock: string }>(q, `select name, clock from (select name, clock, minutes from clinic.visits where office = $1 and day = $2 and status in ('confirmed', 'arrived') and clock is not null and id is distinct from $4::uuid
    union all select 'همراه ' || v.name, p.clock, p.minutes from clinic.pairs p join clinic.visits v on v.id = p.first_visit where p.office = $1 and p.day = $2 and p.state = 'open' and p.until > now() and p.first_visit is distinct from $4::uuid) x
    where clock::time < $3::time + make_interval(mins => $5) and clock::time + make_interval(mins => minutes) > $3::time order by clock limit 1`, [office, day, clock, except, minutes]);
export const sameNumber = (q: Q, mobile: string) => many<{ id: string; name: string }>(q, "select id, name from clinic.patients where mobile = $1 order by name", [mobile]);

/** Two people at the same minute. The desk decides; nothing is refused. */
export function clashes(list: readonly Visit[]) {
  const mins = (c: string) => Number(c.slice(0, 2)) * 60 + Number(c.slice(3));
  const out = new Set<string>();
  const sure = list.filter((v) => v.clock && (v.status === "confirmed" || v.status === "arrived"));
  for (const a of sure) for (const b of sure) if (a !== b && mins(a.clock!) < mins(b.clock!) + b.minutes && mins(b.clock!) < mins(a.clock!) + a.minutes) out.add(a.id);
  return out;
}

/** The visit as its own patient sees it, from the link in their letter. */
export const ownVisit = (q: Q, id: string) => (isId(id) ? one<{ id: string; office: OfficeId; day: string; clock: string | null; status: Status }>(q, "select id, office, day, clock, status from clinic.visits where id = $1", [id]) : Promise.resolve(undefined));
export async function giveUp(db: Db, id: string, now = new Date()) {
  return transaction(db, async (c) => {
    const v = isId(id) ? await one<{ office: OfficeId; day: string; clock: string | null; status: Status }>(c, "select office, day, clock, status from clinic.visits where id = $1 for update", [id]) : undefined;
    if (!v || !["new", "confirmed"].includes(v.status) || v.day < today(now)) return false;
    await c.query("update clinic.visits set status = 'cancelled', updated_at = now() where id = $1", [id]);
    await c.query("insert into clinic.visit_events (visit_id, status) values ($1, 'cancelled')", [id]);
    await letters(c, id, now, true);
    await tellCancelled(c, v.office, v.day, v.clock, id);
    await timeFreed(c, v, now);
    return true;
  });
}
