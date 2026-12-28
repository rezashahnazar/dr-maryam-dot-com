/** Whose patient is it. One record serves both offices, and each person opens only what their work needs. */
import { isId, one, type Q } from "./db";
import { clinicalOn } from "./mode";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

export const sees = {
  /** Notes, photos, consent, the brief: the doctor. */
  record: (s: Staff) => s.role === "doctor" && clinicalOn(),
  /** What was done, for payment and aftercare. */
  treatments: (s: Staff) => s.role !== "admin" && clinicalOn(),
  money: (_: Staff) => true,
};

/** Patients a person can find. $n is the position of their offices in the query's values. */
export const patientScope = (s: Staff, n: number) =>
  s.role === "doctor" ? "true" : `(p.office = any($${n}) or exists (select 1 from clinic.visits v where v.patient_id = p.id and v.office = any($${n})))`;

const REASON_MINUTES = 60;
/** The system administrator opens a record only after giving a reason, which the doctor reads in the log. */
export const hasReason = async (q: Q, s: Staff, patient: string) =>
  Boolean(await one(q, "select 1 from clinic.audit where staff_id = $1 and patient_id = $2 and action = 'patient.reason' and at > now() - make_interval(mins => $3)", [s.id, patient, REASON_MINUTES]));
export async function giveReason(q: Q, s: Staff, patient: string, reason: string) {
  if (!isId(patient) || reason.trim().length < 8) throw new Refused("دلیل را کامل‌تر بنویسید.");
  await log(q, s.id, "patient.reason", { patient, detail: { reason: reason.trim().slice(0, 300) } });
}

/** Throws unless this person may work with this patient. Every write goes through here. */
export async function mayOpen(q: Q, s: Staff, patient: string) {
  if (!isId(patient)) throw new Refused("پرونده پیدا نشد.");
  const row = await one<{ ok: boolean }>(q, `select ${patientScope(s, 2)} as ok from clinic.patients p where p.id = $1 and $2::text[] is not null`, [patient, s.offices]);
  if (!row?.ok) throw new Refused("پرونده پیدا نشد.");
  if (s.role === "admin" && !(await hasReason(q, s, patient))) throw new Refused("برای این کار باید دلیل باز کردن پرونده ثبت شده باشد.");
}
export const mayWorkAt = (s: Staff, office: string) => {
  if (!s.offices.includes(office as Staff["offices"][number])) throw new Refused("شما به این مطب دسترسی ندارید.");
};
export const doctorOnly = (s: Staff) => {
  if (s.role !== "doctor") throw new Refused("این کار با پزشک است.");
};
export const needClinical = () => {
  if (!clinicalOn()) throw new Refused("پرونده‌ی پزشکی هنوز روشن نشده است.");
};
