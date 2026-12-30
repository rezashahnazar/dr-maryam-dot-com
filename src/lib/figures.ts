/**
 * Questions about the clinic's own work that no single screen answers: how many of a treatment, who had it and is due
 * back, what tomorrow's people will need from the shelf, who owes, how a month went. Each reads only what the person who
 * asks may read, and returns numbers that are already counted, so nobody has to add anything up.
 */
import { offices as facts, type OfficeId } from "@/content/practice";
import { priceGroups } from "@/content/price-list";
import { needClinical, patientScope } from "./access";
import { returnKind, type Return } from "./care";
import { addDays, daysBetween, longDay, monthName, persianMonth, today } from "./days";
import { many, one, type Q } from "./db";
import { methodName, type Method } from "./money";
import { currentPrices, itemName } from "./pricebook";
import { Refused } from "./refused";
import type { Staff } from "./staff";
import { batches, products, stockTrouble } from "./stock";
import { flat } from "./warning";

const items = priceGroups.flatMap((g) => g.items.map((i) => ({ id: i.id, name: i.name, text: flat(`${i.name} ${i.id} ${g.name}`) })));
/** Items of the price list that hold every one of these words. "فیلر لب" is a filler too, wherever it was put, so a word no item knows is left out. */
export function itemsLike(words: string) {
  const all = flat(words).split(" ").filter((w) => w.length > 1), known = all.filter((w) => items.some((i) => i.text.includes(w)));
  if (!all.length) return items.map((i) => i.id);
  const hit = known.length ? items.filter((i) => known.every((w) => i.text.includes(w))).map((i) => i.id) : [];
  if (!hit.length) throw new Refused(`No item of the price list fits "${words}". See prices for the names.`);
  return hit;
}
export type Span = { from: string; to: string };
/** From the first day of this Persian month, unless said otherwise, and never further ahead than today. */
export const spanOf = (from?: string, to?: string, now = today()): Span => { const last = to ?? now, first = from ?? persianMonth(last)[0]; if (first > last || daysBetween(first, last) > 1100) throw new Refused("The span of days is not right. At most three years."); return { from: first, to: last }; };
/** The stretch of the same length right before it, to compare with. */
const before = ({ from, to }: Span): Span => ({ from: addDays(from, -(daysBetween(from, to) + 1)), to: addDays(from, -1) });
const said = ({ from, to }: Span) => ({ from, from_fa: longDay(from), to, to_fa: longDay(to) });

const mine = (s: Staff, where: readonly OfficeId[]) => { needClinical(); if (s.role === "admin") throw new Refused("درمان‌ها را پزشک و دستیار می‌بینند."); return where; };
export async function treatmentCounts(q: Q, s: Staff, x: Span & { words?: string; offices: readonly OfficeId[]; by?: "item" | "office" | "month" | "day" }) {
  const where = mine(s, x.offices), list = itemsLike(x.words ?? ""), then = before(x);
  const [rows, people, old] = await Promise.all([
    many<{ item: string; office: OfficeId; day: string; n: number; amount: number | null; unit: string | null }>(q, "select item, office, day, count(*)::int as n, sum(amount) as amount, max(unit) as unit from clinic.treatments where void_at is null and item = any($1) and office = any($2) and day between $3 and $4 group by 1, 2, 3 order by 3", [list, where, x.from, x.to]),
    one<{ n: number }>(q, "select count(distinct patient_id)::int as n from clinic.treatments where void_at is null and item = any($1) and office = any($2) and day between $3 and $4", [list, where, x.from, x.to]),
    one<{ n: number }>(q, "select count(*)::int as n from clinic.treatments where void_at is null and item = any($1) and office = any($2) and day between $3 and $4", [list, where, then.from, then.to]),
  ]);
  const by = x.by ?? "item", groups = new Map<string, { name: string; count: number; amount: number; unit: string | null }>();
  for (const r of rows) {
    const [k, name] = by === "item" ? [r.item, itemName(r.item)] : by === "office" ? [r.office, facts[r.office].name] : by === "day" ? [r.day, longDay(r.day)] : [persianMonth(r.day)[0], monthName(r.day)];
    const g = groups.get(k) ?? { name, count: 0, amount: 0, unit: r.unit };
    g.count += r.n; g.amount = Math.round((g.amount + (r.amount ?? 0)) * 100) / 100; g.unit ??= r.unit; groups.set(k, g);
  }
  const out = [...groups.values()];
  if (by === "item" || by === "office") out.sort((a, b) => b.count - a.count);
  return { ...said(x), offices: where, treatments: rows.reduce((n, r) => n + r.n, 0), patients: people!.n, same_length_before: { ...said(then), treatments: old!.n }, by, groups: out.slice(0, 40).map(({ amount, unit, ...g }) => ({ ...g, ...(amount > 0 && unit && { amount, unit }) })) };
}

export type Recall = "any" | "overdue" | "coming_up" | "booked" | "nothing_planned";
/** People by a treatment they had and where they stand with coming back for it. */
export async function treatedPatients(q: Q, s: Staff, x: { words?: string; offices: readonly OfficeId[]; from?: string; to?: string; recall?: Recall; limit?: number }, now = today()) {
  const where = mine(s, x.offices), list = itemsLike(x.words ?? ""), want = x.recall ?? "any";
  const rows = await many<{ patient_id: string; name: string; mobile: string; item: string; day: string; office: OfficeId; amount: number | null; unit: string | null; kind: Return["kind"] | null; due: string | null; booked: string | null }>(q, `select * from (
      select distinct on (t.patient_id) t.patient_id, p.name, p.mobile, t.item, t.day, t.office, t.amount, t.unit, r.kind, r.due,
        (select min(v.day) from clinic.visits v where v.patient_id = t.patient_id and v.status in ('confirmed', 'new') and v.day >= $5) as booked
      from clinic.treatments t join clinic.patients p on p.id = t.patient_id left join lateral (select kind, due from clinic.returns r where r.treatment_id = t.id and r.status = 'open' order by due limit 1) r on true
      where t.void_at is null and t.item = any($1) and t.office = any($2) and t.day between $3 and $4 and ${patientScope(s, 2)}
      order by t.patient_id, r.due is null, t.day desc, t.at desc) y`, [list, where, x.from ?? "2000-01-01", x.to ?? now, now]);
  const fits = rows.filter((r) => (want === "any" ? true : want === "booked" ? Boolean(r.booked) : want === "nothing_planned" ? !r.due && !r.booked : !r.booked && Boolean(r.due) && (want === "overdue" ? r.due! < now : r.due! >= now && r.due! <= addDays(now, 30))));
  fits.sort((a, b) => (want === "any" || want === "nothing_planned" ? (a.day < b.day ? 1 : -1) : (a.due ?? "9") < (b.due ?? "9") ? -1 : 1));
  const cut = Math.min(40, x.limit ?? 20);
  return { recall: want, patients_in_all: fits.length, patients: fits.slice(0, cut).map((r) => ({ patient_id: r.patient_id, name: r.name, mobile: r.mobile, treatment: itemName(r.item), ...(r.amount && { amount: r.amount, unit: r.unit }), day: r.day, day_fa: longDay(r.day), days_ago: daysBetween(r.day, now), office: r.office, ...(r.due && { return_kind_fa: returnKind[r.kind!], due: r.due, due_fa: longDay(r.due), ...(r.due < now ? { days_late: daysBetween(r.due, now) } : { days_until_due: daysBetween(now, r.due) }) }), booked: r.booked })) };
}

/** What the people of one day will need from the shelf, from the treatments they are due for, against what is left there. */
export async function suppliesFor(q: Q, s: Staff, x: { day: string; offices: readonly OfficeId[] }) {
  const where = mine(s, x.offices), [people, due, all, shelf, trouble] = await Promise.all([
    many<{ office: OfficeId; n: number }>(q, "select office, count(*)::int as n from clinic.visits where day = $1 and office = any($2) and status in ('confirmed', 'arrived') group by 1", [x.day, where]),
    // What someone is due for around that day is what they are most likely coming for. How much, by what they had last time.
    many<{ patient_id: string; name: string; office: OfficeId; item: string; amount: number | null }>(q, `select distinct on (v.patient_id, t.item) v.patient_id, v.name, v.office, t.item, t.amount from clinic.visits v join clinic.returns r on r.patient_id = v.patient_id and r.status = 'open' and r.kind = 'repeat' and r.due between $1::date - 60 and $1::date + 14
        join clinic.treatments t on t.id = r.treatment_id and t.void_at is null where v.day = $1 and v.office = any($2) and v.status in ('confirmed', 'arrived') order by v.patient_id, t.item, t.day desc`, [x.day, where]),
    products(q), batches(q, where), stockTrouble(q, where, x.day),
  ]);
  const needs = [...new Set(due.map((d) => `${d.office} ${d.item}`))].map((k) => {
    const [office, item] = k.split(" ") as [OfficeId, string], who = due.filter((d) => d.office === office && d.item === item), p = all.find((y) => y.items.includes(item)), usable = shelf.filter((b) => b.product_id === p?.id && b.office === office && b.expires >= x.day).reduce((n, b) => n + b.left, 0), need = Math.round(who.reduce((n, d) => n + (d.amount ?? 0), 0) * 100) / 100;
    return { treatment: itemName(item), office, people: who.length, patients: who.map((d) => ({ patient_id: d.patient_id, name: d.name })), ...(p && { product: p.name, unit: p.unit, likely_needed: need, left_on_the_shelf: usable, short: usable <= 0 || usable < need }) };
  });
  return { day: x.day, day_fa: longDay(x.day), expected: people, planned_treatments: needs, note: needs.length ? undefined : "Nobody expected that day has a planned treatment on record, so what they come for is not known.", low_or_expiring: trouble.map(({ batch: _b, ...t }) => t) };
}

/** Whoever still owes something, the largest first. */
export async function owing(q: Q, s: Staff, limit = 20) {
  const rows = await many<{ patient_id: string; name: string; mobile: string; owes: number; last: string | null }>(q, `select p.id as patient_id, p.name, p.mobile, (c.n - coalesce(m.n, 0))::bigint as owes, (select max(day) from clinic.visits v where v.patient_id = p.id and v.status = 'done') as last
    from clinic.patients p join (select patient_id, sum(toman) as n from clinic.charges where void_at is null group by 1) c on c.patient_id = p.id left join (select patient_id, sum(toman) as n from clinic.payments where void_at is null group by 1) m on m.patient_id = p.id
    where c.n > coalesce(m.n, 0) and $1::text[] is not null and ${patientScope(s, 1)} order by owes desc`, [s.offices]);
  return { patients_in_all: rows.length, owed_in_all_toman: rows.reduce((n, r) => n + r.owes, 0), patients: rows.slice(0, Math.min(40, limit)).map((r) => ({ patient_id: r.patient_id, name: r.name, mobile: r.mobile, owes_toman: r.owes, last_visit: r.last })) };
}
/** What came in between two days. Club credit is not money and is not counted. */
export async function incomeBetween(q: Q, x: Span & { offices: readonly OfficeId[]; by?: "day" | "office" | "method" }) {
  const then = before(x), sum = async (y: Span) => (await one<{ n: number }>(q, "select coalesce(sum(toman), 0)::bigint as n from clinic.payments where office = any($1) and day between $2 and $3 and void_at is null and method <> 'credit'", [x.offices, y.from, y.to]))!.n, by = x.by ?? "day";
  const [now, old, rows] = await Promise.all([sum(x), sum(then), many<{ k: string; n: number }>(q, `select ${by}::text as k, sum(toman)::bigint as n from clinic.payments where office = any($1) and day between $2 and $3 and void_at is null and method <> 'credit' group by 1 order by ${by === "day" ? 1 : "2 desc"}`, [x.offices, x.from, x.to])]);
  return { ...said(x), offices: x.offices, income_toman: now, same_length_before: { ...said(then), income_toman: old }, by, groups: rows.slice(-40).map((r) => ({ name: by === "day" ? longDay(r.k) : by === "office" ? facts[r.k as OfficeId].name : methodName[r.k as Method], toman: r.n })) };
}
/** Visits between two days: how many came, did not come, or were cancelled. */
export async function visitCounts(q: Q, x: Span & { offices: readonly OfficeId[]; by?: "office" | "day" }) {
  const by = x.by ?? "office", cols = "count(*) filter (where status in ('done', 'arrived'))::int as came, count(*) filter (where status = 'missed')::int as missed, count(*) filter (where status = 'cancelled')::int as cancelled, count(*) filter (where status = 'confirmed')::int as expected, count(*) filter (where status = 'new')::int as waiting_for_a_call";
  const span = "from clinic.visits where office = any($1) and day between $2 and $3", v = [x.offices, x.from, x.to];
  const [all, rows, fresh] = await Promise.all([one<Record<string, number>>(q, `select ${cols} ${span}`, v), many<{ k: string } & Record<string, number>>(q, `select ${by}::text as k, ${cols} ${span} group by 1 order by 1`, v), one<{ n: number }>(q, `select count(*)::int as n from clinic.visits v where v.office = any($1) and v.day between $2 and $3 and v.status in ('done', 'arrived') and not exists (select 1 from clinic.visits o where o.patient_id = v.patient_id and o.status = 'done' and o.day < v.day)`, v)]);
  return { ...said(x), offices: x.offices, ...all, first_visits: fresh!.n, by, groups: rows.slice(0, 40).map(({ k, ...n }) => ({ name: by === "day" ? longDay(k) : facts[k as OfficeId].name, ...n })) };
}
export async function pricesLike(words: string) {
  const p = await currentPrices(), ids = words.trim() ? itemsLike(words) : items.map((i) => i.id);
  return { as_of: p?.asOf ?? null, as_of_fa: p ? longDay(p.asOf) : null, items: ids.slice(0, 40).map((id) => ({ item: id, name: itemName(id), karaj_toman: (p?.figures[id]?.[0] ?? 0) * 1000 || null, tehran_toman: (p?.figures[id]?.[1] ?? 0) * 1000 || null })) };
}
