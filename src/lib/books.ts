/**
 * What every part of the books stands on: who waits for whom, the numbers the doctor sets, a closed month, what waits for
 * her yes, and the one place from which she is told that something is worth a look.
 */
import { createHash } from "node:crypto";
import type { EventKind, ExpenseKind } from "@/content/money";
import { expenseKinds } from "@/content/money";
import { officeIds, type OfficeId } from "@/content/practice";
import { doctorOnly } from "./access";
import { faDigits, monthName, today } from "./days";
import { isId, many, one, type Db, type Q } from "./db";
import { isHub } from "./hub";
import { readEmail } from "./input";
import { tellMoney } from "./mail";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

/** An id made from what a row is about, so both copies of the clinic write the same row and not two. */
export function idOf(...parts: (string | number | null)[]) {
  const h = createHash("sha256").update(parts.join("\u0000")).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
/** A part of an amount, in whole tomans. No fraction ever exists, not even for a moment. */
export const part = (toman: number, n: number, of: number) => { if (!of) return 0; const a = BigInt(toman) * BigInt(Math.trunc(n)), b = BigInt(Math.trunc(of)), half = (b < 0n ? -b : b) / 2n; return Number((a + (a < 0n === b < 0n ? half : -half)) / b); };
export const LIMIT = 5_000_000_000;
export const whole = (n: number | null | undefined) => { if (typeof n !== "number" || !Number.isSafeInteger(n) || Math.abs(n) > LIMIT) throw new Refused("مبلغ درست نیست."); return n; };
export const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/* who waits for whom. Always in this order, so nobody waits in a circle: the day, the patient, the receipt number */
export const hold = {
  /** Many may take money on a day at once, but whoever closes the day waits for all of them and has it alone. */
  day: (c: Q, office: string, day: string, alone = false) => c.query(`select pg_advisory_xact_lock${alone ? "" : "_shared"}(hashtext($1))`, [`till ${office} ${day}`]),
  /** Two people looking at one bill: the second sees what the first has done. */
  patient: (c: Q, id: string) => c.query("select pg_advisory_xact_lock(hashtext($1))", [`owes ${id}`]),
  number: (c: Q, series: string) => c.query("select pg_advisory_xact_lock(hashtext($1))", [`receipt ${series}`]),
  /** Closing a month waits for everyone who is writing in any. The triggers take the other half of this lock. */
  months: (c: Q) => c.query("select pg_advisory_xact_lock(2105)"),
};

/* what the doctor sets */
export type Finance = {
  /** The largest share of a visit's bill, in percent, that each role may take off alone. */
  discount: { assistant: number; admin: number };
  /** What an assistant may spend alone. */
  petty: number;
  /** More cash than this in a drawer is worth taking to the bank. Zero says nothing. */
  drawer: number;
  budgets: Partial<Record<ExpenseKind, number>>;
  targets: Partial<Record<OfficeId, number>>;
  accountant: string | null;
};
export const FINANCE: Finance = { discount: { assistant: 10, admin: 20 }, petty: 1_000_000, drawer: 20_000_000, budgets: {}, targets: {}, accountant: null };
export const finance = async (q: Q): Promise<Finance> => { const v = (await one<{ value: Partial<Finance> }>(q, "select value from clinic.settings where key = 'finance'"))?.value; return { ...FINANCE, ...v, discount: { ...FINANCE.discount, ...v?.discount } }; };
export async function saveFinance(db: Db, s: Staff, next: Partial<Finance>) {
  doctorOnly(s);
  const pct = (n: number) => { if (!Number.isInteger(n) || n < 0 || n > 100) throw new Refused("درصد باید بین صفر و ۱۰۰ باشد."); return n; }, sum = (n: number) => { if (whole(n) < 0) throw new Refused("مبلغ درست نیست."); return n; };
  const v = { ...(await finance(db)), ...next }, some = <K extends string>(o: Partial<Record<K, number>>, keys: readonly K[]) => Object.fromEntries(keys.flatMap((k) => (o[k] ? [[k, sum(o[k]!)]] : []))) as Partial<Record<K, number>>;
  const mail = v.accountant?.trim() ? readEmail(v.accountant) : null;
  if (v.accountant?.trim() && !mail) throw new Refused("نشانی ایمیل حسابدار درست نیست.");
  const clean: Finance = { discount: { assistant: pct(v.discount.assistant), admin: pct(v.discount.admin) }, petty: sum(v.petty), drawer: sum(v.drawer), budgets: some(v.budgets, Object.keys(expenseKinds) as ExpenseKind[]), targets: some(v.targets, officeIds), accountant: mail };
  await db.query("insert into clinic.settings (key, value) values ('finance', $1) on conflict (key) do update set value = excluded.value, at = now()", [JSON.stringify(clean)]);
  await log(db, s.id, "finance.save");
  return clean;
}

/** What a patient owes in both offices together. Below zero, they have paid ahead. */
export const owedBy = async (q: Q, patient: string) =>
  (await one<{ n: number }>(q, "select (coalesce((select sum(toman) from clinic.charges where patient_id = $1 and void_at is null), 0) - coalesce((select sum(toman) from clinic.payments where patient_id = $1 and void_at is null), 0))::bigint as n", [patient]))!.n;

/* a closed month */
export type Shut = { first: string; last: string; at: Date; by: string | null; numbers: Record<string, unknown> };
export const shutMonths = (q: Q) => many<Shut>(q, "select m.first, m.last, m.at, m.numbers, s.name as by from clinic.month_closes m left join clinic.staff s on s.id = m.staff_id order by m.first desc");
/** Inside a transaction the answer holds until its end: whoever closes a month waits for this one. */
export const isShut = async (q: Q, day: string) => { await q.query("select pg_advisory_xact_lock_shared(2105)"); return Boolean(await one(q, "select 1 from clinic.month_closes where $1::date between first and last", [day])); };
export async function mustBeOpen(q: Q, day: string) { if (await isShut(q, day)) throw new Refused(`حساب ${monthName(day)} بسته شده است. اصلاح را با تاریخ امروز ثبت کنید.`); }

/** The copy of the clinic that gives a receipt has a series of its own: none on the internet, the office's letter on its computer. */
export async function seriesHere(q: Q) {
  if (!isHub()) return "";
  const at = (await one<{ office: string | null }>(q, "select value->>'office' as office from clinic.settings where key = 'hub'"))?.office;
  return at === "karaj" ? "ک" : at === "tehran" ? "ت" : "م";
}
export const receiptNo = (r: { year: number; series: string; n: number }) => faDigits(`${r.year}/${r.series}${r.n}`);

/* telling her */
export type MoneyEvent = { kind: EventKind; /** What it is about: the same thing is told once. */ about: string; office?: OfficeId | null; toman?: number | null; day?: string; link?: string; detail?: Record<string, string | number | null>; staff?: string | null };
/**
 * The one place from which the doctor hears that something in the books is unusual. It writes the event down, where the list
 * "worth a look" reads it. From here it goes to her through notify.ts, which knows when and how she wants to hear of it.
 * No patient's name and nothing about health belongs in an event.
 */
export async function tell(q: Q, e: MoneyEvent) {
  const id = idOf("event", e.kind, e.about), fresh = await one(q, "insert into clinic.money_events (id, kind, office, toman, day, about, link, detail, staff_id) values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (id) do nothing returning 1",
    [id, e.kind, e.office ?? null, e.toman ?? null, e.day ?? today(), e.about, e.link ?? "/clinic/money", JSON.stringify(e.detail ?? {}), e.staff ?? null]);
  if (fresh) await tellMoney(q, id);
}
export type Told = { id: string; kind: EventKind; office: OfficeId | null; toman: number | null; day: string; link: string; detail: Record<string, string | number | null>; by: string | null; at: Date; seen_at: Date | null };
export const events = (q: Q, offices: readonly OfficeId[], seen = false, limit = 60) => many<Told>(q, `select e.id, e.kind, e.office, e.toman, e.day, e.link, e.detail, s.name as by, e.at, e.seen_at from clinic.money_events e left join clinic.staff s on s.id = e.staff_id where (e.office is null or e.office = any($1)) and e.seen_at is ${seen ? "not null" : "null"} order by e.at desc limit ${Math.trunc(limit)}`, [offices]);
export async function eventSeen(db: Db, s: Staff, id: string | "all") {
  if (s.role === "assistant") throw new Refused("این کار با پزشک است.");
  if (id !== "all" && !isId(id)) return;
  await db.query(`with seen as (update clinic.money_events set seen_at = now(), seen_by = $1 where seen_at is null and (office is null or office = any($2)) ${id === "all" ? "" : "and id = $3"} returning id) select clinic.settle('money:' || id, null, 'handled') from seen`, id === "all" ? [s.id, s.offices] : [s.id, s.offices, id]);
}
