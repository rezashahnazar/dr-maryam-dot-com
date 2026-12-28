/** Paying a bill in parts: an agreement with amounts and dates. What was paid covers the earliest part first. */
import { offices, type OfficeId } from "@/content/practice";
import { mayOpen, mayWorkAt, patientScope } from "./access";
import { hold, isDay, owedBy, whole } from "./books";
import { addPersianMonths, faDigits, longDay, today } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { mailOn } from "./mail";
import { crossOut } from "./patients";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

export type Promise_ = { due: string; toman: number };
export type Part = Promise_ & { left: number; late: boolean };
export type Agreement = { id: string; patient_id: string; name: string; mobile: string; email: string | null; visit_id: string | null; office: OfficeId; toman: number; note: string | null; at: Date; paid: number; left: number; parts: Part[]; asked: Date | null };
type Row = Omit<Agreement, "parts" | "left"> & { parts: Promise_[]; owed: number };
const COLS = `select a.id, a.patient_id, p.name, p.mobile, p.email, a.visit_id, a.office, a.toman, a.note, a.at, a.parts,
    coalesce((select sum(m.agreed) from clinic.payments m where m.agreement_id = a.id and m.void_at is null), 0)::bigint as paid,
    (coalesce((select sum(toman) from clinic.charges c where c.patient_id = a.patient_id and c.void_at is null), 0) - coalesce((select sum(toman) from clinic.payments m where m.patient_id = a.patient_id and m.void_at is null), 0))::bigint as owed,
    (select max(u.at) from clinic.audit u where u.patient_id = a.patient_id and u.action = 'money.asked') as asked
  from clinic.agreements a join clinic.patients p on p.id = a.patient_id where a.void_at is null`;
/** Which parts are still to be paid. A bill that became smaller makes the last parts smaller. */
function read(r: Row, now: string): Agreement {
  const left = Math.max(0, Math.min(r.toman - r.paid, Math.max(0, r.owed)));
  let gone = r.toman - left;
  const parts = r.parts.map((x) => { const paid = Math.min(x.toman, Math.max(0, gone)); gone -= paid; return { ...x, left: x.toman - paid, late: x.toman > paid && x.due < now }; });
  const { owed: _, ...rest } = r;
  return { ...rest, left, parts };
}
/** The agreement that still has something to pay, or nothing. */
export async function agreementOf(q: Q, patient: string, now = today()) {
  const all = (await many<Row>(q, `${COLS} and a.patient_id = $1 order by a.at desc`, [patient])).map((r) => read(r, now));
  return all.find((a) => a.left > 0) ?? null;
}
export const agreements = async (q: Q, s: Staff, now = today()) => (await many<Row>(q, `${COLS} and a.office = any($1) and ${patientScope(s, 1)} order by a.at`, [s.offices])).map((r) => read(r, now)).filter((a) => a.left > 0)
  .sort((a, b) => (nextOf(a).due < nextOf(b).due ? -1 : 1));
export const nextOf = (a: Agreement) => a.parts.find((p) => p.left > 0) ?? a.parts.at(-1)!;
/** What should have been paid by today. */
export const dueNow = (a: Agreement, now = today()) => a.parts.filter((p) => p.due <= now).reduce((n, p) => n + p.left, 0);

/** Equal parts, a Persian month apart, in round thousands. What does not divide goes into the first. */
export function evenParts(toman: number, n: number, first: string): Promise_[] {
  const each = Math.floor(toman / n / 1000) * 1000;
  return Array.from({ length: n }, (_, i) => ({ due: addPersianMonths(first, i), toman: i ? each : toman - each * (n - 1) }));
}
export async function agree(db: Db, s: Staff, x: { patient: string; visit: string | null; office: string; parts: Promise_[]; note?: string }) {
  await mayOpen(db, s, x.patient);
  mayWorkAt(s, x.office);
  const parts = x.parts.map((p) => ({ due: p.due, toman: whole(p.toman) })).sort((a, b) => (a.due < b.due ? -1 : 1)), sum = parts.reduce((n, p) => n + p.toman, 0);
  if (parts.length < 1 || parts.length > 24 || parts.some((p) => p.toman <= 0 || !isDay(p.due) || p.due < today())) throw new Refused("مبلغ و تاریخ هر قسط را وارد کنید. تاریخ گذشته نباشد.");
  if (new Set(parts.map((p) => p.due)).size !== parts.length) throw new Refused("دو قسط در یک روز است.");
  return transaction(db, async (c) => {
    await hold.patient(c, x.patient);
    if (await agreementOf(c, x.patient)) throw new Refused("یک قرار قسط باز دارد. اول آن را ببندید.");
    const owed = await owedBy(c, x.patient);
    if (sum > owed) throw new Refused(owed > 0 ? `مانده‌ی او ${owed.toLocaleString("fa-IR")} تومان است و جمع قسط‌ها بیشتر شده.` : "مانده‌ای ندارد که قسط شود.");
    const { id } = (await one<{ id: string }>(c, "insert into clinic.agreements (patient_id, visit_id, office, toman, parts, note, staff_id) values ($1, $2, $3, $4, $5, $6, $7) returning id", [x.patient, isId(x.visit) ? x.visit : null, x.office, sum, JSON.stringify(parts), x.note?.trim().slice(0, 200) || null, s.id]))!;
    await log(c, s.id, "agreement.add", { patient: x.patient, detail: { toman: sum, parts: parts.length } });
    return id;
  });
}
/** The agreement ends; what was paid stays paid, and what is left is an ordinary debt again. */
export async function endAgreement(db: Db, s: Staff, id: string, why: string) {
  const a = isId(id) ? await one<{ patient_id: string; office: string }>(db, "select patient_id, office from clinic.agreements where id = $1 and void_at is null", [id]) : undefined;
  if (!a) throw new Refused("پیدا نشد.");
  await mayOpen(db, s, a.patient_id);
  mayWorkAt(s, a.office);
  if (why.trim().length < 3) throw new Refused("دلیل را بنویسید.");
  await transaction(db, (c) => crossOut(c, "agreements", s, id, why));
}

/* asking for it, politely */
/** The words of a reminder. They say how much and how, and never for what. A person reads them, changes them and sends them. */
export function reminder(x: { name: string; office: OfficeId; toman: number; due?: string | null; late?: boolean }) {
  const o = offices[x.office], sum = `${x.toman.toLocaleString("fa-IR")} تومان`;
  return `سلام ${x.name}، وقت بخیر.\n${x.due ? (x.late ? `قسط ${longDay(x.due)} شما به مبلغ ${sum} هنوز ثبت نشده است.` : `یادآوری می‌کنیم که قسط بعدی شما به مبلغ ${sum}، ${longDay(x.due)} است.`) : `از مراجعه‌ی شما ${sum} مانده است.`}\nهر وقت برایتان ممکن بود پرداخت کنید. اگر پرداخت کرده‌اید یا زمان دیگری می‌خواهید، به ما خبر بدهید: ${o.phone}\nمطب ${o.name}`;
}
/** Writes down that someone was reminded, and sends the words by email if that was asked for. */
export async function remindOf(db: Db, s: Staff, patient: string, how: "sms" | "copy" | "mail", words: string) {
  await mayOpen(db, s, patient);
  const text = words.trim().slice(0, 1200);
  if (how === "mail") {
    const p = await one<{ email: string | null }>(db, "select email from clinic.patients where id = $1", [patient]);
    if (!p?.email) throw new Refused("ایمیلی در پرونده نیست.");
    if (!mailOn()) throw new Refused("ایمیل از اینجا فرستاده نمی‌شود.");
    if (text.length < 20) throw new Refused("متن کوتاه است.");
    if (await one(db, "select 1 from clinic.audit where patient_id = $1 and action = 'money.asked' and detail ->> 'how' = 'mail' and at > now() - interval '3 days'", [patient])) throw new Refused("در سه روز گذشته یک ایمیل یادآوری گرفته است.");
    await db.query("insert into clinic.outbox (kind, email, subject, body) values ('remind', $1, 'یادآوری از مطب', $2)", [p.email, text]);
  }
  await log(db, s.id, "money.asked", { patient, detail: { how } });
}
export const daysText = (n: number) => `${faDigits(n)} روز`;
