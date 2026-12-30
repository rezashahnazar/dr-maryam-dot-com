/** What patients are billed and pay, what the clinic spends, and the end of the day. Whole tomans only; a mistake is crossed out, never edited. */
import { GIFT, isExpenseKind, isMethod, methodName, methods, periods, type ExpenseKind, type Method, type Period } from "@/content/money";
import { offices as officeFacts, type OfficeId } from "@/content/practice";
import { mayOpen, mayWorkAt } from "./access";
import { accountFor, accountOf, boxOf, closeTills, dayTills, tillOf, type Parts } from "./accounts";
import { finance, hold, isDay, isShut, mustBeOpen, owedBy, part, tell, whole } from "./books";
import { tellApproval } from "./mail";
import { earn, spend, takeBack, undo } from "./club";
import { addDays, addPersianMonths, persianMonth, persianParts, today, weekdayOf } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { agreementOf } from "./instalments";
import { crossOut } from "./patients";
import { isItem, itemName, priceOf } from "./pricebook";
import { giveNumber } from "./receipts";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

export { expenseKinds, GIFT, isMethod, methodName, methods, periods, type ExpenseKind, type Method, type Period } from "@/content/money";
export { owedBy } from "./books";

export type Line = {
  id: string; type: "charge" | "payment"; office: OfficeId; day: string; label: string; toman: number; at: Date; by: string | null; void_at: Date | null; treatment: boolean;
  kind: "line" | "discount" | "opening" | "fix"; qty: number; why: string | null; ref: string | null; receipt: string | null; /** How much of a payment can still be given back. */ back: number; account: string | null; visit: string | null; mine: boolean;
};
/** What one patient was billed and paid, newest first. */
export const ledger = (q: Q, patient: string, offices: readonly OfficeId[], staff: string | null = null) =>
  many<Line>(q, `select * from (
      select c.id, 'charge' as type, c.office, c.day, c.label, c.toman, c.at, s.name as by, c.void_at, c.treatment_id is not null as treatment, c.kind, c.qty, c.why, null as ref, null::uuid as receipt, 0::bigint as back, null as account, c.visit_id as visit, false as mine from clinic.charges c left join clinic.staff s on s.id = c.staff_id where c.patient_id = $1
      union all select m.id, 'payment', m.office, m.day, m.method, m.toman, m.at, s.name, m.void_at, false, 'line', 1, m.void_why, m.ref, m.receipt_id,
        case when m.toman > 0 and m.void_at is null and m.method <> 'credit' and coalesce(m.note, '') not like 'card:%' then m.toman + coalesce((select sum(r.toman) from clinic.payments r where r.refund_of = m.id and r.void_at is null), 0) else 0 end::bigint, a.name, m.visit_id, m.staff_id is not distinct from $3::uuid and m.at > now() - interval '3 minutes'
      from clinic.payments m left join clinic.staff s on s.id = m.staff_id left join clinic.accounts a on a.id = m.account_id where m.patient_id = $1
    ) x where office = any($2) order by day desc, at desc`, [patient, offices, staff]);

type For = { id?: string; patient: string; visit: string | null; office: string };
const theVisit = (f: For) => (isId(f.visit) ? f.visit : null);

/* the bill */
export async function addCharge(db: Db, s: Staff, f: For, label: string, toman: number | null) { await addLine(db, s, f, { label, toman }); }
/** One line of a bill, from the price list or in someone's own words. */
export async function addLine(db: Db, s: Staff, f: For, x: { item?: string | null; label?: string; qty?: number; toman: number | null }) {
  await mayOpen(db, s, f.patient);
  mayWorkAt(s, f.office);
  const item = x.item && isItem(x.item) ? x.item : null, qty = x.qty ?? 1, list = item ? await priceOf(db, item, f.office as OfficeId) : null, each = x.toman ?? list;
  const label = (item ? itemName(item) : x.label ?? "").trim().slice(0, 120);
  if (!label || each === null || whole(each) <= 0) throw new Refused("شرح و مبلغ را وارد کنید.");
  if (!Number.isInteger(qty) || qty < 1 || qty > 999) throw new Refused("تعداد درست نیست.");
  if (list && each < list && s.role === "assistant") throw new Refused("این مبلغ از قیمت فهرست کمتر است. برای کم کردن، تخفیف ثبت کنید.");
  return transaction(db, async (c) => {
    await hold.patient(c, f.patient);
    await mustBeOpen(c, today());
    return (await one<{ id: string }>(c, "insert into clinic.charges (patient_id, visit_id, office, day, label, toman, staff_id, item, qty, unit_toman) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id", [f.patient, theVisit(f), f.office, today(), label, whole(each * qty), s.id, item, qty, each]))!.id;
  });
}
export type Bill = { gross: number; off: number; net: number; lines: { id: string; label: string; qty: number; toman: number; kind: Line["kind"]; why: string | null; treatment: boolean }[] };
/** What stands on one visit's bill. Without a visit, what was written for this person today. */
export async function billOf(q: Q, patient: string, visit: string | null, day = today()): Promise<Bill> {
  const lines = await many<Bill["lines"][number]>(q, `select id, label, qty, toman, kind, why, treatment_id is not null as treatment from clinic.charges where patient_id = $1 and void_at is null and ${isId(visit) ? "visit_id = $2" : "visit_id is null and day = $2::date"} order by kind = 'discount', at`, [patient, isId(visit) ? visit : day]);
  const gross = lines.filter((l) => l.kind !== "discount").reduce((n, l) => n + l.toman, 0), off = lines.filter((l) => l.kind === "discount").reduce((n, l) => n - l.toman, 0);
  return { gross, off, net: gross - off, lines };
}
export type Asked = { asked: true } | { asked: false; id: string };
/** Takes something off a visit's bill, always with a reason. Above what this person may give alone, it waits for the doctor. */
export async function discount(db: Db, s: Staff, f: For, x: { toman?: number | null; percent?: number | null; why: string }): Promise<Asked & { toman: number }> {
  await mayOpen(db, s, f.patient);
  mayWorkAt(s, f.office);
  if (x.why.trim().length < 3) throw new Refused("دلیل تخفیف را بنویسید.");
  return transaction(db, async (c) => {
    await hold.patient(c, f.patient);
    const bill = await billOf(c, f.patient, f.visit), pct = x.percent ?? null;
    if (pct !== null && (!Number.isInteger(pct) || pct < 1 || pct > 100)) throw new Refused("درصد باید بین ۱ و ۱۰۰ باشد.");
    const n = whole(x.toman ?? (pct === null ? null : Math.floor(part(bill.gross, pct, 100) / 1000) * 1000));
    if (n <= 0) throw new Refused("مبلغ تخفیف را وارد کنید.");
    if (n > bill.net) throw new Refused(bill.net > 0 ? `از این صورت‌حساب حداکثر ${bill.net.toLocaleString("fa-IR")} تومان کم می‌شود.` : "اول صورت‌حساب را بنویسید.");
    if (s.role !== "doctor") {
      const may = (await finance(c)).discount[s.role];
      if ((bill.off + n) * 100 > bill.gross * may) {
        await askHer(c, s, { kind: "discount", office: f.office, patient: f.patient, toman: n, why: x.why, input: { visit: theVisit(f) } });
        return { asked: true, toman: n };
      }
    }
    return { asked: false, id: await takeOff(c, { ...f, toman: n, why: x.why, staff: s.id, by: s.role === "doctor" ? s.id : null }), toman: n };
  });
}
async function takeOff(c: Q, d: For & { toman: number; why: string; staff: string; by: string | null; label?: string }) {
  await mustBeOpen(c, today());
  const { id } = (await one<{ id: string }>(c, "insert into clinic.charges (patient_id, visit_id, office, day, label, toman, staff_id, kind, why, approved_by) values ($1, $2, $3, $4, $5, $6, $7, 'discount', $8, $9) returning id", [d.patient, theVisit(d), d.office, today(), d.label ?? "تخفیف", -d.toman, d.staff, d.why.trim().slice(0, 200), d.by]))!;
  await log(c, d.staff, "discount.add", { patient: d.patient, detail: { toman: d.toman, why: d.why.trim().slice(0, 200) } });
  if (!d.by) await tell(c, { kind: "discount", about: id, office: d.office as OfficeId, toman: d.toman, link: `/clinic/patients/${d.patient}`, staff: d.staff, detail: { why: d.why.trim().slice(0, 120) } });
  return id;
}

/* taking money */
export type Way = { method: Method | "credit"; toman: number; account?: string | null; ref?: string | null };
/** The same money again within minutes. The person is asked, not stopped. */
export class Twice extends Refused {}
export type Taken = { receipt: string | null; no: string | null; payments: string[]; earned: number; owed: number };
const TWICE = "3 minutes";
/**
 * Writes down that money came, in one way or several, under one receipt. Two people at one bill wait for each other here,
 * and nobody's payment falls between a day that is being closed and the day after it.
 */
export async function take(db: Db, s: Staff, f: For, ways: readonly Way[], o: { day?: string; /** They really gave it twice. */ again?: boolean; /** The part of an agreement it was pressed for. */ agreement?: string | null } = {}): Promise<Taken> {
  await mayOpen(db, s, f.patient);
  mayWorkAt(s, f.office);
  const day = o.day ?? today(), sum = ways.reduce((n, w) => n + whole(w.toman), 0);
  if (!isDay(day) || (day > today() && ways.some((w) => w.method !== "credit"))) throw new Refused("روز درست نیست.");
  if (!ways.length || ways.length > 5 || ways.some((w) => !w.toman || (w.toman < 0 && ways.length > 1))) throw new Refused("مبلغ را وارد کنید.");
  if (ways.some((w) => !isMethod(w.method) && w.method !== "credit")) throw new Refused("روش پرداخت را انتخاب کنید.");
  if (sum < 0 && s.role === "assistant") throw new Refused("برگرداندن پول را پزشک ثبت می‌کند.");
  return transaction(db, async (c) => {
    await hold.day(c, f.office, day);
    await hold.patient(c, f.patient);
    if (f.id && (await one(c, "select 1 from clinic.payments where id = $1", [f.id]))) return { receipt: null, no: null, payments: [f.id], earned: 0, owed: await owedBy(c, f.patient) };
    if (s.role === "assistant" && (await one(c, "select 1 from clinic.closes where office = $1 and day = $2", [f.office, day]))) throw new Refused("حساب این روز بسته شده است.");
    await mustBeOpen(c, day);
    const same = o.again !== false ? undefined : await one<{ by: string | null; secs: number }>(c, `select s.name as by, extract(epoch from now() - m.at)::int as secs from clinic.payments m left join clinic.staff s on s.id = m.staff_id where m.patient_id = $1 and m.office = $2 and m.void_at is null and m.toman = any($3::bigint[]) and m.at > now() - interval '${TWICE}' limit 1`, [f.patient, f.office, ways.map((w) => w.toman)]);
    if (same) throw new Twice(`همین مبلغ ${same.secs < 60 ? "چند ثانیه" : "چند دقیقه"} پیش ثبت شده است${same.by ? `، ${same.by}` : ""}.`);
    const visit = theVisit(f), plan = await agreementOf(c, f.patient), owed = await owedBy(c, f.patient);
    const receipt = sum > 0 ? await giveNumber(c, { office: f.office, day, patient: f.patient, visit, toman: sum, staff: s.id }) : null, made: string[] = [];
    // What is due outside the agreement is paid first, unless the money was brought for one of its parts.
    let free = plan ? (o.agreement === plan.id ? 0 : Math.max(0, owed - plan.left)) : 0, toPlan = plan?.left ?? 0, earned = 0, rest = owed;
    // Credit goes first: how much of it a bill takes depends on what is owed before the money.
    for (const w of [...ways].sort((a, b) => Number(b.method === "credit") - Number(a.method === "credit"))) {
      const n = w.toman, account = w.method === "credit" ? null : await accountFor(c, f.office, w.method, w.account), outside = Math.min(Math.max(0, n), free), agreed = n > 0 ? Math.min(n - outside, toPlan) : 0;
      free -= outside; toPlan -= agreed;
      const { id } = (await one<{ id: string }>(c, `insert into clinic.payments (id, patient_id, visit_id, office, day, method, toman, staff_id, account_id, ref, receipt_id, agreement_id, agreed)
        values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning id`, [ways.length === 1 ? f.id ?? null : null, f.patient, visit, f.office, day, w.method, n, s.id, account, w.ref?.trim().slice(0, 40) || null, receipt?.id ?? null, agreed ? plan!.id : null, agreed]))!;
      const p = { id, patient: f.patient, visit, office: f.office, day, toman: n };
      if (w.method === "credit") await spend(c, p, rest); else if (n > 0) earned += await earn(c, p, s.id); else await takeBack(c, p);
      rest -= n;
      made.push(id);
    }
    if (await one(c, "select 1 from clinic.closes where office = $1 and day = $2", [f.office, day])) await tell(c, { kind: "late", about: made[0]!, office: f.office as OfficeId, toman: sum, day, link: `/clinic/money?view=day&office=${f.office}&day=${day}`, staff: s.id });
    if (sum < 0) await tell(c, { kind: "refund", about: made[0]!, office: f.office as OfficeId, toman: -sum, day, link: `/clinic/patients/${f.patient}`, staff: s.id });
    await log(c, s.id, "payment.add", { patient: f.patient, detail: { toman: sum, method: ways.map((w) => w.method).join("+") } });
    return { receipt: receipt?.id ?? null, no: receipt?.no ?? null, payments: made, earned, owed: rest };
  });
}
export async function addPayment(db: Db, s: Staff, f: For, method: string, toman: number | null, day = today()): Promise<{ earned: number }> {
  if (!isMethod(method) && method !== "credit") throw new Refused("روش پرداخت را انتخاب کنید.");
  const { earned } = await take(db, s, f, [{ method, toman: whole(toman) }], { day });
  return { earned };
}

/** Whoever wrote a payment down may take it back while the patient is still standing there. */
export async function undoTake(db: Db, s: Staff, receipt: string) {
  if (!isId(receipt)) throw new Refused("پیدا نشد.");
  await transaction(db, async (c) => {
    const head = await one<{ office: string; patient_id: string }>(c, "select office, patient_id from clinic.receipts where id = $1", [receipt]);
    if (!head) throw new Refused("پیدا نشد.");
    mayWorkAt(s, head.office);
    await hold.day(c, head.office, today());
    await hold.patient(c, head.patient_id);
    const list = await many<{ id: string; day: string; toman: number; ok: boolean; at: Date }>(c, "select id, day, toman, at, staff_id = $2 and at > now() - interval '3 minutes' as ok from clinic.payments where receipt_id = $1 and void_at is null order by at", [receipt, s.id]);
    if (!list.length) throw new Refused("این پرداخت قبلاً برگشته است.");
    if (!list.every((p) => p.ok)) throw new Refused("فرصت برگرداندن گذشته است. پزشک می‌تواند این پرداخت را خط بزند.");
    if (await one(c, "select 1 from clinic.closes where office = $1 and day = $2", [head.office, list[0]!.day])) throw new Refused("حساب این روز بسته شده است.");
    for (const p of list) await dropPayment(c, s, p.id, "همان لحظه برگشت");
    await log(c, s.id, "payment.undo", { patient: head.patient_id });
  });
}
/** Crosses out one payment with all it caused: the credit it earned or spent, and its place beside a line of the bank. */
async function dropPayment(c: Q, s: Staff, id: string, why: string) {
  if (await one(c, "select 1 from clinic.payments where refund_of = $1 and void_at is null", [id])) throw new Refused("از این پرداخت پولی برگشته است. اول برگشت آن را خط بزنید.");
  const row = (await crossOut(c, "payments", s, id, why)) as { office: string; patient_id: string; day: string; toman: number; note: string | null; method: string; visit_id: string | null; staff_id: string | null };
  mayWorkAt(s, row.office);
  await undo(c, id, s.id, why);
  await loosen(c, "payment_id", id, s.id);
  return row;
}
/** The bank's line it was matched with waits for a match again. */
export async function loosen(c: Q, what: "payment_id" | "expense_id" | "transfer_id", id: string, staff: string) {
  for (const m of await many<{ line_id: string }>(c, `update clinic.matches set void_at = now(), void_by = $2, void_why = 'ثبتش خط خورد' where ${what} = $1 and void_at is null returning line_id`, [id, staff])) {
    await c.query("update clinic.matches set void_at = now(), void_by = $2, void_why = 'ثبتش خط خورد' where line_id = $1 and void_at is null", [m.line_id, staff]);
    await c.query("update clinic.bank_lines set state = 'open' where id = $1 and state = 'done'", [m.line_id]);
  }
}

/** Gives money back for one payment, never more than was paid with it. With `bill`, what was given back is not owed again. */
export async function refund(db: Db, s: Staff, x: { payment: string; toman: number | null; method?: string | null; why: string; bill?: boolean }): Promise<Asked> {
  const n = whole(x.toman);
  if (n <= 0) throw new Refused("مبلغ را وارد کنید.");
  if (x.why.trim().length < 3) throw new Refused("دلیل برگشت پول را بنویسید.");
  const p = isId(x.payment) ? await one<{ patient_id: string; office: string }>(db, "select patient_id, office from clinic.payments where id = $1", [x.payment]) : undefined;
  if (!p) throw new Refused("پیدا نشد.");
  await mayOpen(db, s, p.patient_id);
  mayWorkAt(s, p.office);
  return transaction(db, async (c) => {
    if (s.role === "assistant") {
      await hold.patient(c, p.patient_id);
      const most = await refundable(c, x.payment);
      if (n > most) throw new Refused(`از این پرداخت حداکثر ${most.toLocaleString("fa-IR")} تومان برمی‌گردد.`);
      await askHer(c, s, { kind: "refund", office: p.office, patient: p.patient_id, toman: n, why: x.why, input: { payment: x.payment, method: x.method ?? null, bill: x.bill !== false } });
      return { asked: true };
    }
    return { asked: false, id: await giveBack(c, { ...x, toman: n, staff: s.id, bill: x.bill !== false }) };
  });
}
const refundable = async (c: Q, id: string) => (await one<{ n: number }>(c, "select (m.toman + coalesce((select sum(r.toman) from clinic.payments r where r.refund_of = m.id and r.void_at is null), 0))::bigint as n from clinic.payments m where m.id = $1 and m.void_at is null and m.toman > 0 and m.method <> 'credit' and coalesce(m.note, '') not like 'card:%'", [id]))?.n ?? 0;
async function giveBack(c: Q, x: { payment: string; toman: number; method?: string | null; why: string; bill: boolean; staff: string }) {
  const m = (await one<{ patient_id: string; visit_id: string | null; office: string; method: Method; account_id: string | null; note: string | null; void_at: Date | null; agreement_id: string | null; agreed: number }>(c, "select patient_id, visit_id, office, method, account_id, note, void_at, agreement_id, agreed from clinic.payments where id = $1", [x.payment]))!, day = today();
  await hold.day(c, m.office, day);
  await hold.patient(c, m.patient_id);
  await mustBeOpen(c, day);
  const most = await refundable(c, x.payment), method = x.method && isMethod(x.method) ? x.method : m.method;
  if (m.note?.startsWith("card:")) throw new Refused("فروش کارت هدیه با خط زدن پرداخت آن برمی‌گردد.");
  if (x.toman > most) throw new Refused(most > 0 ? `از این پرداخت حداکثر ${most.toLocaleString("fa-IR")} تومان برمی‌گردد.` : "از این پرداخت چیزی برای برگرداندن نمانده است.");
  const back = (await one<{ n: number }>(c, "select coalesce(-sum(agreed), 0)::bigint as n from clinic.payments where refund_of = $1 and void_at is null", [x.payment]))!.n, agreed = Math.min(x.toman, m.agreed - back);
  const { id } = (await one<{ id: string }>(c, "insert into clinic.payments (patient_id, visit_id, office, day, method, toman, staff_id, account_id, refund_of, note, agreement_id, agreed) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning id",
    [m.patient_id, m.visit_id, m.office, day, method, -x.toman, x.staff, method === m.method ? m.account_id ?? tillOf(m.office, method) : await accountFor(c, m.office, method), x.payment, x.why.trim().slice(0, 200), agreed > 0 ? m.agreement_id : null, agreed > 0 ? -agreed : 0]))!;
  await takeBack(c, { id, patient: m.patient_id, visit: m.visit_id, office: m.office, day, toman: -x.toman });
  // Money that went back for good is not a new debt.
  const owed = x.bill ? await owedBy(c, m.patient_id) : 0, cut = Math.min(x.toman, Math.max(0, owed));
  if (cut) await c.query("insert into clinic.charges (patient_id, visit_id, office, day, label, toman, staff_id, kind, why, approved_by) values ($1, $2, $3, $4, 'برگشت پول', $5, $6, 'discount', $7, $6)", [m.patient_id, m.visit_id, m.office, day, -cut, x.staff, x.why.trim().slice(0, 200)]);
  await tell(c, { kind: "refund", about: id, office: m.office as OfficeId, toman: x.toman, day, link: `/clinic/patients/${m.patient_id}`, staff: x.staff, detail: { why: x.why.trim().slice(0, 120) } });
  await log(c, x.staff, "payment.refund", { patient: m.patient_id, detail: { toman: x.toman, why: x.why.trim().slice(0, 200) } });
  return id;
}

/** The money came another way than was written: the wrong entry is crossed out and the right one takes its place, on the same receipt and at the same hour. */
export async function changeWay(db: Db, s: Staff, id: string, account: string, ref: string | null = null) {
  const p = isId(id) ? await one<{ patient_id: string; office: string; day: string }>(db, "select patient_id, office, day from clinic.payments where id = $1", [id]) : undefined, to = await accountOf(db, account);
  if (!p || !to || to.kind === "box") throw new Refused("پیدا نشد.");
  await mayOpen(db, s, p.patient_id);
  mayWorkAt(s, p.office);
  if (s.role === "assistant" && (p.day !== today() || (await closeOf(db, p.office as OfficeId, p.day)))) throw new Refused("روش پرداخت روزهای قبل را پزشک اصلاح می‌کند.");
  return transaction(db, async (c) => {
    await hold.day(c, p.office, p.day);
    await hold.patient(c, p.patient_id);
    const m = await one<{ patient_id: string; visit_id: string | null; office: string; day: string; method: string; toman: number; note: string | null; staff_id: string | null; at: Date; account_id: string | null; ref: string | null; receipt_id: string | null; agreement_id: string | null; agreed: number; void_at: Date | null }>(c, "select * from clinic.payments where id = $1 for update", [id]);
    if (!m || m.void_at) throw new Refused("این پرداخت خط خورده است.");
    if (m.method === "credit" || (to.office && to.office !== m.office)) throw new Refused("این حساب برای این پرداخت نیست.");
    if ((m.account_id ?? tillOf(m.office, m.method)) === to.id && !ref) throw new Refused("همین حالا هم در همین حساب ثبت است.");
    const cols = "patient_id, visit_id, office, day, method, toman, note, staff_id, at, account_id, ref, receipt_id, agreement_id, agreed, corrects", vals = "$1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15";
    const write = async (x: { day: string; method: string; toman: number; account: string | null; at: Date; receipt: string | null; agreed: number }) => (await one<{ id: string }>(c, `insert into clinic.payments (${cols}) values (${vals}) returning id`, [m.patient_id, m.visit_id, m.office, x.day, x.method, x.toman, m.note, m.staff_id, x.at, x.account, ref ?? m.ref, x.receipt, m.agreement_id, x.agreed, id]))!.id;
    await log(c, s.id, "payment.way", { patient: m.patient_id, detail: { toman: m.toman, from: m.method, to: to.kind } });
    if (s.role !== "doctor") await tell(c, { kind: "wrong", about: id, office: m.office as OfficeId, toman: m.toman, day: m.day, link: `/clinic/patients/${m.patient_id}`, staff: s.id });
    if (await isShut(c, m.day)) {
      // The month is closed: two entries of today move the money, and point at the old one.
      const now = new Date();
      await write({ day: today(), method: m.method, toman: -m.toman, account: m.account_id ?? tillOf(m.office, m.method), at: now, receipt: null, agreed: 0 });
      return write({ day: today(), method: to.kind, toman: m.toman, account: to.id, at: now, receipt: null, agreed: 0 });
    }
    if (await one(c, "select 1 from clinic.payments where refund_of = $1 and void_at is null", [id])) throw new Refused("از این پرداخت پولی برگشته است و روشش عوض نمی‌شود.");
    await crossOut(c, "payments", s, id, "روش پرداخت اصلاح شد");
    await loosen(c, "payment_id", id, s.id);
    const next = await write({ day: m.day, method: to.kind, toman: m.toman, account: to.id, at: m.at, receipt: m.receipt_id, agreed: m.agreed });
    // The credit it earned moves over with what was already spent of it.
    for (const x of await many<{ id: string }>(c, "select id from clinic.credits where payment_id = $1 and void_at is null", [id])) {
      const { id: twin } = (await one<{ id: string }>(c, "insert into clinic.credits (patient_id, kind, toman, opens, ends, payment_id, why, staff_id, at) select patient_id, kind, toman, opens, ends, $2, why, staff_id, at from clinic.credits where id = $1 returning id", [x.id, next]))!;
      await c.query("insert into clinic.credit_uses (credit_id, payment_id, toman, at) select $2, payment_id, toman, at from clinic.credit_uses where credit_id = $1 and void_at is null", [x.id, twin]);
      await c.query("update clinic.credit_uses set void_at = now(), void_by = $2, void_why = 'روش پرداخت اصلاح شد' where credit_id = $1 and void_at is null", [x.id, s.id]);
      await c.query("update clinic.credits set void_at = now(), void_by = $2, void_why = 'روش پرداخت اصلاح شد' where id = $1", [x.id, s.id]);
    }
    return next;
  });
}

/** Payments are crossed out by the doctor, not by the person who took the money. In a closed month the line stays, and an entry of today takes it back. */
export async function voidLine(db: Db, s: Staff, table: "charges" | "payments" | "expenses", id: string, why: string) {
  if (s.role === "assistant" && table !== "charges") throw new Refused("خط زدن پرداخت با پزشک است.");
  if (why.trim().length < 3) throw new Refused("دلیل را بنویسید.");
  await transaction(db, async (c) => {
    const at = isId(id) ? await one<{ day: string; office: string | null; patient: string | null }>(c, `select day, office, ${table === "expenses" ? "null" : "patient_id"} as patient from clinic.${table} where id = $1`, [id]) : undefined;
    if (at?.office && table === "payments") await hold.day(c, at.office, at.day);
    if (at?.patient) await hold.patient(c, at.patient);
    if (at?.office) mayWorkAt(s, at.office);
    if (at && (await isShut(c, at.day))) return void (await takeBackToday(c, s, table, id, why.trim()));
    if (table === "payments") {
      const row = await dropPayment(c, s, id, why.trim());
      // A gift card is sold as one thing: its bill and its payment are crossed out together, and only while nobody has used it.
      if (row.note?.startsWith("card:")) {
        if (!(await one(c, "update clinic.cards set state = 'ended', ended_at = now(), updated_at = now() where id = $1 and state = 'active' returning 1", [row.note.slice(5)]))) throw new Refused("این کارت هدیه استفاده شده است و فروشش خط نمی‌خورد.");
        // A gift that was to arrive on another day no longer does.
        await c.query("select clinic.settle('gift:' || id, null, 'stopped') from clinic.gifts where card_id = $1", [row.note.slice(5)]);
        await c.query("update clinic.charges set void_at = now(), void_by = $5, void_why = $6 where id = (select id from clinic.charges where patient_id = $1 and day = $2 and toman = $3 and label = $4 and void_at is null order by at desc limit 1)", [row.patient_id, row.day, row.toman, GIFT, s.id, why.trim()]);
      }
      await tell(c, { kind: "void", about: id, office: row.office as OfficeId, toman: row.toman, day: row.day, link: `/clinic/patients/${row.patient_id}`, staff: s.id, detail: { why: why.trim().slice(0, 120) } });
      return;
    }
    const row = (await crossOut(c, table, s, id, why)) as { office?: string | null; treatment_id?: string | null; label?: string; kind?: string };
    if (row.office) mayWorkAt(s, row.office);
    if (table === "expenses") await loosen(c, "expense_id", id, s.id);
    if (table === "charges" && row.label === GIFT) throw new Refused("فروش کارت هدیه با خط زدن پرداخت آن برمی‌گردد.");
    if (row.treatment_id && s.role !== "doctor") throw new Refused("این هزینه به یک درمان وصل است و فقط پزشک می‌تواند آن را خط بزند.");
    if (table === "charges" && row.kind === "opening" && s.role === "assistant") throw new Refused("مانده‌ی از پیش را پزشک خط می‌زند.");
  });
}
/** The other half of a line in a closed month: the same with its sign turned, dated today, pointing at the old one. */
async function takeBackToday(c: Q, s: Staff, table: "charges" | "payments" | "expenses", id: string, why: string) {
  if (s.role === "assistant") throw new Refused("این ماه بسته شده است. اصلاح آن با پزشک است.");
  if (await one(c, `select 1 from clinic.${table} where corrects = $1 and void_at is null`, [id])) throw new Refused("این مورد قبلاً اصلاح شده است.");
  if (!(await one(c, `select 1 from clinic.${table} where id = $1 and void_at is null`, [id]))) throw new Refused("این مورد قبلاً خط خورده است.");
  const made = table === "expenses"
    ? await one<{ id: string; toman: number; office: string | null }>(c, "insert into clinic.expenses (office, day, kind, label, toman, staff_id, payee, account_id, corrects) select office, $2, kind, left('اصلاح: ' || label, 120), -toman, $3, payee, account_id, id from clinic.expenses where id = $1 returning id, toman, office", [id, today(), s.id])
    : table === "charges"
      ? await one<{ id: string; toman: number; office: string | null }>(c, "insert into clinic.charges (patient_id, visit_id, office, day, label, toman, staff_id, kind, why, corrects, item) select patient_id, visit_id, office, $2, left('اصلاح: ' || label, 120), -toman, $3, 'fix', $4, id, item from clinic.charges where id = $1 returning id, toman, office", [id, today(), s.id, why])
      : await one<{ id: string; toman: number; office: string | null }>(c, "insert into clinic.payments (patient_id, visit_id, office, day, method, toman, staff_id, account_id, note, corrects) select patient_id, visit_id, office, $2, method, -toman, $3, account_id, $4, id from clinic.payments where id = $1 returning id, toman, office", [id, today(), s.id, `اصلاح: ${why}`]);
  if (table === "payments") await undo(c, id, s.id, why);
  if (table === "payments") await tell(c, { kind: "void", about: made!.id, office: made!.office as OfficeId, toman: Math.abs(made!.toman), staff: s.id, detail: { why: why.slice(0, 120) } });
  await log(c, s.id, `${table}.fix`, { detail: { id, why } });
}
/** The bill of a treatment that is crossed out goes with it, also when its month is closed. */
export async function dropBillOf(c: Q, s: Staff, treatment: string, why: string) {
  for (const x of await many<{ id: string; day: string }>(c, "select id, day from clinic.charges where treatment_id = $1 and void_at is null", [treatment])) {
    if (await isShut(c, x.day)) await takeBackToday(c, s, "charges", x.id, why);
    else await c.query("update clinic.charges set void_at = now(), void_by = $2, void_why = $3 where id = $1", [x.id, s.id, why]);
  }
}

/* what waits for the doctor */
export type Ask = { id: string; kind: "discount" | "expense" | "refund"; office: OfficeId; patient_id: string | null; name: string | null; toman: number; why: string; by: string; at: Date };
async function askHer(c: Q, s: Staff, x: { kind: Ask["kind"]; office: string; patient?: string; toman: number; why: string; input: object }) {
  const same = await one(c, "select 1 from clinic.money_asks where kind = $1 and staff_id = $2 and toman = $3 and patient_id is not distinct from $4::uuid and state = 'waiting'", [x.kind, s.id, x.toman, x.patient ?? null]);
  if (same) throw new Refused("همین درخواست منتظر تأیید پزشک است.");
  const { id } = (await one<{ id: string }>(c, "insert into clinic.money_asks (kind, office, patient_id, toman, why, input, staff_id) values ($1, $2, $3, $4, $5, $6, $7) returning id", [x.kind, x.office, x.patient ?? null, x.toman, x.why.trim().slice(0, 200), JSON.stringify(x.input), s.id]))!;
  await tellApproval(c, id);
  await log(c, s.id, "money.ask", { patient: x.patient, detail: { kind: x.kind, toman: x.toman } });
}
export const moneyAsks = (q: Q, s: Staff) => many<Ask>(q, `select a.id, a.kind, a.office, a.patient_id, p.name, a.toman, a.why, s.name as by, a.at from clinic.money_asks a join clinic.staff s on s.id = a.staff_id left join clinic.patients p on p.id = a.patient_id where a.state = 'waiting' and a.office = any($1) ${s.role === "assistant" ? "and a.staff_id = $2" : "and $2::uuid is not null"} order by a.at`, [s.offices, s.id]);
/** Her yes does it in the asker's name, with hers beside it. A second yes, from another window, finds nothing left to do. */
export async function answerMoney(db: Db, s: Staff, id: string, yes: boolean) {
  if (s.role !== "doctor") throw new Refused("این تأیید با پزشک است.");
  return transaction(db, async (c) => {
    const a = isId(id) ? await one<{ kind: Ask["kind"]; office: string; patient_id: string | null; toman: number; why: string; input: Record<string, unknown>; staff_id: string }>(c, "update clinic.money_asks set state = $2, closed_by = $3, closed_at = now() where id = $1 and state = 'waiting' returning kind, office, patient_id, toman, why, input, staff_id", [id, yes ? "yes" : "no", s.id]) : undefined;
    if (!a) throw new Refused("این درخواست قبلاً بسته شده است.");
    await log(c, s.id, yes ? "money.yes" : "money.no", { patient: a.patient_id ?? undefined, detail: { kind: a.kind, toman: a.toman } });
    // If her yes cannot be carried out after all, this goes back with it.
    await tellApproval(c, id);
    if (!yes) return a.kind;
    if (a.kind === "discount") {
      await hold.patient(c, a.patient_id!);
      const visit = (a.input.visit as string | null) ?? null, bill = await billOf(c, a.patient_id!, visit);
      if (a.toman > bill.net && !visit) await takeOff(c, { patient: a.patient_id!, visit, office: a.office, toman: a.toman, why: a.why, staff: a.staff_id, by: s.id });
      else if (a.toman > bill.net) throw new Refused("صورت‌حساب کوچک‌تر شده و این تخفیف از آن بیشتر است.");
      else await takeOff(c, { patient: a.patient_id!, visit, office: a.office, toman: a.toman, why: a.why, staff: a.staff_id, by: s.id });
    } else if (a.kind === "refund") await giveBack(c, { payment: String(a.input.payment), toman: a.toman, method: a.input.method as string | null, why: a.why, bill: a.input.bill !== false, staff: a.staff_id });
    else await writeExpense(c, a.staff_id, a.input as unknown as NewExpense & { toman: number });
    return a.kind;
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
export type Close = { office: OfficeId; day: string; expected: Takings; counted: Takings; parts: Parts; note: string | null; by: string | null; at: Date };
export const closeOf = (q: Q, office: OfficeId, day: string) =>
  one<Close>(q, "select x.office, x.day, x.expected, x.counted, x.parts, x.note, x.at, s.name as by from clinic.closes x left join clinic.staff s on s.id = x.staff_id where x.office = $1 and x.day = $2", [office, day]);
/** The day closed by what came in each way. What was counted beside the drawer's own money is worked out from it. */
export async function closeDay(db: Db, s: Staff, office: string, day: string, counted: Takings, note: string) {
  if (Object.values(counted).some((n) => !Number.isSafeInteger(n))) throw new Refused("مبلغ‌ها را وارد کنید. اگر چیزی نبوده، صفر بنویسید.");
  await closeTills(db, s, office, day, (tills) => tills.map((t) => {
    const same = tills.filter((x) => x.kind === t.kind), first = same[0]!.id === t.id;
    return { account: t.id, counted: t.kind === "box" || !first ? t.expected : t.expected + counted[t.kind as Method] - same.reduce((n, x) => n + x.taken, 0) };
  }), note, false);
}
/** Recent working days with money in them that nobody has closed. */
export const openDays = (q: Q, offices: readonly OfficeId[], now = today()) =>
  many<{ office: OfficeId; day: string }>(q, "select distinct m.office, m.day from clinic.payments m where m.office = any($1) and m.day < $2 and m.day >= $2::date - 14 and m.void_at is null and m.method <> 'credit' and not exists (select 1 from clinic.closes c where c.office = m.office and c.day = m.day) order by 2 desc", [offices, now]);

/* spending */
export type NewExpense = { office: string | null; day: string; kind: string; label: string; toman: number | null; payee?: string | null; account?: string | null; ref?: string | null; paper?: string | null };
/** Inside a transaction of the caller, who has already looked at who may do this. */
export async function writeExpense(c: Q, staff: string, e: NewExpense & { toman: number }, more: { obligation?: string; import?: string } = {}) {
  if (e.office) await hold.day(c, e.office, e.day);
  await mustBeOpen(c, e.day);
  return (await one<{ id: string }>(c, "insert into clinic.expenses (office, day, kind, label, toman, staff_id, payee, account_id, ref, paper_id, obligation_id, import_id) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning id",
    [e.office, e.day, e.kind, e.label.trim().slice(0, 120), e.toman, staff, e.payee?.trim().slice(0, 80) || null, e.account ?? null, e.ref?.trim().slice(0, 40) || null, isId(e.paper) ? e.paper : null, more.obligation ?? null, more.import ?? null]))!.id;
}
/** What an assistant spends comes out of the small-cash box, or out of the drawer when the box is empty. Above her limit it waits for the doctor. */
export async function addExpense(db: Db, s: Staff, e: NewExpense): Promise<Asked> {
  if (e.office) mayWorkAt(s, e.office);
  else if (s.role === "assistant") throw new Refused("مطب را انتخاب کنید.");
  const n = whole(e.toman);
  if (n <= 0 || !e.label.trim() || !isExpenseKind(e.kind)) throw new Refused("شرح، نوع و مبلغ را وارد کنید.");
  if (!isDay(e.day) || e.day > today()) throw new Refused("روز درست نیست.");
  return transaction(db, async (c) => {
    let account = e.account ?? null;
    if (account) { const a = await accountOf(c, account); if (!a || (a.office && !s.offices.includes(a.office)) || (s.role === "assistant" && a.kind !== "cash" && a.kind !== "box")) throw new Refused("این حساب برای این هزینه نیست."); }
    else if (s.role === "assistant") account = ((await dayTills(c, e.office as OfficeId, today())).find((t) => t.id === boxOf(e.office!))?.expected ?? 0) >= n ? boxOf(e.office!) : await accountFor(c, e.office!, "cash");
    if (e.paper && isId(e.paper) && (await one(c, "select 1 from clinic.expenses where paper_id = $1 and void_at is null", [e.paper]))) throw new Refused("هزینه‌ی این عکس قبلاً ثبت شده است.");
    const full = { ...e, toman: n, account }, limit = (await finance(c)).petty;
    if (s.role === "assistant" && n > limit) { await askHer(c, s, { kind: "expense", office: e.office!, toman: n, why: e.label, input: full }); return { asked: true }; }
    const id = await writeExpense(c, s.id, full);
    await log(c, s.id, "expense.add", { detail: { toman: n, kind: e.kind } });
    return { asked: false, id };
  });
}
export type Expense = { id: string; office: OfficeId | null; day: string; kind: ExpenseKind; label: string; toman: number; by: string | null; void_at: Date | null; payee: string | null; account: string | null; paper: string | null; ref: string | null };
export const expensesIn = (q: Q, offices: readonly OfficeId[], first: string, last: string, shared: boolean) =>
  many<Expense>(q, "select e.id, e.office, e.day, e.kind, e.label, e.toman, s.name as by, e.void_at, e.payee, a.name as account, e.paper_id as paper, e.ref from clinic.expenses e left join clinic.staff s on s.id = e.staff_id left join clinic.accounts a on a.id = e.account_id where e.day between $1 and $2 and (e.office = any($3) or (e.office is null and $4)) order by e.day desc, e.at desc", [first, last, offices, shared]);

export type Obligation = { id: string; office: OfficeId | null; label: string; due: string; every: Period; toman: number | null; kind: ExpenseKind | null; payee: string | null };
export const obligations = (q: Q, offices: readonly OfficeId[], shared: boolean) =>
  many<Obligation>(q, "select id, office, label, due, every, toman, kind, payee from clinic.obligations where active and (office = any($1) or (office is null and $2)) order by due", [offices, shared]);
export async function addObligation(db: Db, s: Staff, o: { office: string | null; label: string; due: string | null; every: string; toman: number | null; kind?: string; payee?: string }) {
  if (s.role === "assistant") throw new Refused("این کار با پزشک است.");
  if (o.label.trim().length < 2 || !o.due || !Object.hasOwn(periods, o.every)) throw new Refused("شرح و تاریخ را وارد کنید، مثل ۱۴۰۵/۱۱/۰۱.");
  await db.query("insert into clinic.obligations (office, label, due, every, toman, on_day, kind, payee) values ($1, $2, $3, $4, $5, $6, $7, $8)", [o.office, o.label.trim().slice(0, 120), o.due, o.every, o.toman, persianParts(o.due)[2], o.kind && isExpenseKind(o.kind) ? o.kind : null, o.payee?.trim().slice(0, 80) || null]);
}
/** Done: the payment becomes an expense, and the next date is set from the due date, not from today. */
export async function settle(db: Db, s: Staff, id: string, toman: number | null, kind: string, account: string | null = null) {
  if (s.role === "assistant") throw new Refused("این کار با پزشک است.");
  await transaction(db, async (c) => {
    const o = isId(id) ? await one<Obligation & { on_day: number | null }>(c, "select id, office, label, due, every, toman, on_day, kind, payee from clinic.obligations where id = $1 and active for update", [id]) : undefined;
    if (!o) throw new Refused("پیدا نشد.");
    if (toman && whole(toman) < 0) throw new Refused("مبلغ درست نیست.");
    if (toman) await writeExpense(c, s.id, { office: o.office, day: today(), kind: isExpenseKind(kind) ? kind : o.kind ?? "other", label: o.label, toman, payee: o.payee, account: account && (await accountOf(c, account)) ? account : null }, { obligation: o.id });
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
    one<{ n: number }>(q, "select coalesce(sum(toman), 0)::bigint as n from clinic.charges where office = any($1) and day between $2 and $3 and void_at is null and kind <> 'opening'", [offices, first, last]),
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
