/** What goes out: lists for a spreadsheet, the accountant's journal, and a closed month as one file. Whoever is not the doctor gets no patient's name and no treatment. */
import { expenseKinds, GIFT, methodName, NEUTRAL, VISIT, type ExpenseKind, type Method } from "@/content/money";
import { doctor as she, offices as facts, type OfficeId } from "@/content/practice";
import { doctorOnly } from "./access";
import { inHand } from "./accounts";
import { finance, hold, idOf, isDay, receiptNo, shutMonths, tell } from "./books";
import { addDays, addPersianMonths, clockNow, faDigits, latinDigits, monthName, persianMonth, shortDay, today } from "./days";
import { many, one, transaction, type Db, type Q } from "./db";
import { budgets, months, received } from "./finance";
import { agreements } from "./instalments";
import { mailOn } from "./mail";
import { itemName } from "./pricebook";
import { share } from "./receipts";
import { Refused } from "./refused";
import type { Cell, Sheet } from "./sheets";
import { log, type Staff } from "./staff";

export const outs = { payments: "دریافت‌ها", bills: "صورت‌حساب‌ها", expenses: "هزینه‌ها", journal: "دفتر روزنامه", pack: "بسته‌ی ماه" } as const;
export type Out = keyof typeof outs;
/** Persian dates with plain digits sort and filter in every spreadsheet. */
const day = (d: string) => latinDigits(shortDay(d)), place = (o: OfficeId | null) => (o ? facts[o].name : "هر دو مطب");
type Span = { from: string; to: string; offices: readonly OfficeId[]; names: boolean };
const all = (s: Span) => s.offices.length > 1;

async function payments(q: Q, x: Span): Promise<Sheet> {
  const rows = await many<{ day: string; at: Date; office: OfficeId; name: string; method: Method | "credit"; account: string | null; ref: string | null; toman: number; year: number | null; series: string; n: number; refund: boolean; fix: boolean }>(q, `select m.day, m.at, m.office, p.name, m.method, a.name as account, m.ref, m.toman, r.year, r.series, r.n, m.refund_of is not null or (m.toman < 0 and m.corrects is null) as refund, m.corrects is not null as fix from clinic.payments m join clinic.patients p on p.id = m.patient_id
    left join clinic.accounts a on a.id = coalesce(m.account_id, clinic.till(m.office, m.method)) left join clinic.receipts r on r.id = m.receipt_id where m.void_at is null and m.office = any($1) and m.day between $2 and $3 order by m.day, m.at`, [x.offices, x.from, x.to]);
  const head = ["تاریخ", "ساعت", "رسید", "مطب", ...(x.names ? ["بیمار"] : []), "روش", "حساب", "پیگیری", "مبلغ، تومان", "توضیح"];
  return { name: outs.payments, head, sums: [head.indexOf("مبلغ، تومان")], rows: rows.map((r) => [day(r.day), clockNow(r.at), r.year ? latinDigits(receiptNo({ year: r.year, series: r.series, n: r.n })) : "", place(r.office), ...(x.names ? [r.name] : []), methodName[r.method], r.account ?? "", r.ref ?? "", r.toman, r.refund ? "برگشت پول" : r.fix ? "اصلاح ثبت قبلی" : ""]) };
}
async function bills(q: Q, x: Span): Promise<Sheet> {
  const rows = await many<{ day: string; office: OfficeId; name: string; label: string; item: string | null; qty: number; toman: number; kind: string; why: string | null }>(q, `select c.day, c.office, p.name, c.label, coalesce(t.item, c.item) as item, c.qty, c.toman, c.kind, c.why from clinic.charges c join clinic.patients p on p.id = c.patient_id left join clinic.treatments t on t.id = c.treatment_id
    where c.void_at is null and c.office = any($1) and c.day between $2 and $3 order by c.day, c.at`, [x.offices, x.from, x.to]);
  const plain = (r: (typeof rows)[number]) => (r.kind === "discount" ? "تخفیف" : r.kind === "opening" ? r.label : r.label === VISIT || r.label === GIFT ? r.label : NEUTRAL), head = ["تاریخ", "مطب", ...(x.names ? ["بیمار"] : []), "شرح", "تعداد", "مبلغ، تومان", ...(x.names ? ["دلیل"] : [])];
  return { name: outs.bills, head, sums: [head.indexOf("مبلغ، تومان")], rows: rows.map((r) => [day(r.day), place(r.office), ...(x.names ? [r.name] : []), x.names ? r.label || (r.item ? itemName(r.item) : "") : plain(r), r.qty, r.toman, ...(x.names ? [r.why ?? ""] : [])]) };
}
async function expenses(q: Q, x: Span): Promise<Sheet> {
  const rows = await many<{ day: string; office: OfficeId | null; kind: ExpenseKind; label: string; payee: string | null; account: string | null; ref: string | null; toman: number; paper: boolean }>(q, "select e.day, e.office, e.kind, e.label, e.payee, a.name as account, e.ref, e.toman, e.paper_id is not null as paper from clinic.expenses e left join clinic.accounts a on a.id = e.account_id where e.void_at is null and (e.office = any($1) or (e.office is null and $4)) and e.day between $2 and $3 order by e.day, e.at", [x.offices, x.from, x.to, all(x)]);
  return { name: outs.expenses, head: ["تاریخ", "مطب", "نوع", "شرح", "به چه کسی", "از حساب", "پیگیری", "مبلغ، تومان", "عکس فاکتور"], sums: [7], rows: rows.map((r) => [day(r.day), place(r.office), expenseKinds[r.kind], r.label, r.payee ?? "", r.account ?? "", r.ref ?? "", r.toman, r.paper ? "دارد" : ""]) };
}
type Side = { day: string; at: Date; what: string; debit: string; credit: string; toman: number; ref: string; office: OfficeId | null };
/**
 * Every movement twice, as an accountant writes it: what it went to and what it came from. A bill is income when it is
 * written; the money for it settles what patients owe. A sum below zero is the same movement the other way round.
 */
export async function journal(q: Q, x: Span): Promise<Side[]> {
  const v = [x.offices, x.from, x.to], [bill, paid, spent, moved, counted] = await Promise.all([
    many<{ day: string; at: Date; office: OfficeId; label: string; kind: string; toman: number }>(q, "select day, at, office, label, kind, toman from clinic.charges where void_at is null and office = any($1) and day between $2 and $3", v),
    many<{ day: string; at: Date; office: OfficeId; method: string; toman: number; account: string | null; gift: number; year: number | null; series: string; n: number }>(q, `select m.day, m.at, m.office, m.method, m.toman, a.name as account, r.year, r.series, r.n, (select coalesce(sum(u.toman), 0) from clinic.credit_uses u join clinic.credits k on k.id = u.credit_id where u.payment_id = m.id and u.void_at is null and k.kind = 'card' and m.method = 'credit')::bigint as gift
      from clinic.payments m left join clinic.accounts a on a.id = coalesce(m.account_id, clinic.till(m.office, m.method)) left join clinic.receipts r on r.id = m.receipt_id where m.void_at is null and m.office = any($1) and m.day between $2 and $3`, v),
    many<{ day: string; at: Date; office: OfficeId | null; kind: ExpenseKind; label: string; toman: number; account: string | null; ref: string | null }>(q, "select e.day, e.at, e.office, e.kind, e.label, e.toman, a.name as account, e.ref from clinic.expenses e left join clinic.accounts a on a.id = e.account_id where e.void_at is null and (e.office = any($1) or (e.office is null and $4)) and e.day between $2 and $3", [...v, all(x)]),
    many<{ day: string; at: Date; from: string | null; to: string | null; toman: number; ref: string | null; office: OfficeId | null }>(q, "select t.day, t.at, a.name as from, b.name as to, t.toman, t.ref, coalesce(a.office, b.office) as office from clinic.transfers t left join clinic.accounts a on a.id = t.from_id left join clinic.accounts b on b.id = t.to_id where t.void_at is null and t.day between $2 and $3 and (a.office = any($1) or b.office = any($1) or (coalesce(a.office, b.office) is null and cardinality($1::text[]) > 1))", v),
    many<{ day: string; at: Date; office: OfficeId; name: string; off: number }>(q, "select c.day, c.at, c.office, p.value ->> 'name' as name, ((p.value ->> 'counted')::bigint - (p.value ->> 'expected')::bigint) as off from clinic.closes c cross join lateral jsonb_each(c.parts) p where c.office = any($1) and c.day between $2 and $3 and p.value ->> 'kind' in ('cash', 'box') and p.value ->> 'counted' <> p.value ->> 'expected'", v),
  ]);
  const out: Side[] = [], put = (s: Omit<Side, "debit" | "credit" | "toman">, debit: string, credit: string, n: number) => { if (n) out.push({ ...s, debit: n > 0 ? debit : credit, credit: n > 0 ? credit : debit, toman: Math.abs(n) }); };
  const OWED = "بیماران";
  for (const c of bill) { const s = { day: c.day, at: c.at, office: c.office, ref: "" }; if (c.kind === "discount") put({ ...s, what: "تخفیف" }, OWED, "تخفیف‌ها", c.toman); else if (c.kind === "opening") put({ ...s, what: "مانده از پیش" }, OWED, "مانده‌ی اول دوره", c.toman); else if (c.label === GIFT) put({ ...s, what: "فروش کارت هدیه" }, OWED, "پیش‌دریافت کارت هدیه", c.toman); else put({ ...s, what: c.label === VISIT ? VISIT : NEUTRAL }, OWED, "درآمد خدمات", c.toman); }
  for (const p of paid) {
    const s = { day: p.day, at: p.at, office: p.office, ref: p.year ? latinDigits(receiptNo({ year: p.year, series: p.series, n: p.n })) : "" };
    if (p.method === "credit") { put({ ...s, what: "پرداخت با کارت هدیه" }, "پیش‌دریافت کارت هدیه", OWED, p.gift); put({ ...s, what: "پرداخت با اعتبار باشگاه" }, "هزینه‌ی باشگاه", OWED, p.toman - p.gift); }
    else put({ ...s, what: p.toman < 0 ? "برگشت پول" : "دریافت" }, p.account ?? methodName[p.method as Method], OWED, p.toman);
  }
  for (const e of spent) put({ day: e.day, at: e.at, office: e.office, ref: e.ref ?? "", what: e.label }, `هزینه: ${expenseKinds[e.kind]}`, e.account ?? "پرداخت از حساب پزشک", e.toman);
  for (const t of moved) put({ day: t.day, at: t.at, office: t.office, ref: t.ref ?? "", what: t.to ? "جابه‌جایی پول" : "برداشت پزشک" }, t.to ?? "برداشت پزشک", t.from ?? "سرمایه‌ی پزشک", t.toman);
  for (const c of counted) put({ day: c.day, at: c.at, office: c.office, ref: "", what: `شمارش ${c.name}` }, c.name, "کسری و اضافه‌ی صندوق", c.off);
  return out.sort((a, b) => (a.day === b.day ? a.at.getTime() - b.at.getTime() : a.day < b.day ? -1 : 1));
}
const journalSheet = (list: readonly Side[]): Sheet => ({ name: outs.journal, head: ["سند", "تاریخ", "شرح", "حساب", "بدهکار، تومان", "بستانکار، تومان", "مطب", "مرجع"], sums: [4, 5], rows: list.flatMap((s, i): Cell[][] => { const h = [String(i + 1), day(s.day), s.what], t = [place(s.office), s.ref]; return [[...h, s.debit, s.toman, null, ...t], [...h, s.credit, null, s.toman, ...t]]; }) });
async function summary(q: Q, x: Span): Promise<Sheet> {
  const n = await numbersOf(q, x.offices, x.from, x.to), rows: Cell[][] = [["دریافتی", n.income], ...x.offices.map((o): Cell[] => [`دریافتی ${facts[o].name}`, n.by[o] ?? 0]), ["هزینه", n.spent], ...Object.entries(n.kinds).map(([k, v]): Cell[] => [`هزینه: ${expenseKinds[k as ExpenseKind]}`, v!]), ["دریافتی منهای هزینه", n.left], ["صورت‌حساب‌ها، پس از تخفیف", n.billed - n.off], ["تخفیف‌ها", n.off], ["برداشت پزشک", n.drawn]];
  return { name: "خلاصه", note: `مطب ${she.name}، ${monthName(x.from)}. همه‌ی مبلغ‌ها به تومان است.`, head: ["شرح", "تومان"], rows };
}
async function closesSheet(q: Q, x: Span): Promise<Sheet> {
  const rows = await many<{ day: string; office: OfficeId; name: string; expected: number; counted: number; why: string | null }>(q, "select c.day, c.office, p.value ->> 'name' as name, (p.value ->> 'expected')::bigint as expected, (p.value ->> 'counted')::bigint as counted, coalesce(p.value ->> 'why', c.note) as why from clinic.closes c cross join lateral jsonb_each(c.parts) p where c.office = any($1) and c.day between $2 and $3 order by c.day, c.office, 3", [x.offices, x.from, x.to]);
  return { name: "بستن روزها", head: ["تاریخ", "مطب", "حساب", "باید باشد", "شمرده شد", "اختلاف", "دلیل"], sums: [5], rows: rows.map((r) => [day(r.day), place(r.office), r.name, r.expected, r.counted, r.counted - r.expected, r.counted === r.expected ? "" : r.why ?? ""]) };
}
export async function sheetsFor(q: Q, s: Staff, what: Out, from: string, to: string, names: boolean, office: OfficeId | null = null): Promise<Sheet[]> {
  if (s.role === "assistant") throw new Refused("خروجی گرفتن با پزشک است.");
  const x: Span = { from, to, offices: office ? [office] : s.offices, names: names && s.role === "doctor" };
  if (!isDay(from) || !isDay(to) || from > to || addDays(from, 800) < to) throw new Refused("بازه‌ی تاریخ درست نیست.");
  if (what === "payments") return [await payments(q, x)];
  if (what === "bills") return [await bills(q, x)];
  if (what === "expenses") return [await expenses(q, x)];
  if (what === "journal") return [journalSheet(await journal(q, x))];
  return packOf(q, x);
}
const packOf = async (q: Q, x: Span): Promise<Sheet[]> => Promise.all([summary(q, x), payments(q, x), bills(q, x), expenses(q, x), journal(q, x).then(journalSheet), closesSheet(q, x)]);
/** The month for someone outside: both offices, no name of a patient, no treatment. */
export const accountantPack = (q: Q, first: string) => packOf(q, { from: first, to: persianMonth(first)[1], offices: ["karaj", "tehran"], names: false });
export const packName = (first: string) => `month-${latinDigits(shortDay(first)).slice(0, 7).replace("/", "-")}`;

/* closing a month */
export type Numbers = { income: number; by: Partial<Record<OfficeId, number>>; spent: number; kinds: Partial<Record<ExpenseKind, number>>; left: number; billed: number; off: number; drawn: number };
export async function numbersOf(q: Q, offices: readonly OfficeId[], from: string, _to: string): Promise<Numbers> { const [m] = await months(q, offices, 1, from); const { income, by, spent, kinds, left, billed, off, drawn } = m!; return { income, by, spent, kinds, left, billed, off, drawn }; }
export type Loose = { text: string; href: string };
/** What is still open in a month. It can be closed all the same, but nobody should do it without knowing. */
export async function looseIn(q: Q, first: string): Promise<Loose[]> {
  const [, last] = persianMonth(first), out: Loose[] = [], n = async (sql: string) => (await one<{ n: number }>(q, sql, [first, last]))!.n;
  const [days, off, bank, asks] = [await n("select count(*)::int as n from (select distinct m.office, m.day from clinic.payments m where m.void_at is null and m.method <> 'credit' and m.day between $1 and $2 and not exists (select 1 from clinic.closes c where c.office = m.office and c.day = m.day)) x"), await n("select count(*)::int as n from clinic.closes where day between $1 and $2 and counted <> expected"), await n("select count(*)::int as n from clinic.bank_lines where state = 'open' and day between $1 and $2"), await n("select count(*)::int as n from clinic.money_asks where state = 'waiting' and (at at time zone 'Asia/Tehran')::date between $1 and $2")];
  if (days) out.push({ text: `${faDigits(days)} روز بسته نشده است`, href: "/clinic/money?view=day" });
  if (off) out.push({ text: `${faDigits(off)} روز اختلاف داشته است`, href: "/clinic/money?view=look" });
  if (bank) out.push({ text: `${faDigits(bank)} ردیف بانک بررسی نشده است`, href: "/clinic/money?view=bank" });
  if (asks) out.push({ text: `${faDigits(asks)} درخواست منتظر تأیید شماست`, href: "/clinic/money?view=look" });
  return out;
}
export async function shutMonth(db: Db, s: Staff, first: string) {
  doctorOnly(s);
  if (!isDay(first) || persianMonth(first)[0] !== first) throw new Refused("ماه درست نیست.");
  const [, last] = persianMonth(first);
  if (last >= today()) throw new Refused("ماه هنوز تمام نشده است.");
  await transaction(db, async (c) => {
    // Waits for everyone who is writing at this moment. Whoever comes after finds the month closed.
    await hold.months(c);
    if (await one(c, "select 1 from clinic.month_closes where first = $1", [first])) throw new Refused("این ماه قبلاً بسته شده است.");
    await c.query("insert into clinic.month_closes (first, last, numbers, staff_id) values ($1, $2, $3, $4)", [first, last, JSON.stringify(await numbersOf(c, ["karaj", "tehran"], first, last)), s.id]);
    await log(c, s.id, "month.close", { detail: { month: monthName(first) } });
  });
}
/** Sends the accountant a private link to the month, after the doctor has pressed for it. Without email, the link is hers to hand over. */
export async function sendPack(db: Db, s: Staff, first: string): Promise<{ url: string; sent: string | null }> {
  doctorOnly(s);
  if (!(await one(db, "select 1 from clinic.month_closes where first = $1", [first]))) throw new Refused("اول ماه را ببندید تا عددهایی که حسابدار می‌بیند دیگر عوض نشود.");
  const to = (await finance(db)).accountant;
  return transaction(db, async (c) => {
    const { url } = await share(c, s, "month", first, to), mail = Boolean(to && mailOn());
    if (mail) await c.query("insert into clinic.outbox (kind, email, subject, body) values ('confirm', $1, $2, $3)", [to, `حساب ${monthName(first)}، مطب ${she.name}`, `سلام،\n\nحساب ${monthName(first)} مطب بسته شد. خلاصه و فایل اکسل آن اینجاست:\n${url}\n\nاین لینک تا سه هفته باز می‌شود. نام بیمار و درمان در آن نیست.`]);
    await log(c, s.id, "month.send", { detail: { month: monthName(first), to: to ?? "" } });
    return { url, sent: mail ? to : null };
  });
}
export const endShares = (db: Db, s: Staff, first: string) => { doctorOnly(s); return db.query("update clinic.shares set ended_at = now() where kind = 'month' and ref = $1 and ended_at is null", [first]); };
export const sharesOf = (q: Q, first: string) => many<{ to_email: string | null; until: Date; opens: number; opened_at: Date | null; created_at: Date }>(q, "select to_email, until, opens, opened_at, created_at from clinic.shares where kind = 'month' and ref = $1 and ended_at is null and until > now() order by created_at desc", [first]);
/** The month before this one, while it waits to be closed. */
export async function monthWaiting(q: Q, now = today()) {
  const first = addPersianMonths(persianMonth(now)[0], -1);
  if (await one(q, "select 1 from clinic.month_closes where first = $1", [first])) return null;
  return (await received(q, ["karaj", "tehran"], first, persianMonth(first)[1])).all ? first : null;
}

/* each morning, and on the first screen */
/** Looks once a day for what nobody pressed a button for. Each thing is told once. */
export async function moneyMorning(db: Db, now = today()) {
  const both = ["karaj", "tehran"] as const, set = await finance(db), month = monthName(now);
  for (const d of await many<{ id: string; patient_id: string; office: OfficeId; toman: number }>(db, `select v.id, v.patient_id, v.office, sum(m.toman)::bigint as toman from clinic.visits v join clinic.payments m on m.visit_id = v.id and m.void_at is null and m.method <> 'credit' where v.status = 'cancelled' and v.day >= $1::date - 60
      and (select coalesce(sum(toman), 0) from clinic.charges c where c.patient_id = v.patient_id and c.void_at is null) < (select coalesce(sum(toman), 0) from clinic.payments p where p.patient_id = v.patient_id and p.void_at is null) group by v.id having sum(m.toman) > 0`, [now])) await tell(db, { kind: "deposit", about: d.id, office: d.office, toman: d.toman, link: `/clinic/patients/${d.patient_id}` });
  for (const b of await budgets(db, both, now)) if (b.percent >= 90) await tell(db, { kind: "budget", about: `${month} ${b.kind}`, toman: b.spent, link: "/clinic/money?view=spent", detail: { name: b.name, percent: b.percent } });
  if (set.drawer) for (const t of await inHand(db, both, now)) if (t.kind === "cash" && t.expected > set.drawer) await tell(db, { kind: "drawer", about: `${t.id} ${persianMonth(now)[0]}`, office: t.office, toman: t.expected, link: "/clinic/money?view=bank", detail: { name: t.name } });
  // Something reached a closed month from the other copy of the clinic, which had not heard that it was closed.
  for (const m of (await shutMonths(db)).slice(0, 6)) { const n = await numbersOf(db, both, m.first, m.last), was = m.numbers as Numbers; if (n.income !== was.income || n.spent !== was.spent) await tell(db, { kind: "month", about: idOf(m.first, n.income, n.spent), toman: n.income - n.spent - was.left, day: m.first, link: "/clinic/money?view=report", detail: { month: monthName(m.first) } }); }
}
export type Need = { key: string; tone: "now" | "soon"; title: string; detail: string; href: string };
/** What the books want from this person today. */
export async function moneyNeeds(q: Q, s: Staff, now = today()): Promise<Need[]> {
  const out: Need[] = [];
  if (s.role === "doctor") {
    const a = await one<{ n: number; name: string }>(q, "select count(*)::int as n, min(s.name) as name from clinic.money_asks a join clinic.staff s on s.id = a.staff_id where a.state = 'waiting' and a.office = any($1)", [s.offices]);
    if (a?.n) out.push({ key: "money-asks", tone: "now", title: a.n === 1 ? `${a.name} منتظر تأیید شماست` : `${faDigits(a.n)} درخواست مالی منتظر تأیید شما`, detail: "تخفیف، برگشت پول یا هزینه", href: "/clinic/money?view=look" });
  }
  const late = (await agreements(q, s, now)).filter((x) => x.parts.some((p) => p.late || (p.left > 0 && p.due === now)));
  if (late.length) out.push({ key: "money-late", tone: "soon", title: late.length === 1 ? `قسط ${late[0]!.name} رسیده` : `${faDigits(late.length)} قسط رسیده یا گذشته`, detail: late.slice(0, 3).map((x) => x.name).join("، "), href: "/clinic/money?view=owed" });
  if (s.role !== "assistant") {
    const e = await one<{ n: number }>(q, "select count(*)::int as n from clinic.money_events where seen_at is null and at > now() - interval '60 days' and (office is null or office = any($1))", [s.offices]);
    if (e?.n) out.push({ key: "money-look", tone: "soon", title: `${faDigits(e.n)} مورد مالی برای دیدن`, detail: "خط‌خورده، برگشت، تخفیف یا اختلاف", href: "/clinic/money?view=look" });
  }
  if (s.role === "doctor") { const m = await monthWaiting(q, now); if (m) out.push({ key: "money-month", tone: "soon", title: `حساب ${monthName(m)} آماده‌ی بستن است`, detail: "بعد از بستن، برای حسابدار فرستاده می‌شود", href: `/clinic/money?view=report&part=months` }); }
  return out;
}
