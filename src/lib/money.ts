import type { OfficeId } from "@/content/practice";
import { mayOpen, mayWorkAt } from "./access";
import { addDays, addPersianMonths, persianMonth, persianParts, today, weekdayOf } from "./days";
import { offices as officeFacts } from "@/content/practice";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { earn, spend, takeBack, undo } from "./club";
import { crossOut } from "./patients";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

export const methods = { pos: "کارت‌خوان", card: "کارت به کارت", cash: "نقد" } as const;
export type Method = keyof typeof methods;
/** Every way a bill was settled. Credit is not money, so it is in no till, no daily count and no income. */
export const methodName: Record<Method | "credit", string> = { ...methods, credit: "اعتبار باشگاه" };
export const isMethod = (v: string): v is Method => v in methods;
export const expenseKinds = { rent: "اجاره", salary: "حقوق", stock: "خرید مواد", device: "دستگاه", bills: "قبض", other: "دیگر" } as const;
export type ExpenseKind = keyof typeof expenseKinds;
export const periods = { once: "یک‌بار", month: "هر ماه", quarter: "هر سه ماه", year: "هر سال" } as const;
export type Period = keyof typeof periods;

export type Line = { id: string; type: "charge" | "payment"; office: OfficeId; day: string; label: string; toman: number; at: Date; by: string | null; void_at: Date | null; treatment: boolean };
/** What one patient was billed and paid, newest first. */
export const ledger = (q: Q, patient: string, offices: readonly OfficeId[]) =>
  many<Line>(q, `select * from (
      select c.id, 'charge' as type, c.office, c.day, c.label, c.toman, c.at, s.name as by, c.void_at, c.treatment_id is not null as treatment from clinic.charges c left join clinic.staff s on s.id = c.staff_id where c.patient_id = $1
      union all select m.id, 'payment', m.office, m.day, m.method, m.toman, m.at, s.name, m.void_at, false from clinic.payments m left join clinic.staff s on s.id = m.staff_id where m.patient_id = $1
    ) x where office = any($2) order by day desc, at desc`, [patient, offices]);
/** What a patient owes in both offices together. Below zero, they have paid ahead. */
export const owedBy = async (q: Q, patient: string) =>
  (await one<{ n: number }>(q, "select (coalesce((select sum(toman) from clinic.charges where patient_id = $1 and void_at is null), 0) - coalesce((select sum(toman) from clinic.payments where patient_id = $1 and void_at is null), 0))::bigint as n", [patient]))!.n;

const LIMIT = 5_000_000_000;
const amount = (n: number | null) => {
  if (n === null || !Number.isSafeInteger(n) || Math.abs(n) > LIMIT) throw new Refused("مبلغ درست نیست.");
  return n;
};
type For = { id?: string; patient: string; visit: string | null; office: string };
export async function addCharge(db: Db, s: Staff, f: For, label: string, toman: number | null) {
  await mayOpen(db, s, f.patient);
  mayWorkAt(s, f.office);
  const n = amount(toman);
  if (n <= 0 || !label.trim()) throw new Refused("شرح و مبلغ را وارد کنید.");
  await db.query("insert into clinic.charges (patient_id, visit_id, office, day, label, toman, staff_id) values ($1, $2, $3, $4, $5, $6, $7)", [f.patient, isId(f.visit) ? f.visit : null, f.office, today(), label.trim().slice(0, 120), n, s.id]);
}
export async function addPayment(db: Db, s: Staff, f: For, method: string, toman: number | null, day = today()): Promise<{ earned: number }> {
  await mayOpen(db, s, f.patient);
  mayWorkAt(s, f.office);
  const n = amount(toman);
  if (!isMethod(method) && method !== "credit") throw new Refused("روش پرداخت را انتخاب کنید.");
  if (n < 0 && s.role === "assistant") throw new Refused("برگرداندن پول را پزشک ثبت می‌کند.");
  if (await one(db, "select 1 from clinic.closes where office = $1 and day = $2", [f.office, day]) && s.role === "assistant") throw new Refused("حساب این روز بسته شده است.");
  return transaction(db, async (c) => {
    // Two windows paying from the same credit wait here, before either reads what is owed.
    if (method === "credit") await c.query("select 1 from clinic.members where patient_id = $1 for update", [f.patient]);
    const owed = method === "credit" ? await owedBy(c, f.patient) : 0, visit = isId(f.visit) ? f.visit : null;
    const row = await one<{ id: string }>(c, "insert into clinic.payments (id, patient_id, visit_id, office, day, method, toman, staff_id) values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6, $7, $8) on conflict (id) do nothing returning id", [f.id ?? null, f.patient, visit, f.office, day, method, n, s.id]);
    if (!row) return { earned: 0 };
    const p = { id: row.id, patient: f.patient, visit, office: f.office, day, toman: n };
    let earned = 0;
    if (method === "credit") await spend(c, p, owed); else if (n > 0) earned = await earn(c, p, s.id); else await takeBack(c, p);
    await log(c, s.id, "payment.add", { patient: f.patient, detail: { toman: n, method } });
    return { earned };
  });
}
export const GIFT = "کارت هدیه";
/** Payments are crossed out by the doctor, not by the person who took the money. */
export async function voidLine(db: Db, s: Staff, table: "charges" | "payments" | "expenses", id: string, why: string) {
  if (s.role === "assistant" && table !== "charges") throw new Refused("خط زدن پرداخت با پزشک است.");
  if (why.trim().length < 3) throw new Refused("دلیل را بنویسید.");
  await transaction(db, async (c) => {
    const row = (await crossOut(c, table, s, id, why)) as { office?: string | null; treatment_id?: string | null; note?: string | null; label?: string; patient_id?: string; day?: string; toman?: number };
    if (row.office) mayWorkAt(s, row.office);
    // A gift card is sold as one thing: its bill and its payment are crossed out together, and only while nobody has used it.
    if (table === "charges" && row.label === GIFT) throw new Refused("فروش کارت هدیه با خط زدن پرداخت آن برمی‌گردد.");
    if (table === "payments" && row.note?.startsWith("card:")) {
      if (!(await one(c, "update clinic.cards set state = 'ended', ended_at = now(), updated_at = now() where id = $1 and state = 'active' returning 1", [row.note.slice(5)]))) throw new Refused("این کارت هدیه استفاده شده است و فروشش خط نمی‌خورد.");
      await c.query("update clinic.charges set void_at = now(), void_by = $5, void_why = $6 where id = (select id from clinic.charges where patient_id = $1 and day = $2 and toman = $3 and label = $4 and void_at is null order by at desc limit 1)", [row.patient_id, row.day, row.toman, GIFT, s.id, why.trim()]);
    }
    if (table === "payments") await undo(c, id, s.id, why.trim());
    if (row.treatment_id && s.role !== "doctor") throw new Refused("این هزینه به یک درمان وصل است و فقط پزشک می‌تواند آن را خط بزند.");
  });
}

/* the end of the day */
export type Takings = Record<Method, number>;
const none = (): Takings => ({ pos: 0, card: 0, cash: 0 });
export async function takings(q: Q, office: OfficeId, day: string): Promise<Takings> {
  const out = none();
  for (const r of await many<{ method: Method; n: number }>(q, "select method, sum(toman)::bigint as n from clinic.payments where office = $1 and day = $2 and void_at is null and method <> 'credit' group by 1", [office, day])) out[r.method] = r.n;
  return out;
}
export type Close = { office: OfficeId; day: string; expected: Takings; counted: Takings; note: string | null; by: string | null };
export const closeOf = (q: Q, office: OfficeId, day: string) =>
  one<Close>(q, "select x.office, x.day, x.expected, x.counted, x.note, s.name as by from clinic.closes x left join clinic.staff s on s.id = x.staff_id where x.office = $1 and x.day = $2", [office, day]);
export async function closeDay(db: Db, s: Staff, office: string, day: string, counted: Takings, note: string) {
  mayWorkAt(s, office);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today()) throw new Refused("روز درست نیست.");
  if (Object.values(counted).some((n) => !Number.isSafeInteger(n) || Math.abs(n) > LIMIT)) throw new Refused("مبلغ‌ها را وارد کنید. اگر چیزی نبوده، صفر بنویسید.");
  await transaction(db, async (c) => {
    if (s.role === "assistant" && (await closeOf(c, office as OfficeId, day))) throw new Refused("حساب این روز قبلاً بسته شده است.");
    const expected = await takings(c, office as OfficeId, day);
    await c.query("insert into clinic.closes (office, day, expected, counted, note, staff_id) values ($1, $2, $3, $4, $5, $6) on conflict (office, day) do update set expected = excluded.expected, counted = excluded.counted, note = excluded.note, staff_id = excluded.staff_id, at = now()", [office, day, JSON.stringify(expected), JSON.stringify(counted), note.trim().slice(0, 300) || null, s.id]);
    await log(c, s.id, "day.close", { detail: { office, day } });
  });
}
/** Recent working days with money in them that nobody has closed. */
export const openDays = (q: Q, offices: readonly OfficeId[], now = today()) =>
  many<{ office: OfficeId; day: string }>(q, "select distinct m.office, m.day from clinic.payments m where m.office = any($1) and m.day < $2 and m.day >= $2::date - 14 and m.void_at is null and m.method <> 'credit' and not exists (select 1 from clinic.closes c where c.office = m.office and c.day = m.day) order by 2 desc", [offices, now]);

/* spending */
export async function addExpense(db: Db, s: Staff, e: { office: string | null; day: string; kind: string; label: string; toman: number | null }) {
  if (e.office) mayWorkAt(s, e.office);
  else if (s.role === "assistant") throw new Refused("مطب را انتخاب کنید.");
  const n = amount(e.toman);
  if (n <= 0 || !e.label.trim() || !(e.kind in expenseKinds)) throw new Refused("شرح، نوع و مبلغ را وارد کنید.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.day) || e.day > today()) throw new Refused("روز درست نیست.");
  await db.query("insert into clinic.expenses (office, day, kind, label, toman, staff_id) values ($1, $2, $3, $4, $5, $6)", [e.office, e.day, e.kind, e.label.trim().slice(0, 120), n, s.id]);
}
export type Expense = { id: string; office: OfficeId | null; day: string; kind: ExpenseKind; label: string; toman: number; by: string | null; void_at: Date | null };
export const expensesIn = (q: Q, offices: readonly OfficeId[], first: string, last: string, shared: boolean) =>
  many<Expense>(q, "select e.id, e.office, e.day, e.kind, e.label, e.toman, s.name as by, e.void_at from clinic.expenses e left join clinic.staff s on s.id = e.staff_id where e.day between $1 and $2 and (e.office = any($3) or (e.office is null and $4)) order by e.day desc, e.at desc", [first, last, offices, shared]);

export type Obligation = { id: string; office: OfficeId | null; label: string; due: string; every: Period; toman: number | null };
export const obligations = (q: Q, offices: readonly OfficeId[], shared: boolean) =>
  many<Obligation>(q, "select id, office, label, due, every, toman from clinic.obligations where active and (office = any($1) or (office is null and $2)) order by due", [offices, shared]);
export async function addObligation(db: Db, s: Staff, o: { office: string | null; label: string; due: string | null; every: string; toman: number | null }) {
  if (s.role === "assistant") throw new Refused("این کار با پزشک است.");
  if (o.label.trim().length < 2 || !o.due || !(o.every in periods)) throw new Refused("شرح و تاریخ را وارد کنید، مثل ۱۴۰۵/۱۱/۰۱.");
  await db.query("insert into clinic.obligations (office, label, due, every, toman, on_day) values ($1, $2, $3, $4, $5, $6)", [o.office, o.label.trim().slice(0, 120), o.due, o.every, o.toman, persianParts(o.due)[2]]);
}
/** Done: the payment becomes an expense, and the next date is set from the due date, not from today. */
export async function settle(db: Db, s: Staff, id: string, toman: number | null, kind: string) {
  if (s.role === "assistant") throw new Refused("این کار با پزشک است.");
  await transaction(db, async (c) => {
    const o = isId(id) ? await one<Obligation & { on_day: number | null }>(c, "select id, office, label, due, every, toman, on_day from clinic.obligations where id = $1 and active for update", [id]) : undefined;
    if (!o) throw new Refused("پیدا نشد.");
    if (toman) await c.query("insert into clinic.expenses (office, day, kind, label, toman, obligation_id, staff_id) values ($1, $2, $3, $4, $5, $6, $7)", [o.office, today(), kind in expenseKinds ? kind : "other", o.label, amount(toman), o.id, s.id]);
    const step = { once: 0, month: 1, quarter: 3, year: 12 }[o.every];
    if (step) await c.query("update clinic.obligations set due = $2 where id = $1", [id, addPersianMonths(o.due, step, o.on_day)]);
    else await c.query("update clinic.obligations set active = false where id = $1", [id]);
    await log(c, s.id, "obligation.done", { detail: { label: o.label } });
  });
}
export async function dropObligation(db: Db, s: Staff, id: string) {
  if (s.role === "assistant" || !isId(id)) throw new Refused("این کار با پزشک است.");
  await db.query("update clinic.obligations set active = false where id = $1", [id]);
}

/* a month at a glance */
export type Month = { first: string; last: string; days: { day: string; office: OfficeId; n: number }[]; income: Record<string, number>; billed: number; spent: number; bySource: { title: string; visits: number; toman: number }[]; came: number; missed: number };
export async function month(q: Q, offices: readonly OfficeId[], day: string, shared: boolean): Promise<Month> {
  const [first, last] = persianMonth(day);
  const [days, billed, spent, visits, bySource] = await Promise.all([
    many<{ day: string; office: OfficeId; n: number }>(q, "select day, office, sum(toman)::bigint as n from clinic.payments where office = any($1) and day between $2 and $3 and void_at is null and method <> 'credit' group by 1, 2 order by 1", [offices, first, last]),
    one<{ n: number }>(q, "select coalesce(sum(toman), 0)::bigint as n from clinic.charges where office = any($1) and day between $2 and $3 and void_at is null", [offices, first, last]),
    one<{ n: number }>(q, "select coalesce(sum(toman), 0)::bigint as n from clinic.expenses where day between $2 and $3 and void_at is null and (office = any($1) or (office is null and $4))", [offices, first, last, shared]),
    one<{ came: number; missed: number }>(q, "select count(*) filter (where status in ('arrived', 'done'))::int as came, count(*) filter (where status = 'missed')::int as missed from clinic.visits where office = any($1) and day between $2 and $3", [offices, first, last]),
    many<{ title: string; visits: number; toman: number }>(q, `select coalesce(l.title, '') as title, count(distinct v.id)::int as visits, coalesce(sum(m.n), 0)::bigint as toman from clinic.visits v left join clinic.links l on l.id = v.link_id
      left join lateral (select sum(toman) as n from clinic.payments where visit_id = v.id and void_at is null and method <> 'credit') m on true where v.office = any($1) and v.day between $2 and $3 and v.status in ('arrived', 'done') group by 1 order by 2 desc, 3 desc limit 8`, [offices, first, last]),
  ]);
  const income: Record<string, number> = {};
  for (const d of days) income[d.office] = (income[d.office] ?? 0) + d.n;
  return { first, last, days, income, billed: billed!.n, spent: spent!.n, bySource, ...visits! };
}
/** The working days of an office in a span, so an empty one still shows. */
export function workingDays(office: OfficeId, first: string, last: string) {
  const out: string[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) if (officeFacts[office].days.includes(weekdayOf(d))) out.push(d);
  return out;
}
