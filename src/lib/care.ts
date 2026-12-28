/** One entry for a treatment updates the record, the shelf, the bill and the next visit together. */
import type { OfficeId } from "@/content/practice";
import { doctorOnly, mayOpen, mayWorkAt, needClinical } from "./access";
import { addDays, today } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { planFollowups } from "./followups";
import { crossOut } from "./patients";
import { isItem, itemName, priceOf } from "./pricebook";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";
import { batchOf } from "./stock";

/** Places a treatment can be recorded for. */
export const areas = ["پیشانی", "خط اخم", "دور چشم", "زیر چشم", "بینی", "گونه", "خط خنده", "لب", "خط ماریونت", "چانه", "خط فک", "غبغب", "گردن", "زیر بغل", "کف دست", "پوست سر", "کل صورت", "بدن"] as const;
export type Area = { area: string; amount: number | null };
export type Point = { x: number; y: number; amount: number | null };
export type Treatment = {
  id: string; patient_id: string; office: OfficeId; day: string; item: string; name: string; amount: number | null; unit: string | null; areas: Area[]; points: Point[]; photo_id: string | null; note: string | null;
  batch_id: string | null; product: string | null; lot: string | null; expires: string | null; code: string | null; by: string | null; void_at: Date | null; void_why: string | null; toman: number | null;
};
export const treatmentsOf = async (q: Q, patient: string) =>
  (await many<Omit<Treatment, "name">>(q, `select t.id, t.patient_id, t.office, t.day, t.item, t.amount, t.unit, t.areas, t.points, t.photo_id, t.note, t.batch_id, p.name as product, b.lot, b.expires, b.code, s.name as by, t.void_at, t.void_why,
      (select sum(c.toman)::bigint from clinic.charges c where c.treatment_id = t.id and c.void_at is null) as toman
    from clinic.treatments t left join clinic.batches b on b.id = t.batch_id left join clinic.products p on p.id = b.product_id left join clinic.staff s on s.id = t.staff_id
    where t.patient_id = $1 order by t.day desc, t.at desc`, [patient])).map((t) => ({ ...t, name: itemName(t.item) }));

export type Rule = { item: string; review_days: number | null; repeat_days: number | null; check_days: number[] };
export const rules = (q: Q) => many<Rule>(q, "select item, review_days, repeat_days, check_days from clinic.rules");

export type NewTreatment = {
  id?: string; patient: string; visit: string | null; office: string; item: string; batch: string | null; amount: number | null; unit: string | null; areas: Area[]; photo: string | null; points: Point[]; note: string;
  toman: number | null; review: number | null; repeat: number | null;
  /** Days after which to ask how the patient is. */
  checks?: number[];
};
export async function recordTreatment(db: Db, s: Staff, t: NewTreatment, now = today()) {
  needClinical();
  doctorOnly(s);
  await mayOpen(db, s, t.patient);
  mayWorkAt(s, t.office);
  if (!isItem(t.item)) throw new Refused("درمان را انتخاب کنید.");
  const places = t.areas.filter((a) => (areas as readonly string[]).includes(a.area)).slice(0, 20);
  const points = t.points.filter((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1).slice(0, 80);
  const days = (n: number | null) => (n !== null && Number.isInteger(n) && n > 0 && n <= 1000 ? n : null);
  const review = days(t.review), repeat = days(t.repeat);

  return transaction(db, async (c) => {
    // Two entries for the last of a vial wait for each other.
    if (t.batch && isId(t.batch)) await c.query("select 1 from clinic.batches where id = $1 for update", [t.batch]);
    const batch = t.batch ? await batchOf(c, t.batch) : undefined;
    if (t.batch) {
      if (!batch || batch.office !== t.office) throw new Refused("این سری در این مطب نیست.");
      if (batch.expires < now) throw new Refused("تاریخ این سری گذشته است.");
      if (!t.amount) throw new Refused("مقدار مصرف را وارد کنید.");
      if (t.amount > batch.left) throw new Refused("مقدار از موجودی این سری بیشتر است.");
    }
    if (t.photo && !(await one(c, "select 1 from clinic.photos where id = $1 and patient_id = $2", [isId(t.photo) ? t.photo : null, t.patient]))) throw new Refused("عکس پیدا نشد.");
    const { id } = (await one<{ id: string }>(c, `insert into clinic.treatments (id, patient_id, visit_id, office, day, item, batch_id, amount, unit, areas, photo_id, points, note, staff_id)
      values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) returning id`,
      [t.id ?? null, t.patient, isId(t.visit) ? t.visit : null, t.office, now, t.item, batch?.id ?? null, t.amount, batch?.unit ?? t.unit?.slice(0, 20) ?? null, JSON.stringify(places), t.photo, JSON.stringify(points), t.note.trim().slice(0, 2000) || null, s.id]))!;
    if (batch) await c.query("insert into clinic.stock_moves (batch_id, kind, qty, treatment_id, staff_id) values ($1, 'use', $2, $3, $4)", [batch.id, -t.amount!, id, s.id]);
    if (t.toman) await c.query("insert into clinic.charges (patient_id, visit_id, treatment_id, office, day, label, toman, staff_id) values ($1, $2, $3, $4, $5, $6, $7, $8)", [t.patient, isId(t.visit) ? t.visit : null, id, t.office, now, itemName(t.item), t.toman, s.id]);
    for (const [kind, n] of [["review", review], ["repeat", repeat]] as const) {
      if (!n) continue;
      // A new date for the same treatment replaces the one that was waiting.
      await c.query("update clinic.returns r set status = 'done', closed_by = $3, closed_at = now() from clinic.treatments x where r.treatment_id = x.id and r.patient_id = $1 and x.item = $2 and r.kind = $4 and r.status = 'open'", [t.patient, t.item, s.id, kind]);
      await c.query("insert into clinic.returns (patient_id, treatment_id, office, kind, due, created_by) values ($1, $2, $3, $4, $5, $6)", [t.patient, id, t.office, kind, addDays(now, n), s.id]);
    }
    await c.query("insert into clinic.rules (item, review_days, repeat_days, check_days) values ($1, $2, $3, $4) on conflict (item) do update set review_days = excluded.review_days, repeat_days = excluded.repeat_days, check_days = excluded.check_days", [t.item, review, repeat, t.checks ?? []]);
    if (t.checks?.length) await planFollowups(c, { patient: t.patient, treatment: id, office: t.office, day: now, days: t.checks });
    await log(c, s.id, "treatment.add", { patient: t.patient, detail: { item: t.item } });
    return id;
  });
}

/** Crosses out a treatment with everything it caused: the stock goes back, the bill and the return dates go. */
export async function voidTreatment(db: Db, s: Staff, id: string, why: string) {
  needClinical();
  doctorOnly(s);
  if (why.trim().length < 3) throw new Refused("دلیل را بنویسید.");
  await transaction(db, async (c) => {
    await crossOut(c, "treatments", s, id, why);
    await c.query("update clinic.stock_moves set void_at = now(), void_by = $2, void_why = $3 where treatment_id = $1 and void_at is null", [id, s.id, why.trim()]);
    await c.query("update clinic.charges set void_at = now(), void_by = $2, void_why = $3 where treatment_id = $1 and void_at is null", [id, s.id, why.trim()]);
    await c.query("update clinic.returns set status = 'dropped', closed_by = $2, closed_at = now() where treatment_id = $1 and status = 'open'", [id, s.id]);
    // The dates this entry had replaced are waiting again.
    await c.query("update clinic.returns r set status = 'open', closed_by = null, closed_at = null from clinic.treatments t where t.id = $1 and r.patient_id = t.patient_id and r.status = 'done' and r.closed_at = t.at and r.treatment_id <> t.id and not exists (select 1 from clinic.returns o join clinic.treatments y on y.id = o.treatment_id where o.patient_id = r.patient_id and o.kind = r.kind and o.status = 'open' and y.item = t.item)", [id]);
    await c.query("update clinic.followups set status = 'dropped' where treatment_id = $1 and status in ('open', 'sent')", [id]);
  });
}
export const suggestedPrice = (q: Q, item: string, office: OfficeId) => priceOf(q, item, office);

/* coming back */
export type Return = { id: string; patient_id: string; name: string; mobile: string; office: OfficeId; kind: "review" | "repeat" | "call"; due: string; note: string | null; item: string | null; booked: string | null; status: "open" | "done" | "dropped" };
export const returnKind: Record<Return["kind"], string> = { review: "بررسی", repeat: "تکرار درمان", call: "تماس" };
const returnCols = `r.id, r.patient_id, p.name, p.mobile, r.office, r.kind, r.due, r.note, r.status, t.item,
  (select min(v.day) from clinic.visits v where v.patient_id = r.patient_id and v.status in ('confirmed', 'new') and v.day >= $1::date) as booked`;
const returnFrom = "from clinic.returns r join clinic.patients p on p.id = r.patient_id left join clinic.treatments t on t.id = r.treatment_id";
/** Who should be coming back by a day. */
export const returnsDue = (q: Q, offices: readonly OfficeId[], until: string, now = today()) =>
  many<Return>(q, `select ${returnCols} ${returnFrom} where r.status = 'open' and r.office = any($2) and r.due <= $3 order by r.due, p.name limit 300`, [now, offices, until]);
export const returnsOf = (q: Q, patient: string, now = today()) =>
  many<Return>(q, `select ${returnCols} ${returnFrom} where r.patient_id = $2 and r.status = 'open' order by r.due`, [now, patient]);
export async function addReturn(db: Db, s: Staff, patient: string, office: string, due: string, note: string) {
  await mayOpen(db, s, patient);
  mayWorkAt(s, office);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || due < today()) throw new Refused("روز پیگیری را درست وارد کنید.");
  await db.query("insert into clinic.returns (patient_id, office, kind, due, note, created_by) values ($1, $2, 'call', $3, $4, $5)", [patient, office, due, note.trim().slice(0, 300) || null, s.id]);
}
export async function closeReturn(db: Db, s: Staff, id: string, how: "done" | "dropped" | { later: string }) {
  const r = isId(id) ? await one<{ office: OfficeId; patient_id: string }>(db, "select office, patient_id from clinic.returns where id = $1 and status = 'open'", [id]) : undefined;
  if (!r) throw new Refused("این پیگیری بسته شده است.");
  mayWorkAt(s, r.office);
  if (typeof how === "object") await db.query("update clinic.returns set due = $2 where id = $1", [id, how.later]);
  else await db.query("update clinic.returns set status = $2, closed_by = $3, closed_at = now() where id = $1", [id, how, s.id]);
  await log(db, s.id, typeof how === "object" ? "return.later" : `return.${how}`, { patient: r.patient_id });
}
