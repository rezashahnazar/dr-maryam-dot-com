/** A receipt for every time money was taken: its number, what stands on it, and the private address it is sent with. */
import { NEUTRAL, VISIT, type Method } from "@/content/money";
import { doctor, offices, type OfficeId } from "@/content/practice";
import { mayOpen } from "./access";
import { hold, idOf, owedBy, receiptNo, seriesHere } from "./books";
import { faDigits, persianParts, shortDay, today } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { factsOf } from "./facts";
import { mailOn } from "./mail";
import { ORIGIN } from "./origin";
import { Refused } from "./refused";
import { log, secret, sha, type Staff } from "./staff";

/** The next number of this office, year and copy. The number is given inside the payment's own transaction, so one that failed leaves no gap. */
export async function giveNumber(c: Q, r: { office: string; day: string; patient: string; visit: string | null; toman: number; staff: string | null }) {
  const series = await seriesHere(c), [year] = persianParts(r.day);
  await hold.number(c, `${r.office} ${year} ${series}`);
  const { n } = (await one<{ n: number }>(c, "select coalesce(max(n), 0)::int + 1 as n from clinic.receipts where office = $1 and year = $2 and series = $3", [r.office, year, series]))!;
  // The id comes from the number, so the same receipt is one row wherever it is written down.
  const id = idOf("receipt", r.office, year, series, n);
  await c.query("insert into clinic.receipts (id, office, year, series, n, patient_id, visit_id, toman, staff_id) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)", [id, r.office, year, series, n, r.patient, r.visit, r.toman, r.staff]);
  return { id, no: receiptNo({ year, series, n }) };
}

export type ReceiptLine = { label: string; qty: number; toman: number };
export type Receipt = {
  id: string; no: string; office: OfficeId; day: string; name: string; patient: string; email: string | null;
  lines: ReceiptLine[]; paid: { method: Method | "credit"; toman: number; ref: string | null; void: boolean }[]; total: number;
  /** What had been paid of the same bill before this one, so that the numbers on the paper add up. */
  earlier: number;
  /** What is still owed after everything, today. */
  owed: number; state: "good" | "changed" | "void"; council: string | null; address: string; phone: string;
};
type Row = { id: string; office: OfficeId; year: number; series: string; n: number; patient_id: string; visit_id: string | null; at: Date; name: string; email: string | null };
/**
 * Everything that stands on a receipt. Without `names` it says only that medical services were given: a paper that lies on a
 * table at home should not tell what someone had done. The names come only when the patient asks for them.
 */
export async function receiptOf(q: Q, id: string, names = false): Promise<Receipt | null> {
  const r = isId(id) ? await one<Row>(q, "select r.id, r.office, r.year, r.series, r.n, r.patient_id, r.visit_id, r.at, p.name, p.email from clinic.receipts r join clinic.patients p on p.id = r.patient_id where r.id = $1", [id]) : undefined;
  if (!r) return null;
  const day = today(r.at), [paid, bill, owed, facts, before, older] = await Promise.all([
    many<Receipt["paid"][number]>(q, "select method, toman, ref, void_at is not null as void from clinic.payments where receipt_id = $1 order by void_at is not null, at, toman desc", [id]),
    many<{ label: string; qty: number; toman: number; kind: string }>(q, `select label, qty, toman, kind from clinic.charges where patient_id = $1 and void_at is null and ${r.visit_id ? "visit_id = $2" : "visit_id is null and day = $2::date"} order by kind = 'discount', at`, [r.patient_id, r.visit_id ?? day]),
    owedBy(q, r.patient_id), factsOf(q),
    one<{ n: number }>(q, `select coalesce(sum(m.toman), 0)::bigint as n from clinic.payments m where m.patient_id = $1 and m.void_at is null and m.receipt_id is distinct from $3 and m.at < $4 and ${r.visit_id ? "m.visit_id = $2" : "m.visit_id is null and m.day = $2::date"}`, [r.patient_id, r.visit_id ?? day, id, r.at]),
    // What was still open from other days when this money was taken.
    one<{ n: number }>(q, `select (coalesce((select sum(c.toman) from clinic.charges c where c.patient_id = $1 and c.void_at is null and c.at < $3 and ${r.visit_id ? "c.visit_id is distinct from $2" : "(c.visit_id is not null or c.day <> $2::date)"}), 0)
      - coalesce((select sum(m.toman) from clinic.payments m where m.patient_id = $1 and m.void_at is null and m.at < $3 and ${r.visit_id ? "m.visit_id is distinct from $2" : "(m.visit_id is not null or m.day <> $2::date)"}), 0))::bigint as n`, [r.patient_id, r.visit_id ?? day, r.at]),
  ]);
  const live = paid.filter((p) => !p.void), off = bill.filter((b) => b.toman < 0).reduce((n, b) => n + b.toman, 0), own = bill.filter((b) => b.toman > 0), known = (b: { label: string }) => b.label === VISIT;
  const lines: ReceiptLine[] = names ? own : [...(own.some(known) ? [{ label: VISIT, qty: 1, toman: own.filter(known).reduce((n, b) => n + b.toman, 0) }] : []), ...(own.some((b) => !known(b)) ? [{ label: NEUTRAL, qty: 1, toman: own.filter((b) => !known(b)).reduce((n, b) => n + b.toman, 0) }] : [])];
  if (off) lines.push({ label: "تخفیف", qty: 1, toman: off });
  // Money beyond this bill went to an older one, or stays for the next. Said out loud, so that the paper adds up.
  const total = live.reduce((n, p) => n + p.toman, 0), earlier = live.length && own.length ? before!.n : 0, over = live.length ? total + earlier - lines.reduce((n, l) => n + l.toman, 0) : 0, old = Math.min(Math.max(0, over), Math.max(0, older!.n));
  if (old) lines.push({ label: "مانده‌ی قبلی", qty: 1, toman: old });
  if (over - old > 0 && lines.length) lines.push({ label: "پیش‌پرداخت", qty: 1, toman: over - old });
  const o = offices[r.office], unit = facts.unit[r.office];
  return {
    id, no: receiptNo(r), office: r.office, day, name: r.name, patient: r.patient_id, email: r.email, lines: lines.map((l) => ({ label: l.label, qty: l.qty, toman: l.toman })), paid, total, earlier, owed,
    state: !live.length ? "void" : live.length < paid.length ? "changed" : "good", council: facts.council, address: `${o.address}${unit ? `، واحد ${faDigits(unit)}` : ""}`, phone: o.phone,
  };
}
export type Given = { id: string; no: string; office: OfficeId; day: string; toman: number; void: boolean };
export const receiptsFor = async (q: Q, patient: string, among: readonly OfficeId[], limit = 40): Promise<Given[]> =>
  (await many<{ id: string; office: OfficeId; year: number; series: string; n: number; at: Date; toman: number; void: boolean }>(q, `select r.id, r.office, r.year, r.series, r.n, r.at, coalesce((select sum(m.toman) from clinic.payments m where m.receipt_id = r.id and m.void_at is null), 0)::bigint as toman, not exists (select 1 from clinic.payments m where m.receipt_id = r.id and m.void_at is null) as void
    from clinic.receipts r where r.patient_id = $1 and r.office = any($2) order by r.at desc limit ${Math.trunc(limit)}`, [patient, among])).map((r) => ({ id: r.id, no: receiptNo(r), office: r.office, day: today(r.at), toman: r.toman, void: r.void }));
/** The receipt a person who works here may open. */
export async function openReceipt(q: Q, s: Staff, id: string, names = false) {
  const r = await receiptOf(q, id, names);
  if (!r || !s.offices.includes(r.office)) throw new Refused("رسید پیدا نشد.");
  await mayOpen(q, s, r.patient);
  return r;
}
export const fileName = (r: Pick<Receipt, "no">) => `receipt-${r.no.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/ک/g, "K").replace(/ت/g, "T").replace(/م/g, "M").replace(/[^\dKTM]+/g, "-")}`;

/* private addresses */
const DAYS = { receipt: 30, month: 21 } as const;
export async function share(q: Q, s: Staff, kind: keyof typeof DAYS, ref: string, email: string | null) {
  const token = secret();
  await q.query("insert into clinic.shares (token_hash, kind, ref, to_email, until, created_by) values ($1, $2, $3, $4, now() + make_interval(days => $5), $6)", [sha(token), kind, ref, email, DAYS[kind], s.id]);
  return { token, url: `${ORIGIN}/paper/${token}` };
}
export type Shared = { id: string; kind: "receipt" | "month"; ref: string; until: Date };
export const sharedBy = (q: Q, token: string) => (/^[\w-]{43}$/.test(token) ? one<Shared>(q, "select id, kind, ref, until from clinic.shares where token_hash = $1 and until > now() and ended_at is null", [sha(token)]) : Promise.resolve(undefined));
export const countOpen = (q: Q, id: string) => q.query("update clinic.shares set opens = opens + 1, opened_at = coalesce(opened_at, now()) where id = $1", [id]);
/** A receipt goes by email only when someone presses for it. The letter holds the amount and a private link, and nothing about treatment. */
export async function mailReceipt(db: Db, s: Staff, id: string, names = false) {
  const r = await openReceipt(db, s, id);
  if (!mailOn()) throw new Refused("ایمیل از اینجا فرستاده نمی‌شود. رسید را چاپ کنید یا خودتان بفرستید.");
  if (!r.email) throw new Refused("ایمیلی در پرونده نیست.");
  if (r.state === "void") throw new Refused("این رسید باطل شده است.");
  await transaction(db, async (c) => {
    const { url } = await share(c, s, "receipt", `${id}${names ? " names" : ""}`, r.email);
    // Goes out as a confirmation does. It belongs to no visit, so a change of the visit leaves it alone.
    await c.query("insert into clinic.outbox (kind, email, subject, body) values ('confirm', $1, $2, $3)", [r.email, `رسید پرداخت، مطب ${doctor.name}`, `سلام ${r.name}،\n\n${r.total.toLocaleString("fa-IR")} تومان در ${shortDay(r.day)} دریافت شد. شماره‌ی رسید: ${r.no}\n\nدیدن رسید:\n${url}\n\nاین لینک تا ${faDigits(DAYS.receipt)} روز باز می‌شود و فقط برای شماست.`]);
    await log(c, s.id, "receipt.mail", { patient: r.patient });
  });
}
