/**
 * How the practice is doing, in numbers that can each be opened down to the entries they are made of. Income is what was
 * really received, less what went back; what is only owed is shown apart. Club credit is no income.
 */
import { expenseKinds, isExpenseKind, isMethod, methodName, methods, VISIT, type ExpenseKind, type Method } from "@/content/money";
import { officeIds, offices as facts, type OfficeId } from "@/content/practice";
import { patientScope } from "./access";
import { finance, isDay, part, type Finance } from "./books";
import { addDays, addPersianMonths, clockNow, faDigits, monthName, persianMonth, today } from "./days";
import { many, one, type Q } from "./db";
import { agreements, dueNow, type Agreement } from "./instalments";
import { itemName } from "./pricebook";
import type { Staff } from "./staff";

const PAID = "from clinic.payments m where m.void_at is null and m.method <> 'credit' and m.office = any($1) and m.day between $2 and $3";
const SPENT = "from clinic.expenses e where e.void_at is null and (e.office = any($1) or (e.office is null and $4)) and e.day between $2 and $3";
type Many = readonly OfficeId[];
const shared = (o: Many) => o.length === officeIds.length;
export type Sum = { all: number; by: Partial<Record<OfficeId, number>> };
export async function received(q: Q, offices: Many, from: string, to: string): Promise<Sum> {
  const rows = await many<{ office: OfficeId; n: number }>(q, `select m.office, sum(m.toman)::bigint as n ${PAID} group by 1`, [offices, from, to]);
  return { all: rows.reduce((n, r) => n + r.n, 0), by: Object.fromEntries(rows.map((r) => [r.office, r.n])) };
}
export const receivedByDay = (q: Q, offices: Many, from: string, to: string) => many<{ day: string; toman: number }>(q, `select m.day, sum(m.toman)::bigint as toman ${PAID} group by 1 order by 1`, [offices, from, to]);
export const spentIn = async (q: Q, offices: Many, from: string, to: string) => (await one<{ n: number }>(q, `select coalesce(sum(e.toman), 0)::bigint as n ${SPENT}`, [offices, from, to, shared(offices)]))!.n;

/* the first look */
export type Home = {
  day: string; first: string; today: Sum; month: Sum; before: Sum; year: Sum; /** The same days of the month before and of the same month a year ago. */ spans: { before: [string, string]; year: [string, string] };
  spent: number; came: number; owed: { toman: number; people: number }; late: number; goals: Finance["targets"]; left: number;
};
export async function home(q: Q, s: Staff, now = today()): Promise<Home> {
  const [first, last] = persianMonth(now), before: [string, string] = [addPersianMonths(first, -1), addPersianMonths(now, -1)], year: [string, string] = [addPersianMonths(first, -12), addPersianMonths(now, -12)], o = s.offices;
  const [t, m, b, y, spent, came, owed, plans, set] = await Promise.all([received(q, o, now, now), received(q, o, first, now), received(q, o, ...before), received(q, o, ...year), spentIn(q, o, first, now),
    one<{ n: number }>(q, "select count(*)::int as n from clinic.visits where office = any($1) and day between $2 and $3 and status in ('arrived', 'done')", [o, first, now]), owing(q, s, now), agreements(q, s, now), finance(q)]);
  return { day: now, first, today: t, month: m, before: b, year: y, spans: { before, year }, spent, came: came!.n, owed: { toman: owed.reduce((n, x) => n + x.toman, 0), people: owed.length }, late: plans.reduce((n, a) => n + a.parts.filter((p) => p.late).reduce((k, p) => k + p.left, 0), 0), goals: set.targets, left: Math.max(0, daysOf(o, addDays(now, 1), last)) };
}
const daysOf = (o: Many, from: string, to: string) => { let n = 0; for (let d = from; d <= to; d = addDays(d, 1)) if (o.some((x) => facts[x].days.includes(new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }) as never))) n++; return n; };
/** How much more or less, in whole percent. Nothing to compare with gives nothing. */
export const change = (now: number, was: number) => (was > 0 ? Number((BigInt(now - was) * 100n) / BigInt(was)) : null);

/* who owes */
export type Owing = { id: string; name: string; mobile: string; email: string | null; office: OfficeId; toman: number; /** The day of the oldest thing not paid for. */ since: string; days: number; plan: Agreement | null; /** What should have been paid by now. */ due: number; asked: Date | null };
/** Everyone with something left to pay, the oldest first. A bill that is being paid in parts counts as late only by its own dates. */
export async function owing(q: Q, s: Staff, now = today()): Promise<Owing[]> {
  const [rows, plans] = await Promise.all([many<Omit<Owing, "plan" | "due" | "days">>(q, `with b as (select p.id, p.name, p.mobile, p.email, p.office, (select coalesce(sum(toman), 0) from clinic.payments m where m.patient_id = p.id and m.void_at is null) as paid, (select coalesce(sum(toman), 0) from clinic.charges c where c.patient_id = p.id and c.void_at is null) as bill
        from clinic.patients p where p.id in (select patient_id from clinic.charges where void_at is null) and ($1::text[] is not null) and ${patientScope(s, 1)})
      select b.id, b.name, b.mobile, b.email, coalesce(x.office, b.office) as office, (b.bill - b.paid)::bigint as toman, coalesce(x.day, $2::date) as since, (select max(u.at) from clinic.audit u where u.patient_id = b.id and u.action = 'money.asked') as asked
      from b left join lateral (select day, office from (select c.day, c.office, sum(c.toman) over (order by c.day, c.at, c.id) as run from clinic.charges c where c.patient_id = b.id and c.void_at is null) r where r.run > b.paid order by day limit 1) x on true
      where b.bill > b.paid order by since, toman desc`, [s.offices, now]), agreements(q, s, now)]);
  return rows.map((r) => { const plan = plans.find((a) => a.patient_id === r.id) ?? null; return { ...r, plan, due: plan ? Math.max(0, r.toman - plan.left) + dueNow(plan, now) : r.toman, days: Math.round((Date.parse(now) - Date.parse(r.since)) / 864e5) }; });
}
/** How old a debt is, in the four steps people act on. */
export const ages = [["fresh", "این هفته", 7], ["month", "تا یک ماه", 30], ["season", "تا سه ماه", 90], ["old", "بیشتر از سه ماه", Infinity]] as const;
export const ageOf = (days: number) => ages.find(([, , top]) => days <= top)![0];

/* the entries behind a number */
export type What = "in" | "bill" | "off" | "back" | "out" | "void" | "credit" | "move";
export const whatName: Record<What, string> = { in: "دریافتی‌ها", bill: "صورت‌حساب‌ها", off: "تخفیف‌ها", back: "برگشت پول", out: "هزینه‌ها", void: "خط‌خورده‌ها", credit: "پرداخت با اعتبار", move: "جابه‌جایی پول" };
export type Filter = { what: What; from: string; to: string; office?: OfficeId | null; way?: string | null; kind?: string | null; item?: string | null; link?: string | null; staff?: string | null };
export type Entry = { id: string; day: string; clock: string; title: string; sub: string; toman: number; href: string | null; /** Whose it is, when it is a patient's. */ patient: string | null };
export function readFilter(p: Record<string, string | undefined>, s: Staff, now = today()): Filter {
  const what = p.what && Object.hasOwn(whatName, p.what) ? (p.what as What) : "in", from = isDay(p.from) ? p.from : persianMonth(now)[0], to = isDay(p.to) && p.to >= from ? p.to : now;
  return { what, from, to, office: p.office && s.offices.includes(p.office as OfficeId) ? (p.office as OfficeId) : null, way: p.way && isMethod(p.way) ? p.way : null, kind: p.kind && isExpenseKind(p.kind) ? p.kind : null, item: p.item?.slice(0, 60) || null, link: p.link?.slice(0, 60) ?? null, staff: p.staff?.slice(0, 40) || null };
}
export const filterUrl = (f: Partial<Filter> & { what: What }) => `/clinic/money?${new URLSearchParams(Object.entries({ view: "rows", ...f }).flatMap(([k, v]) => (v || (k === "link" && v === "") ? [[k, String(v)]] : [])))}`;
const TOP = 400;
/** The entries themselves, newest first, with their sum. The sum is asked for apart, so a long list still adds up. */
export async function rowsOf(q: Q, s: Staff, f: Filter): Promise<{ rows: Entry[]; n: number; sum: number }> {
  const among = f.office ? [f.office] : [...s.offices], v: unknown[] = [among, f.from, f.to], bind = (x: unknown) => `$${v.push(x)}`;
  type R = { id: string; day: string; at: Date; title: string; sub: string | null; by: string | null; toman: number; patient: string | null; n: number; sum: number };
  let sql: string;
  const all = "count(*) over ()::int as n, sum(x.toman) over ()::bigint as sum", tail = `order by x.day desc, x.at desc limit ${TOP}`;
  if (f.what === "out") sql = `select x.id, x.day, x.at, x.label as title, x.kind as sub, s.name as by, x.toman, null as patient, ${all} from clinic.expenses x left join clinic.staff s on s.id = x.staff_id where x.void_at is null and (x.office = any($1) or (x.office is null and ${bind(!f.office && shared(s.offices))})) and x.day between $2 and $3 ${f.kind ? `and x.kind = ${bind(f.kind)}` : ""} ${tail}`;
  else if (f.what === "move") sql = `select x.id, x.day, x.at, coalesce(a.name, 'پزشک') || ' به ' || coalesce(b.name, 'پزشک') as title, x.note as sub, s.name as by, x.toman, null as patient, ${all} from clinic.transfers x left join clinic.accounts a on a.id = x.from_id left join clinic.accounts b on b.id = x.to_id left join clinic.staff s on s.id = x.staff_id where x.void_at is null and x.day between $2 and $3 and (a.office = any($1) or b.office = any($1)) ${tail}`;
  else if (f.what === "bill" || f.what === "off") sql = `select x.id, x.day, x.at, p.name as title, x.label || case when x.qty > 1 then ' × ' || x.qty else '' end || coalesce('، ' || x.why, '') as sub, s.name as by, x.toman, x.patient_id as patient, ${all} from clinic.charges x join clinic.patients p on p.id = x.patient_id left join clinic.treatments t on t.id = x.treatment_id left join clinic.staff s on s.id = x.staff_id
      where x.void_at is null and x.office = any($1) and x.day between $2 and $3 and x.kind ${f.what === "off" ? "= 'discount'" : "in ('line', 'fix')"} ${f.item ? (f.item === "visit" ? `and x.label = ${bind(VISIT)}` : f.item === "other" ? `and coalesce(t.item, x.item) is null and x.label <> ${bind(VISIT)}` : `and coalesce(t.item, x.item) = ${bind(f.item)}`) : ""} ${f.staff ? `and x.staff_id::text = ${bind(f.staff)}` : ""} ${tail}`;
  else sql = `select x.id, x.day, x.at, p.name as title, x.method as sub, s.name as by, x.toman, x.patient_id as patient, ${all} from clinic.payments x join clinic.patients p on p.id = x.patient_id left join clinic.staff s on s.id = x.staff_id left join clinic.visits w on w.id = x.visit_id left join clinic.links l on l.id = w.link_id
      where x.office = any($1) and x.day between $2 and $3 and x.void_at is ${f.what === "void" ? "not null" : "null"} and x.method ${f.what === "credit" ? "=" : "<>"} 'credit' ${f.what === "back" ? "and x.toman < 0" : ""} ${f.way ? `and x.method = ${bind(f.way)}` : ""} ${f.link !== null && f.link !== undefined ? `and w.status in ('arrived', 'done') and coalesce(l.title, '') = ${bind(f.link)}` : ""} ${f.staff ? `and x.staff_id::text = ${bind(f.staff)}` : ""} ${tail}`;
  const rows = await many<R>(q, sql, v);
  const sub = (r: R) => [f.what === "out" ? expenseKinds[r.sub as ExpenseKind] : r.sub && Object.hasOwn(methodName, r.sub) ? methodName[r.sub as Method] : r.sub, r.by].filter(Boolean).join("، ");
  return { rows: rows.map((r) => ({ id: r.id, day: r.day, clock: clockNow(r.at), title: r.title, sub: faDigits(sub(r)), toman: r.toman, href: r.patient ? `/clinic/patients/${r.patient}` : null, patient: r.patient })), n: rows[0]?.n ?? 0, sum: rows[0]?.sum ?? 0 };
}

/* month beside month */
export type MonthLine = { first: string; last: string; name: string; income: number; by: Partial<Record<OfficeId, number>>; spent: number; kinds: Partial<Record<ExpenseKind, number>>; left: number; billed: number; off: number; drawn: number; put: number };
/** Profit and loss, month by month, the newest last. */
export async function months(q: Q, offices: Many, n = 12, now = today()): Promise<MonthLine[]> {
  const spans = Array.from({ length: n }, (_, i) => persianMonth(addPersianMonths(persianMonth(now)[0], i - n + 1))), from = spans[0]![0], to = spans.at(-1)![1], v = [offices, from, to], all = shared(offices);
  const [paid, spent, bill, moved] = await Promise.all([
    many<{ day: string; office: OfficeId; n: number }>(q, `select m.day, m.office, sum(m.toman)::bigint as n ${PAID} group by 1, 2`, v), many<{ day: string; kind: ExpenseKind; n: number }>(q, `select e.day, e.kind, sum(e.toman)::bigint as n ${SPENT} group by 1, 2`, [...v, all]),
    many<{ day: string; n: number; off: number }>(q, "select day, coalesce(sum(toman) filter (where kind in ('line', 'fix')), 0)::bigint as n, coalesce(-sum(toman) filter (where kind = 'discount'), 0)::bigint as off from clinic.charges where void_at is null and office = any($1) and day between $2 and $3 group by 1", v),
    many<{ day: string; drawn: number; put: number }>(q, "select t.day, coalesce(sum(t.toman) filter (where t.to_id is null), 0)::bigint as drawn, coalesce(sum(t.toman) filter (where t.from_id is null), 0)::bigint as put from clinic.transfers t left join clinic.accounts a on a.id = coalesce(t.from_id, t.to_id) where t.void_at is null and (a.office is null or a.office = any($1)) and t.day between $2 and $3 group by 1", v),
  ]);
  return spans.map(([first, last]) => {
    const mine = <T extends { day: string }>(l: T[]) => l.filter((x) => x.day >= first && x.day <= last), by: MonthLine["by"] = {}, kinds: MonthLine["kinds"] = {};
    for (const x of mine(paid)) by[x.office] = (by[x.office] ?? 0) + x.n;
    for (const x of mine(spent)) kinds[x.kind] = (kinds[x.kind] ?? 0) + x.n;
    const income = Object.values(by).reduce((a, b) => a + b, 0), out = Object.values(kinds).reduce((a, b) => a + b, 0), sum = <T,>(l: T[], f: (x: T) => number) => l.reduce((a, x) => a + f(x), 0);
    return { first, last, name: monthName(first), income, by, spent: out, kinds, left: income - out, billed: sum(mine(bill), (x) => x.n), off: sum(mine(bill), (x) => x.off), drawn: sum(mine(moved), (x) => x.drawn), put: sum(mine(moved), (x) => x.put) };
  });
}

/* what it is made of */
export type Slice = { key: string; name: string; n: number; toman: number };
export async function byMethod(q: Q, offices: Many, from: string, to: string): Promise<Slice[]> {
  const rows = await many<{ key: Method; n: number; toman: number }>(q, `select m.method as key, count(*)::int as n, sum(m.toman)::bigint as toman ${PAID} group by 1 order by 3 desc`, [offices, from, to]);
  return rows.map((r) => ({ ...r, name: methods[r.key] }));
}
export async function bySource(q: Q, offices: Many, from: string, to: string): Promise<Slice[]> {
  const rows = await many<{ key: string; n: number; toman: number }>(q, `select coalesce(l.title, '') as key, count(distinct v.id)::int as n, sum(m.toman)::bigint as toman from clinic.payments m join clinic.visits v on v.id = m.visit_id and v.status in ('arrived', 'done') left join clinic.links l on l.id = v.link_id
    where m.void_at is null and m.method <> 'credit' and m.office = any($1) and m.day between $2 and $3 group by 1 order by 3 desc limit 12`, [offices, from, to]);
  return rows.map((r) => ({ ...r, name: r.key || "بدون لینک (تماس، معرفی، قبلی)" }));
}
export type Earning = Slice & { material: number; /** Material was used whose price nobody has written down. */ unknown: number; minutes: number; left: number };
/**
 * What each treatment was billed for, less its share of the discounts on that bill, less what its material cost: the part
 * of the batch that was used, at what the batch was bought for. The doctor's time is the length of the visit, shared among
 * what was done in it.
 */
export async function earnings(q: Q, offices: Many, from: string, to: string): Promise<{ items: Earning[]; products: Slice[]; offices: (Earning & { key: OfficeId })[] }> {
  const COST = "(-u.qty * b.paid / nullif((select sum(i.qty) from clinic.stock_moves i where i.batch_id = b.id and i.kind = 'in' and i.void_at is null), 0))";
  const rows = await many<{ office: OfficeId; key: string; n: number; toman: number; material: number; unknown: number; minutes: number }>(q, `with l as (select c.id, c.office, c.toman, c.qty, c.treatment_id, coalesce(t.item, c.item, case when c.label = $4 then 'visit' else 'other' end) as key, coalesce(c.visit_id::text, c.patient_id::text || c.day::text) as bill, v.minutes
        from clinic.charges c left join clinic.treatments t on t.id = c.treatment_id left join clinic.visits v on v.id = c.visit_id where c.void_at is null and c.kind in ('line', 'fix') and c.office = any($1) and c.day between $2 and $3),
      f as (select l.bill, sum(l.toman) as gross, count(*) as parts, (select coalesce(-sum(d.toman), 0) from clinic.charges d where d.kind = 'discount' and d.void_at is null and coalesce(d.visit_id::text, d.patient_id::text || d.day::text) = l.bill) as off from l group by l.bill),
      m as (select u.treatment_id, sum(${COST}) as cost, count(*) filter (where b.paid is null) as unknown from clinic.stock_moves u join clinic.batches b on b.id = u.batch_id where u.kind = 'use' and u.void_at is null and u.treatment_id in (select treatment_id from l) group by 1)
    select l.office, l.key, sum(l.qty)::int as n, round(sum(l.toman * greatest(0, f.gross - f.off)::numeric / nullif(f.gross, 0)))::bigint as toman, round(coalesce(sum(m.cost), 0))::bigint as material, coalesce(sum(m.unknown), 0)::int as unknown, round(coalesce(sum(l.minutes::numeric / f.parts), 0))::int as minutes
    from l join f on f.bill = l.bill left join m on m.treatment_id = l.treatment_id group by 1, 2`, [offices, from, to, VISIT]);
  const sum = (list: typeof rows, key: string, name: string): Earning => { const add = (f: (r: (typeof rows)[number]) => number) => list.reduce((n, r) => n + f(r), 0), toman = add((r) => r.toman), material = add((r) => r.material); return { key, name, n: add((r) => r.n), toman, material, unknown: add((r) => r.unknown), minutes: add((r) => r.minutes), left: toman - material }; };
  const products = await many<Slice>(q, `select p.id::text as key, p.name, count(*)::int as n, round(coalesce(sum(${COST}), 0))::bigint as toman from clinic.stock_moves u join clinic.batches b on b.id = u.batch_id join clinic.products p on p.id = b.product_id left join clinic.treatments t on t.id = u.treatment_id
    where u.kind in ('use', 'waste') and u.void_at is null and b.office = any($1) and coalesce(t.day, (u.at at time zone 'Asia/Tehran')::date) between $2 and $3 group by p.id, p.name order by 4 desc limit 12`, [offices, from, to]);
  const name = (k: string) => (k === "visit" ? VISIT : k === "other" ? "دیگر" : itemName(k));
  return { items: [...new Set(rows.map((r) => r.key))].map((k) => sum(rows.filter((r) => r.key === k), k, name(k))).filter((e) => e.toman || e.material).sort((a, b) => b.left - a.left), products, offices: offices.map((o) => ({ ...sum(rows.filter((r) => r.office === o), o, facts[o].name), key: o })).filter((o) => o.toman) };
}
/** What an hour of the doctor's time brought, once there are enough hours to say it. */
export const perHour = (e: Earning) => (e.minutes >= 120 ? part(e.left, 60, e.minutes) : null);

/* the weeks ahead */
export type Ahead = { until: string; visits: number; returns: number; low: number; high: number; /** Set when there is too little behind to say anything about what is ahead. */ thin: boolean; parts: number; due: number };
/**
 * A range, not a promise. What a visit brought in ordinary weak and strong weeks of the last half year, times the visits
 * that are booked and the share of people who really come; the returns by how many of them have come back until now; the
 * instalments as agreed, the late ones only at the upper end. Beside it, what has to be paid out in the same days.
 */
export async function ahead(q: Q, s: Staff, days = 28, now = today()): Promise<Ahead> {
  const o = s.offices, until = addDays(now, days), from = addDays(now, -182);
  const [weeks, came, booked, back, due, plans, bills] = await Promise.all([
    many<{ each: number }>(q, `select div(sum(m.toman), greatest(1, count(distinct m.visit_id)))::bigint as each ${PAID} and m.visit_id is not null group by date_trunc('week', m.day) having count(distinct m.visit_id) >= 3 order by 1`, [o, from, addDays(now, -1)]),
    one<{ n: number; of: number }>(q, "select count(*) filter (where status in ('arrived', 'done'))::int as n, count(*)::int as of from clinic.visits where office = any($1) and day between $2 and $3 and status in ('arrived', 'done', 'missed')", [o, from, addDays(now, -1)]),
    one<{ n: number }>(q, "select count(*)::int as n from clinic.visits where office = any($1) and day between $2 and $3 and status in ('confirmed', 'new')", [o, now, until]),
    one<{ n: number; of: number }>(q, "select count(*) filter (where exists (select 1 from clinic.visits v where v.patient_id = r.patient_id and v.status in ('arrived', 'done') and v.day between r.due - 14 and r.due + 30))::int as n, count(*)::int as of from clinic.returns r where r.office = any($1) and r.kind in ('review', 'repeat') and r.due between $2 and $3::date - 30", [o, from, now]),
    one<{ n: number }>(q, "select count(*)::int as n from clinic.returns r where r.office = any($1) and r.status = 'open' and r.kind = 'repeat' and r.due between $2::date - 14 and $3 and not exists (select 1 from clinic.visits v where v.patient_id = r.patient_id and v.status in ('confirmed', 'new') and v.day >= $2)", [o, now, until]),
    agreements(q, s, now), one<{ n: number }>(q, "select coalesce(sum(toman), 0)::bigint as n from clinic.obligations where active and due <= $2 and (office = any($1) or (office is null and $3))", [o, until, shared(o)]),
  ]);
  const at = (i: number) => weeks[Math.min(weeks.length - 1, Math.trunc((weeks.length * i) / 10))]?.each ?? 0, low = at(2), high = at(8), parts = plans.flatMap((a) => a.parts.filter((p) => p.left > 0 && p.due <= until)), sure = parts.filter((p) => !p.late).reduce((n, p) => n + p.left, 0), all = parts.reduce((n, p) => n + p.left, 0), thin = weeks.length < 4;
  const people = (each: number, n: number, r: { n: number; of: number }, few: number) => (r.of >= 5 ? part(each * n, r.n, r.of) : part(each * n, few, 10)), round = (n: number) => part(n, 1, 100_000) * 100_000;
  return { until, visits: booked!.n, returns: due!.n, thin, parts: all, due: bills!.n, low: round((thin ? 0 : people(low, booked!.n, came!, 7) + (back!.of >= 5 ? people(low, due!.n, back!, 0) : 0)) + sure), high: round((thin ? 0 : people(high, booked!.n, came!, 9) + people(high, due!.n, back!, 5)) + all) };
}

/* who did what, and how the budgets stand */
export type Hand = { id: string; name: string; took: number; toman: number; off: number; voids: number; back: number; undone: number };
export const hands = (q: Q, offices: Many, from: string, to: string) => many<Hand>(q, `select s.id, s.name, (select count(*) from clinic.payments m where m.staff_id = s.id and m.office = any($1) and m.day between $2 and $3 and m.void_at is null and m.toman > 0 and m.method <> 'credit')::int as took,
    (select coalesce(sum(m.toman), 0) from clinic.payments m where m.staff_id = s.id and m.office = any($1) and m.day between $2 and $3 and m.void_at is null and m.toman > 0 and m.method <> 'credit')::bigint as toman, (select coalesce(-sum(c.toman), 0) from clinic.charges c where c.staff_id = s.id and c.kind = 'discount' and c.office = any($1) and c.day between $2 and $3 and c.void_at is null)::bigint as off,
    (select count(*) from clinic.payments m where m.void_by = s.id and m.office = any($1) and m.day between $2 and $3 and m.void_why not in ('همان لحظه برگشت', 'روش پرداخت اصلاح شد'))::int as voids, (select coalesce(-sum(m.toman), 0) from clinic.payments m where m.staff_id = s.id and m.office = any($1) and m.day between $2 and $3 and m.void_at is null and m.toman < 0)::bigint as back,
    (select count(*) from clinic.payments m where m.void_by = s.id and m.office = any($1) and m.day between $2 and $3 and m.void_why = 'همان لحظه برگشت')::int as undone
  from clinic.staff s where exists (select 1 from clinic.payments m where (m.staff_id = s.id or m.void_by = s.id) and m.office = any($1) and m.day between $2 and $3) or exists (select 1 from clinic.charges c where c.staff_id = s.id and c.kind = 'discount' and c.office = any($1) and c.day between $2 and $3) order by 4 desc`, [offices, from, to]);
export type Budget = { kind: ExpenseKind; name: string; toman: number; spent: number; percent: number };
/** The categories that have a budget, and how much of it this Persian month has used. */
export async function budgets(q: Q, offices: Many, now = today()): Promise<Budget[]> {
  const set = (await finance(q)).budgets, kinds = (Object.keys(expenseKinds) as ExpenseKind[]).filter((k) => set[k]);
  if (!kinds.length) return [];
  const [first, last] = persianMonth(now), rows = await many<{ kind: ExpenseKind; n: number }>(q, `select e.kind, sum(e.toman)::bigint as n ${SPENT} group by 1`, [offices, first, last, shared(offices)]);
  return kinds.map((kind) => { const spent = rows.find((r) => r.kind === kind)?.n ?? 0, toman = set[kind]!; return { kind, name: expenseKinds[kind], toman, spent, percent: part(spent, 100, toman) }; }).sort((a, b) => b.percent - a.percent);
}
