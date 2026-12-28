/** The patient's own page: what was used, when to come back, and how to say that something is wrong. */
import { randomBytes } from "node:crypto";
import type { OfficeId } from "@/content/practice";
import { priceGroups } from "@/content/price-list";
import { emergency, signs, type Sign } from "@/content/signs";
import { bySlug, type CareId } from "@/content/treatments";
import { doctorOnly, mayOpen, needClinical, patientScope } from "./access";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { tellDoctor, tellQuestion } from "./mail";
import { Refused } from "./refused";
import { log, sha, type Staff } from "./staff";

const DAYS = 365;
/** Makes a new private link and ends the one before it. The link itself is never stored, only its fingerprint. */
export async function makePass(db: Db, s: Staff, patient: string) {
  needClinical();
  await mayOpen(db, s, patient);
  if (s.role === "admin") throw new Refused("این کار با شما نیست.");
  const token = randomBytes(24).toString("base64url");
  await transaction(db, async (c) => {
    await c.query("update clinic.passes set revoked_at = now() where patient_id = $1 and revoked_at is null", [patient]);
    await c.query("insert into clinic.passes (patient_id, token_hash, until, created_by) values ($1, $2, now() + make_interval(days => $3), $4)", [patient, sha(token), DAYS, s.id]);
    await log(c, s.id, "pass.make", { patient });
  });
  return token;
}
export async function endPass(db: Db, s: Staff, patient: string) {
  await mayOpen(db, s, patient);
  await db.query("update clinic.passes set revoked_at = now() where patient_id = $1 and revoked_at is null", [patient]);
  await db.query("delete from clinic.patient_sessions where patient_id = $1", [patient]);
  await db.query("update clinic.pushes set ended_at = now(), why = 'off' where patient_id = $1 and ended_at is null", [patient]);
  await log(db, s.id, "pass.end", { patient });
}
export const passOf = (q: Q, patient: string) => one<{ created_at: Date; until: Date }>(q, "select created_at, until from clinic.passes where patient_id = $1 and revoked_at is null and until > now()", [patient]);
export const holder = (q: Q, token: string) =>
  /^[A-Za-z0-9_-]{32}$/.test(token) ? one<{ id: string; name: string }>(q, "select p.id, p.name from clinic.passes x join clinic.patients p on p.id = x.patient_id where x.token_hash = $1 and x.revoked_at is null and x.until > now()", [sha(token)]) : Promise.resolve(undefined);

/** The aftercare that goes with an item of the price list. */
export function careFor(item: string): CareId | null {
  const slug = priceGroups.flatMap((g) => g.items).find((i) => i.id === item)?.for?.[0];
  return (slug && bySlug(slug)?.care) || null;
}
export const isFiller = (item: string) => item.startsWith("filler-") || item === "hair-filler";

export { emergency, signs, type Sign } from "@/content/signs";

export type Checkin = { id: string; patient_id: string; name: string; mobile: string; feeling: "fine" | "question" | "warning"; signs: Sign[]; body: string | null; at: Date };
export async function checkIn(db: Db, patient: string, feeling: string, marked: readonly string[], body: string) {
  const found = marked.filter((x): x is Sign => x in signs);
  const how = found.length ? "warning" : feeling === "question" || body.trim() ? "question" : "fine";
  const row = await transaction(db, async (c) => {
    const k = (await one<{ id: string; office: OfficeId }>(c, "with k as (insert into clinic.checkins (patient_id, feeling, signs, body) values ($1, $2, $3, $4) returning id, patient_id) select k.id, p.office from k join clinic.patients p on p.id = k.patient_id", [patient, how, found, body.trim().slice(0, 1000) || null]))!;
    if (how === "warning") await tellDoctor(c, { about: `checkin:${k.id}`, office: k.office, href: `/clinic/patients/${patient}` });
    else if (how === "question") await tellQuestion(c, k.id, k.office, patient);
    return k;
  });
  return { how, urgent: found.some((x) => emergency.includes(x)), id: row.id } as const;
}
/** What patients reported and nobody has answered, from patients this person may see. */
export const unseen = (q: Q, s: Staff) => many<Checkin>(q, `select c.id, c.patient_id, p.name, p.mobile, c.feeling, c.signs, c.body, c.at from clinic.checkins c join clinic.patients p on p.id = c.patient_id where c.seen_at is null and c.feeling <> 'fine' and $1::text[] is not null and ${patientScope(s, 1)} order by c.feeling = 'warning' desc, c.at limit 50`, [s.offices]);
export const checkinsOf = (q: Q, patient: string) => many<Checkin & { seen_at: Date | null }>(q, "select c.id, c.patient_id, '' as name, '' as mobile, c.feeling, c.signs, c.body, c.at, c.seen_at from clinic.checkins c where c.patient_id = $1 order by c.at desc limit 50", [patient]);
export async function markSeen(db: Db, s: Staff, id: string) {
  const row = isId(id) ? await one<{ feeling: string; patient_id: string }>(db, "select feeling, patient_id from clinic.checkins where id = $1", [id]) : undefined;
  if (!row) throw new Refused("پیدا نشد.");
  await mayOpen(db, s, row.patient_id);
  if (row.feeling === "warning") doctorOnly(s);
  await db.query("update clinic.checkins set seen_at = now(), seen_by = $2 where id = $1", [id, s.id]);
  await log(db, s.id, "checkin.seen", { patient: row.patient_id });
}

/* asked before a visit, so the visit itself can start with the answers */
export const intakeQuestions = {
  pregnant: "باردار یا شیرده هستید؟",
  thinner: "داروی رقیق‌کننده‌ی خون یا آسپرین مصرف می‌کنید؟",
  allergy: "به دارو، بی‌حسی یا چیز دیگری حساسیت دارید؟",
  before: "قبلاً فیلر، بوتاکس یا تزریق دیگری داشته‌اید؟",
  infection: "الان روی صورتتان عفونت یا تبخال فعال دارید؟",
  illness: "بیماری یا داروی همیشگی دارید؟",
} as const;
export type Intake = { yes: string[]; note: string | null };
export const intakeOf = (q: Q, patient: string) => one<{ answers: Intake; at: Date }>(q, "select answers, at from clinic.intakes where patient_id = $1 order by at desc limit 1", [patient]);
/** Asked once before each visit: when one is coming, and nothing was answered in the last month. */
export const wantsIntake = async (q: Q, patient: string) =>
  Boolean(await one(q, "select 1 from clinic.visits where patient_id = $1 and status in ('new', 'confirmed') and day >= (now() at time zone 'Asia/Tehran')::date and not exists (select 1 from clinic.intakes where patient_id = $1 and at > now() - interval '30 days') limit 1", [patient]));
export async function saveIntake(db: Db, patient: string, answers: Record<string, string>, note: string) {
  const keys = Object.keys(intakeQuestions);
  if (keys.some((k) => answers[k] !== "yes" && answers[k] !== "no")) throw new Refused("به همه‌ی پرسش‌ها جواب بدهید.");
  await db.query("insert into clinic.intakes (patient_id, answers) values ($1, $2)", [patient, JSON.stringify({ yes: keys.filter((k) => answers[k] === "yes"), note: note.trim().slice(0, 600) || null } satisfies Intake)]);
}
