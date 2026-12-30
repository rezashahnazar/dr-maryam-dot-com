/**
 * The patient's own side. Two ways in: a code to the email on the record, asked for with the mobile on it, so it takes
 * both; or a card with the end of the mobile, which opens the club and nothing about health. Nobody is told whether a
 * number belongs to a patient.
 */
import { randomInt } from "node:crypto";
import type { OfficeId } from "@/content/practice";
import { cardBy } from "./club";
import { latinDigits, today } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { sendNow, tellMessage } from "./mail";
import { doctor } from "@/content/practice";
import { Refused } from "./refused";
import { allow, giveBack, secret, sha } from "./staff";

export type Scope = "club" | "full";
export type Mine = { id: string; name: string; mobile: string; email: string | null; office: OfficeId; news: boolean; scope: Scope };
export const DAYS: Record<Scope, number> = { full: 90, club: 365 };
export const MINUTES = 10, WAIT = 45;
const TRIES = 5, SENDS = 4;
const cols = "p.id, p.name, p.mobile, p.email, p.office, p.news";
export const mineBy = (q: Q, token: string | undefined) => (token ? one<Mine>(q, `select ${cols}, x.scope from clinic.patient_sessions x join clinic.patients p on p.id = x.patient_id where x.token_hash = $1 and x.until > now()`, [sha(token)]) : Promise.resolve(undefined));
export const mineOfPatient = (q: Q, id: string) => one<Mine>(q, `select ${cols}, 'full' as scope from clinic.patients p where p.id = $1`, [id]);

async function openFor(q: Q, patient: string, scope: Scope, via: "email" | "card") {
  const token = secret();
  await q.query("delete from clinic.patient_sessions where until < now()");
  await q.query("insert into clinic.patient_sessions (token_hash, patient_id, scope, via, until) values ($1, $2, $3, $4, now() + make_interval(days => $5))", [sha(token), patient, scope, via, DAYS[scope]]);
  return token;
}
export const signOutMine = (q: Q, token: string) => q.query("delete from clinic.patient_sessions where token_hash = $1", [sha(token)]);

/* a code by email */
const hashOf = (token: string, code: string) => sha(`${token}:${code}`), fresh = () => String(randomInt(1_000_000)).padStart(6, "0");
const letter = (email: string, code: string) => sendNow(email, `کد ورود: ${code}`, `کد ورود به صفحه‌ی خودتان در مطب ${doctor.name}:\n\n${code}\n\nتا ۱۰ دقیقه کار می‌کند. آن را به هیچ‌کس ندهید؛ مطب هم آن را نمی‌پرسد.\n\nاگر شما نبودید، کاری لازم نیست.`);
/** Sends a code to each address on the records with this mobile. Whoever asked learns only that it was asked for. */
export async function askMyCode(db: Db, mobile: string, token: string) {
  await db.query("delete from clinic.patient_codes where until < now()");
  if (!(await allow(db, `mycode:${mobile}`, 6, 60))) return;
  const all = (await many<{ email: string }>(db, "select distinct email from clinic.patients where mobile = $1 and email is not null limit 3", [mobile])).map((x) => x.email);
  for (const email of all) {
    const code = fresh();
    await db.query("insert into clinic.patient_codes (token_hash, email, mobile, code_hash, until) values ($1, $2, $3, $4, now() + make_interval(mins => $5)) on conflict (token_hash, email) do update set code_hash = excluded.code_hash, mobile = excluded.mobile, tries = 0, sends = clinic.patient_codes.sends + 1, sent_at = now(), until = excluded.until, passed = false where clinic.patient_codes.sends < $6", [sha(token), email, mobile, hashOf(token, code), MINUTES, SENDS]);
    if (!(await one(db, "select 1 from clinic.patient_codes where token_hash = $1 and email = $2 and code_hash = $3", [sha(token), email, hashOf(token, code)]))) continue;
    await letter(email, code);
  }
}
export type Entered = { session: string } | { people: { id: string; name: string }[] };
const wrong = () => new Refused("کد درست نیست، یا مهلتش گذشته است.");
/** Everyone on that mobile and address together. Usually one person; a family sometimes shares both. */
const peopleFor = (q: Q, r: { email: string; mobile: string }) => many<{ id: string; name: string }>(q, "select id, name from clinic.patients where mobile = $1 and email = $2 order by created_at", [r.mobile, r.email]);
export async function passMyCode(db: Db, token: string, given: string): Promise<Entered> {
  const code = latinDigits(given).replace(/\D/g, "");
  // Counted before it is compared, so that many tries at once are still only five.
  const rows = await many<{ email: string; mobile: string; code_hash: string }>(db, `update clinic.patient_codes set tries = tries + 1 where token_hash = $1 and until > now() and not passed and tries < ${TRIES} returning email, mobile, code_hash`, [sha(token)]);
  const row = rows.find((r) => r.code_hash === hashOf(token, code));
  if (!row) throw wrong();
  const people = await peopleFor(db, row);
  if (!people.length) throw wrong();
  if (people.length > 1) { await db.query("update clinic.patient_codes set passed = true where token_hash = $1 and email = $2", [sha(token), row.email]); return { people }; }
  return transaction(db, async (c) => { await c.query("delete from clinic.patient_codes where token_hash = $1", [sha(token)]); return { session: await openFor(c, people[0]!.id, "full", "email") }; });
}
export async function choosable(q: Q, token: string) {
  const row = await one<{ email: string; mobile: string }>(q, "select email, mobile from clinic.patient_codes where token_hash = $1 and passed and until > now()", [sha(token)]);
  return row ? peopleFor(q, row) : [];
}
export async function chooseMine(db: Db, token: string, id: string) {
  if (!isId(id) || !(await choosable(db, token)).some((p) => p.id === id)) throw wrong();
  await db.query("delete from clinic.patient_codes where token_hash = $1", [sha(token)]);
  return openFor(db, id, "full", "email");
}

/* a card in the hand */
export async function enterByCard(db: Db, raw: string, end: string) {
  const card = await cardBy(db, raw), last = latinDigits(end).replace(/\D/g, "");
  const no = new Refused("شماره‌ی کارت یا چهار رقم آخر موبایل درست نیست.");
  if (!card) throw no;
  // Four digits are few, so each card is tried only a handful of times, from wherever.
  if (!(await allow(db, `mycard:${card.id}`, 6, 60))) throw new Refused("تلاش‌های زیادی انجام شد. یک ساعت بعد دوباره امتحان کنید.");
  if (card.state !== "active" || !card.patient_id || last.length !== 4 || !card.mobile?.endsWith(last)) throw no;
  await giveBack(db, `mycard:${card.id}`);
  return openFor(db, card.patient_id, "club", "card");
}

/* what they see */
export type Coming = { id: string; office: OfficeId; day: string; clock: string | null; status: "new" | "confirmed" };
export const comingOf = (q: Q, patient: string, day = today()) => many<Coming>(q, "select id, office, day, clock, status from clinic.visits where patient_id = $1 and status in ('new', 'confirmed') and day >= $2 order by day, clock nulls last limit 3", [patient, day]);
export type Receipt = { day: string; office: OfficeId; billed: number; paid: number; credit: number; items: string[] };
/** One line for each day something was billed or paid. */
export const receiptsOf = (q: Q, patient: string) => many<Receipt>(q, `select day, office, coalesce(sum(toman) filter (where t = 'c'), 0)::bigint as billed, coalesce(sum(toman) filter (where t = 'p'), 0)::bigint as paid, coalesce(sum(toman) filter (where t = 'k'), 0)::bigint as credit, coalesce(array_agg(label) filter (where label is not null), '{}') as items
  from (select day, office, toman, 'c' as t, label from clinic.charges where patient_id = $1 and void_at is null union all select day, office, toman, case when method = 'credit' then 'k' else 'p' end, null from clinic.payments where patient_id = $1 and void_at is null) x group by day, office order by day desc limit 60`, [patient]);

/** They want their record gone, or put right. Someone at the clinic answers; a medical record is not erased by a button. */
export async function askErase(db: Db, m: Mine) {
  if (await one(db, "select 1 from clinic.messages where patient_id = $1 and channel = 'page' and status = 'open' and body like 'درخواست حذف%'", [m.id])) return;
  const row = await one<{ id: string }>(db, "insert into clinic.messages (office, channel, who, body, need, patient_id) values ($1, 'page', $2, 'درخواست حذف اطلاعات از صفحه‌ی خودش. با او تماس بگیرید و نتیجه را بگویید.', 'doctor', $3) returning id", [m.office, m.name, m.id]);
  await tellMessage(db, row!.id);
}
