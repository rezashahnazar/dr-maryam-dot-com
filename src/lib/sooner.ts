/**
 * When a time opens because someone else cannot come, the people who asked to come sooner are told at once.
 * The first to press the link gets it, and the visit they already had becomes free for the next person.
 */
import type { Lang } from "@/content/lang";
import type { OfficeId } from "@/content/practice";
import { mayWorkAt } from "./access";
import { today } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { normalMobile, readEmail, tidyName, validName } from "./input";
import { letters, mailOn, moment, soonerLetter, tellOffice, tellTaken } from "./mail";
import { settle } from "./notify";
import { Refused } from "./refused";
import { bookingRules, isFree } from "./schedule";
import type { Staff } from "./staff";
import { createRequest, type Status } from "./visits";

export type Wait = { id: string; office: OfficeId; name: string; mobile: string; email: string | null; patient_id: string | null; visit_id: string | null; created_at: Date; day: string | null; clock: string | null; /** Of the visit they already have. */ lang: Lang | null };
const cols = "w.id, w.office, w.name, w.mobile, w.email, w.patient_id, w.visit_id, w.created_at, v.day, v.clock, v.lang";
// Someone whose own visit has come, or was cancelled, is no longer waiting.
// Neither is someone who was only offered one time: that row holds for that time and nothing else.
const live = "w.status = 'open' and w.only_for is null and (w.visit_id is null or (v.status in ('new', 'confirmed') and v.day >= $1))";
export const waitlist = (q: Q, s: Staff, now = today()) => many<Wait>(q, `select ${cols} from clinic.waitlist w left join clinic.visits v on v.id = w.visit_id where ${live} and w.office = any($2) order by w.created_at limit 200`, [now, s.offices]);
export async function wait(q: Q, w: { office: string; name: string; mobile: string; email?: string | null; visit?: string | null; patient?: string | null; staff?: string | null }) {
  await q.query("insert into clinic.waitlist (office, name, mobile, email, visit_id, patient_id, created_by) values ($1, $2, $3, $4, $5, $6, $7) on conflict (office, mobile, name) where status = 'open' do update set visit_id = coalesce(excluded.visit_id, clinic.waitlist.visit_id), email = coalesce(excluded.email, clinic.waitlist.email), only_for = null", [w.office, w.name, w.mobile, w.email ?? null, w.visit ?? null, w.patient ?? null, w.staff ?? null]);
}
export async function addWait(db: Db, s: Staff, w: { office: string; name: string; mobile: string; email: string }) {
  mayWorkAt(s, w.office);
  const name = tidyName(w.name), mobile = normalMobile(w.mobile), email = w.email.trim() ? readEmail(w.email) : null;
  if (!validName(name) || !mobile) throw new Refused("نام و موبایل را درست وارد کنید.");
  if (w.email.trim() && !email) throw new Refused("نشانی ایمیل درست نیست.");
  const visit = await one<{ id: string; patient_id: string | null }>(db, "select id, patient_id from clinic.visits where mobile = $1 and name = $2 and office = $3 and status in ('new', 'confirmed') and day >= $4 order by day limit 1", [mobile, name, w.office, today()]);
  await wait(db, { office: w.office, name, mobile, email, visit: visit?.id, patient: visit?.patient_id, staff: s.id });
}
export async function endWait(db: Db, s: Staff, id: string) {
  if (isId(id)) await db.query("update clinic.waitlist set status = 'dropped' where id = $1 and status = 'open' and office = any($2)", [id, s.offices]);
}

export type Freed = { id: string; office: OfficeId; day: string; clock: string };
const AT_ONCE = 10;
/** Call inside the transaction that emptied a time. Nothing happens for a time too close to reach, or one the office never offers. */
export async function timeFreed(q: Q, f: { office: OfficeId; day: string; clock: string | null }, now = new Date()) {
  if (!f.clock || moment(f.day, f.clock).getTime() - now.getTime() < (await bookingRules(q)).hoursBefore * 36e5) return;
  const who = (await many<Wait>(q, `select ${cols} from clinic.waitlist w left join clinic.visits v on v.id = w.visit_id where ${live} and w.office = $2 and (v.day is null or v.day > $3 or (v.day = $3 and v.clock > $4)) order by w.created_at limit ${AT_ONCE}`, [today(now), f.office, f.day, f.clock]));
  if (!who.length || !(await isFree(q, f.office, f.day, f.clock, now))) return;
  const { id } = (await one<{ id: string }>(q, "insert into clinic.freed (office, day, clock) values ($1, $2, $3) returning id", [f.office, f.day, f.clock]))!;
  for (const w of who) await soonerLetter(q, { email: w.email, name: w.name, lang: w.lang, has: Boolean(w.day), patient: w.patient_id, visit: w.visit_id }, { office: f.office, day: f.day, clock: f.clock }, `/sooner/${w.id}?time=${id}`);
}
/** Times that opened and are still free, with how many people are waiting to hear by phone. */
export async function freedTimes(q: Q, mine: readonly OfficeId[], now = new Date()) {
  const rows = await many<Freed & { phone: number; first: string | null }>(q, `select f.id, f.office, f.day, f.clock, count(w.id)::int as phone, min(w.name) as first from clinic.freed f join clinic.waitlist w on w.office = f.office and w.status = 'open' and w.only_for is null and not exists (select 1 from clinic.notices t join clinic.notice_sends x on x.notice_id = t.id where t.about = 'freed:' || f.id and t.key like '%/sooner/' || w.id || '?%' and x.medium <> 'app' and x.state not in ('skipped', 'dropped', 'failed')) and (w.email is null or not $3) left join clinic.visits v on v.id = w.visit_id
    where f.taken_at is null and not f.offered and f.day >= $1 and f.office = any($2) and (w.visit_id is null or (v.status in ('new', 'confirmed') and v.day >= f.day)) group by f.id order by f.day, f.clock limit 6`, [today(now), mine, mailOn()]);
  const out: typeof rows = [];
  for (const r of rows) if (moment(r.day, r.clock) > now && (await isFree(q, r.office, r.day, r.clock, now))) out.push(r);
  return out;
}

export type Offer = { office: OfficeId; day: string; clock: string; free: boolean; mine: { day: string; clock: string | null } | null };
/** What the link in a letter shows. It names nobody. */
export async function offered(q: Q, wait: string, time: unknown, now = new Date()): Promise<Offer | null> {
  if (!isId(wait) || !isId(time)) return null;
  const f = await one<Freed>(q, "select id, office, day, clock from clinic.freed where id = $1", [time]);
  const w = await one<{ status: string; day: string | null; clock: string | null; visit: Status | null }>(q, "select w.status, v.day, v.clock, v.status as visit from clinic.waitlist w left join clinic.visits v on v.id = w.visit_id where w.id = $1 and w.office = $2 and (w.only_for is null or w.only_for = $3)", [wait, f?.office ?? "", time]);
  if (!f || !w) return null;
  return { office: f.office, day: f.day, clock: f.clock, free: w.status === "open" && f.day >= today(now) && (await isFree(q, f.office, f.day, f.clock, now)), mine: w.day && (w.visit === "new" || w.visit === "confirmed") ? { day: w.day, clock: w.clock } : null };
}
/** Moves their visit to the earlier time, or asks for one. True when it is theirs. */
export async function take(db: Db, waitId: string, time: string, now = new Date()): Promise<string | null> {
  if (!isId(waitId) || !isId(time)) return null;
  const got = await transaction(db, async (c) => {
    const f = await one<Freed>(c, "select id, office, day, clock from clinic.freed where id = $1 and taken_at is null for update", [time]);
    const w = f && (await one<{ id: string; name: string; mobile: string; email: string | null; visit_id: string | null; patient_id: string | null; only_for: string | null }>(c, "select id, name, mobile, email, visit_id, patient_id, only_for from clinic.waitlist where id = $1 and status = 'open' and office = $2 and (only_for is null or only_for = $3) for update", [waitId, f.office, f.id]));
    if (!f || !w) return null;
    await c.query("select pg_advisory_xact_lock(hashtext($1))", [`${f.office} ${f.day}`]);
    if (!(await isFree(c, f.office, f.day, f.clock, now))) return null;
    const v = await one<{ id: string; status: Status; day: string; clock: string | null }>(c, "select id, status, day, clock from clinic.visits where (id = $1 or ($1::uuid is null and mobile = $3 and name = $4 and office = $5)) and status in ('new', 'confirmed') and day >= $2 order by day limit 1 for update", [w.visit_id, today(now), w.mobile, w.name, f.office]);
    await c.query("update clinic.freed set taken_by = $2, taken_at = now() where id = $1", [f.id, w.id]);
    await c.query("update clinic.waitlist set status = 'taken' where id = $1", [w.id]);
    if (!v) return { f, w };
    // A visit already confirmed stays confirmed: the office gave this time to whoever takes it first.
    await c.query("update clinic.visits set day = $2, clock = $3, updated_at = now() where id = $1", [v.id, f.day, f.clock]);
    await c.query("insert into clinic.visit_events (visit_id, status, clock) values ($1, $2, $3)", [v.id, v.status, f.clock]);
    await letters(c, v.id, now, true);
    await timeFreed(c, { office: f.office, day: v.day, clock: v.clock }, now);
    await settle(c, `visit:${v.id}`, "moved", ["visit.asked"]);
    // One that was settled has only moved. One that waited for a call still does.
    if (v.status === "confirmed") await tellTaken(c, f.office, f.day, f.clock, v.id); else await tellOffice(c, f.office, f.day, "fa", v.id);
    return { visit: v.id };
  }).catch((e: { constraint?: string }) => { if (e.constraint === "visits_one_open") return null; throw e; });
  if (!got) return null;
  if ("visit" in got) return got.visit!;
  const made = await createRequest(db, { office: got.f.office, day: got.f.day, clock: got.f.clock, name: got.w.name, mobile: got.w.mobile, email: got.w.email }, "web", now, { patient: got.w.patient_id, ...(got.w.only_for && { found: "letter" }) });
  if (!made.ok) {
    // They already have as many open requests as anyone may. The time goes back to the others.
    await db.query("update clinic.freed set taken_by = null, taken_at = null where id = $1", [time]);
    return null;
  }
  await tellOffice(db, got.f.office, got.f.day, "fa", made.id);
  return made.id;
}
