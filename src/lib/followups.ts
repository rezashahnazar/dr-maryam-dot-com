/** "How are you?", asked by email on the days the doctor chose for a treatment. What the answer sets off is fixed, not a model's. */
import type { OfficeId } from "@/content/practice";
import { mayOpen } from "./access";
import { addDays, today } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { followupLetter, mailOn } from "./mail";
import { clinicalOn, demo } from "./mode";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

/** "۲، ۱۴" as days, each once and in order. */
export const readDays = (raw: string) => [...new Set((raw.match(/\d+/g) ?? []).map(Number).filter((n) => n > 0 && n <= 365))].sort((a, b) => a - b).slice(0, 5);
export async function planFollowups(q: Q, t: { patient: string; treatment: string; office: string; day: string; days: readonly number[] }) {
  for (const n of t.days) await q.query("insert into clinic.followups (patient_id, treatment_id, office, due) values ($1, $2, $3, $4)", [t.patient, t.treatment, t.office, addDays(t.day, n)]);
}
const OPEN_DAYS = 21;
/** Writes the letters that are due. People without an address stay on the desk's list, to be phoned. */
export async function sendFollowups(db: Db, day = today()) {
  if (!clinicalOn() || !mailOn()) return 0;
  const due = await many<{ id: string; name: string; email: string | null }>(db, "select f.id, p.name, p.email from clinic.followups f join clinic.patients p on p.id = f.patient_id where f.status = 'open' and f.due between $1::date - 3 and $1::date and (p.email is not null or exists (select 1 from clinic.pushes u where u.patient_id = p.id and u.ended_at is null)) order by f.due limit 200", [day]);
  let n = 0;
  for (const f of due) n += await transaction(db, async (c) => {
    if (!(await one(c, "update clinic.followups set status = 'sent', sent_at = now() where id = $1 and status = 'open' returning id", [f.id]))) return 0;
    if (await followupLetter(c, f)) return 1;
    // Whoever it could not reach, by their own choice or for want of an address, is phoned like the others.
    await c.query("update clinic.followups set status = 'open', sent_at = null where id = $1", [f.id]);
    return 0;
  });
  return n;
}
export type Due = { id: string; patient_id: string; name: string; mobile: string; office: OfficeId; due: string; item: string; status: "open" | "sent" };
/** An office computer whose records may not leave it sends no letters, so everyone there is phoned. */
export const byEmail = () => demo() || mailOn();
/** Whom nobody has heard from: not reachable by email, or written to three days ago without an answer. */
export const unanswered = (q: Q, offices: readonly OfficeId[], day = today()) => many<Due>(q, `select f.id, f.patient_id, p.name, p.mobile, f.office, f.due, t.item, f.status from clinic.followups f join clinic.patients p on p.id = f.patient_id join clinic.treatments t on t.id = f.treatment_id
  where f.office = any($1) and f.due > $2::date - ${OPEN_DAYS} and ((f.status = 'open' and f.due <= $2 and (p.email is null or not $3 or f.due < $2::date - 3)) or (f.status = 'sent' and f.due <= $2::date - 3)) order by f.due limit 100`, [offices, day, byEmail()]);
export const followupsOf = (q: Q, patient: string) => many<{ due: string; status: string }>(q, "select due, status from clinic.followups where patient_id = $1 and status in ('open', 'sent') and due >= (now() at time zone 'Asia/Tehran')::date order by due limit 4", [patient]);
export async function heard(db: Db, s: Staff, id: string) {
  const f = isId(id) ? await one<{ patient_id: string }>(db, "select patient_id from clinic.followups where id = $1", [id]) : undefined;
  if (!f) throw new Refused("پیدا نشد.");
  await mayOpen(db, s, f.patient_id);
  await db.query("update clinic.followups set status = 'answered', answered_at = now() where id = $1", [id]);
  await log(db, s.id, "followup.heard", { patient: f.patient_id });
}
/** The person behind a letter's link. The link opens one question and nothing of the record. */
export const followupHolder = (q: Q, id: string) => (isId(id) ? one<{ id: string }>(q, "select f.patient_id as id from clinic.followups f where f.id = $1 and f.status in ('open', 'sent', 'answered') and f.due > (now() at time zone 'Asia/Tehran')::date - $2::int and f.due <= (now() at time zone 'Asia/Tehran')::date", [id, OPEN_DAYS]) : Promise.resolve(undefined));
export const followupAnswered = (q: Q, id: string) => q.query("update clinic.followups set status = 'answered', answered_at = coalesce(answered_at, now()) where id = $1 and status <> 'dropped'", [id]);
