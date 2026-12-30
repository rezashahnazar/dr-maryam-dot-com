import type { OfficeId } from "@/content/practice";
import { doctorOnly, mayOpen, mayWorkAt, needClinical, patientScope } from "./access";
import { faDigits, latinDigits } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { isNumber } from "./cardno";
import { withdrawAll } from "./gallery";
import { sameId } from "./ids";
import { normalMobile, readEmail, tidyName, validName } from "./input";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

export type Patient = { id: string; name: string; mobile: string; email: string | null; birth_year: number | null; office: OfficeId; link: string | null; created_at: Date; news?: boolean };
export type Found = Patient & { last: string | null; next: string | null; visits: number };

/** Finds people by part of a name, or the end of a number. Without words, the most recent ones. */
export async function findPatients(q: Q, s: Staff, words: string, limit = 40): Promise<Found[]> {
  const digits = latinDigits(words).replace(/\D/g, "");
  const name = tidyName(words).replace(/[%_\\]/g, "");
  // Whoever knows the whole number may find that person, wherever they were first seen.
  const whole = normalMobile(words);
  const card = !whole && isNumber(digits) ? digits : null;
  const where = whole ? "p.mobile = $1" : card ? "(p.mobile like '%' || $1 or p.id in (select k.patient_id from clinic.cards k where k.number = $1 and k.state = 'active'))" : digits.length >= 4 ? "p.mobile like '%' || $1" : "replace(replace(p.name, ' ', ''), E'\\u200c', '') ilike '%' || replace(replace($1, ' ', ''), E'\\u200c', '') || '%'";
  return many<Found>(q, `select p.id, p.name, p.mobile, p.email, p.birth_year, p.office, p.created_at, null as link,
      (select max(day) from clinic.visits v where v.patient_id = p.id and v.status = 'done') as last,
      (select min(day) from clinic.visits v where v.patient_id = p.id and v.status = 'confirmed') as next,
      (select count(*)::int from clinic.visits v where v.patient_id = p.id and v.status = 'done') as visits
    from clinic.patients p where ${where} and ($2::text[] is not null) and ${whole ? "true" : patientScope(s, 2)}
    order by greatest(p.updated_at, (select max(v.updated_at) from clinic.visits v where v.patient_id = p.id)) desc nulls last limit $3`, [whole ?? card ?? (digits.length >= 4 ? digits : name), s.offices, limit]);
}

export const patientOf = (q: Q, id: string) =>
  one<Patient>(q, "select p.id, p.name, p.mobile, p.email, p.birth_year, p.office, l.title as link, p.created_at, p.news from clinic.patients p left join clinic.links l on l.id = p.link_id where p.id = $1", [id]);

export type Details = { name: string; mobile: string; birth_year: number | null; email?: string | null };
export function readDetails(name: string, mobile: string, year: string, email = ""): Details {
  const n = tidyName(name), m = normalMobile(mobile), y = year.trim() ? Number(latinDigits(year)) : null;
  if (!validName(n)) throw new Refused("نام و نام خانوادگی را کامل بنویسید.");
  if (!m) throw new Refused("شماره‌ی موبایل درست نیست.");
  if (y !== null && !(Number.isInteger(y) && y >= 1290 && y <= 1420)) throw new Refused("سال تولد را چهاررقمی بنویسید.");
  const e = email.trim() ? readEmail(email) : null;
  if (email.trim() && !e) throw new Refused("نشانی ایمیل درست نیست.");
  return { name: n, mobile: m, birth_year: y, email: e };
}
/** Opens a record. If that id was given to someone since renamed, this is a different person and gets a new one. */
export async function openRecord(q: Q, d: { name: string; mobile: string; office: string; birth_year?: number | null; email?: string | null; link?: string | null; by: string }) {
  const row = await one<{ id: string }>(q, "insert into clinic.patients (id, name, mobile, birth_year, office, created_by, email, link_id) values (case when exists (select 1 from clinic.patients where id = $8::uuid) then gen_random_uuid() else $8::uuid end, $1, $2, $3, $4, $5, $6, $7) returning id",
    [d.name, d.mobile, d.birth_year ?? null, d.office, d.by, d.email ?? null, d.link ?? null, sameId("patient", d.mobile, d.name)]);
  return row!.id;
}
export async function addPatient(db: Db, s: Staff, office: string, d: Details) {
  mayWorkAt(s, office);
  const same = await one<{ id: string }>(db, "select id from clinic.patients where mobile = $1 and name = $2", [d.mobile, d.name]);
  if (same) return same.id;
  const id = await openRecord(db, { ...d, office, by: s.id });
  await log(db, s.id, "patient.add", { patient: id });
  return id;
}
export async function editPatient(db: Db, s: Staff, id: string, d: Details) {
  await mayOpen(db, s, id);
  const old = await patientOf(db, id);
  await db.query("update clinic.patients set name = $2, mobile = $3, birth_year = $4, email = $5, updated_at = now() where id = $1", [id, d.name, d.mobile, d.birth_year, d.email ?? null]);
  // Their own page was opened with the old number and address together, so it closes with either of them.
  if (old && (old.mobile !== d.mobile || (old.email ?? null) !== (d.email ?? null))) await db.query("delete from clinic.patient_sessions where patient_id = $1", [id]);
  await log(db, s.id, "patient.edit", { patient: id, detail: { from: { name: old?.name, mobile: old?.mobile, email: old?.email } } });
}

/* notes and warnings: written once, crossed out if wrong */
export type Note = { id: string; kind: "note" | "warning"; body: string; at: Date; by: string | null; visit_id: string | null; void_at: Date | null; void_why: string | null };
export const notesOf = (q: Q, patient: string) =>
  many<Note>(q, "select n.id, n.kind, n.body, n.at, s.name as by, n.visit_id, n.void_at, n.void_why from clinic.notes n left join clinic.staff s on s.id = n.staff_id where n.patient_id = $1 order by n.at desc", [patient]);
/** Allergies and the like. Everyone who treats or receives the patient sees these. */
export const warningsOf = (q: Q, patient: string) =>
  many<{ id: string; body: string }>(q, "select id, body from clinic.notes where patient_id = $1 and kind = 'warning' and void_at is null order by at", [patient]);
export async function addNote(db: Db, s: Staff, patient: string, kind: "note" | "warning", body: string, visit: string | null = null, id?: string) {
  needClinical();
  await mayOpen(db, s, patient);
  if (kind === "note") doctorOnly(s);
  if (s.role === "admin") throw new Refused("این کار با شما نیست.");
  const text = body.trim();
  if (!text) throw new Refused("متن خالی است.");
  await db.query("insert into clinic.notes (id, patient_id, visit_id, kind, body, staff_id) values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6) on conflict (id) do nothing", [id ?? null, patient, isId(visit) ? visit : null, kind, text.slice(0, 8000), s.id]);
}

/** Crosses out one row of an append-only table. The row stays readable. */
export async function crossOut(q: Q, table: "notes" | "treatments" | "charges" | "payments" | "expenses" | "stock_moves" | "transfers" | "agreements" | "matches", s: Staff, id: string, why: string) {
  if (!isId(id)) throw new Refused("پیدا نشد.");
  const row = await one<{ patient_id?: string }>(q, `update clinic.${table} set void_at = now(), void_by = $2, void_why = $3 where id = $1 and void_at is null returning *`, [id, s.id, why.trim().slice(0, 300) || null]);
  if (!row) throw new Refused("این مورد قبلاً خط خورده است.");
  await log(q, s.id, `${table}.void`, { patient: row.patient_id, detail: { id, why: why.trim().slice(0, 300) } });
  return row;
}
export async function voidNote(db: Db, s: Staff, id: string, why: string) {
  needClinical();
  doctorOnly(s);
  await transaction(db, (c) => crossOut(c, "notes", s, id, why));
}

/* consent */
export type ConsentKind = "care" | "teaching" | "publication";
export const consentName: Record<ConsentKind, string> = { care: "درمان و عکس پرونده", teaching: "آموزش", publication: "انتشار" };
export const consentsOf = (q: Q, patient: string) =>
  many<{ kind: ConsentKind; given: boolean; at: Date; by: string | null }>(q, "select distinct on (c.kind) c.kind, c.given, c.at, s.name as by from clinic.consents c left join clinic.staff s on s.id = c.staff_id where c.patient_id = $1 order by c.kind, c.at desc", [patient]);
export async function setConsent(db: Db, s: Staff, patient: string, kind: string, given: boolean) {
  needClinical();
  await mayOpen(db, s, patient);
  if (s.role === "admin" || !(kind in consentName)) throw new Refused("این کار با شما نیست.");
  await db.query("insert into clinic.consents (patient_id, kind, given, staff_id) values ($1, $2, $3, $4)", [patient, kind, given, s.id]);
  // Taking back consent to publish takes the pictures off the site at the same moment.
  if (kind === "publication" && !given) await withdrawAll(db, patient);
  await log(db, s.id, given ? "consent.given" : "consent.withdrawn", { patient, detail: { kind } });
}

export const ageText = (year: number | null, now: string) => (year ? `${faDigits(Number(latinDigits(now).slice(0, 4)) - year)} ساله` : "");
