/** Where patients come from, followed all the way: seen on the site, asked for a visit, came, paid, came again. */
import { atDesk, isSource, sources, type Source } from "@/content/found";
import { mayOpen } from "./access";
import { addDays, addPersianMonths, daysBetween, monthName, persianMonth, today } from "./days";
import { many, one, type Db, type Q } from "./db";
import { RULES, senses, type Sense } from "./patient-sense";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

export type Origin = Source | "unknown";
export const originName = (id: string) => (isSource(id) ? sources[id] : "نامعلوم");
/** What someone says at the desk, with one press. It can be corrected, and what the site had seen stays on the visit. */
export async function setFound(db: Db, s: Staff, patient: string, kind: string) {
  await mayOpen(db, s, patient);
  if (!(atDesk as readonly string[]).includes(kind)) throw new Refused("یکی از گزینه‌ها را انتخاب کنید.");
  await db.query("update clinic.patients set found = $2, found_by = $3, found_at = now(), updated_at = now() where id = $1", [patient, kind, s.id]);
  await log(db, s.id, "patient.found", { patient });
}

export type Span = { from: string; to: string };
export type SourceRow = { id: Origin; name: string; seen: number; asked: number; came: number; paid: number; again: number; people: string[] };
const again = (x: Sense) => x.visits > 1 && daysBetween(x.first!, x.last!) > RULES.sameTurn;
/** New patients of a stretch of days by how they found the clinic, beside what the site counted in the same days. */
export async function sourceRows(q: Q, { from, to }: Span, given?: readonly Sense[]): Promise<SourceRow[]> {
  const [seen, asked, all] = await Promise.all([
    many<{ id: string; n: number }>(q, "select source as id, sum(n)::int as n from clinic.site_days where step = 'visit' and day between $1 and $2 group by 1", [from, to]),
    many<{ id: string | null; n: number }>(q, "select coalesce(found, case when link_id is not null then 'reel' when friend is not null then 'friend' end) as id, count(*)::int as n from clinic.visits where source = 'web' and (created_at at time zone 'Asia/Tehran')::date between $1 and $2 group by 1", [from, to]),
    given ?? senses(q, today()),
  ]);
  const rows = new Map<Origin, SourceRow>(), row = (id: Origin) => rows.get(id) ?? rows.set(id, { id, name: originName(id), seen: 0, asked: 0, came: 0, paid: 0, again: 0, people: [] }).get(id)!;
  // "Straight" is what the site says when it does not know. For a patient it is no answer.
  for (const x of seen) if (isSource(x.id)) row(x.id).seen += x.n;
  for (const x of asked) row(isSource(x.id) ? x.id : "unknown").asked += x.n;
  for (const x of all) if (x.first && x.first >= from && x.first <= to) { const r = row(x.source ?? "unknown"); r.came++; r.paid += x.paid; r.people.push(x.id); if (again(x)) r.again++; }
  const straight = rows.get("straight"), unknown = rows.get("unknown");
  if (straight) { const r = unknown ?? row("unknown"); r.seen += straight.seen; r.asked += straight.asked; rows.delete("straight"); }
  // What is not known stands last, however much it is.
  return [...rows.values()].sort((a, b) => Number(a.id === "unknown") - Number(b.id === "unknown") || b.came - a.came || b.asked - a.asked || b.seen - a.seen);
}
/** The way to a visit on the site: people who came, opened the booking, chose a time, sent it. */
export async function funnel(q: Q, { from, to }: Span) {
  const r = await many<{ step: string; n: number }>(q, "select step, sum(n)::int as n from clinic.site_days where step in ('visit', 'open', 'time', 'sent') and day between $1 and $2 group by 1", [from, to]);
  return (["visit", "open", "time", "sent"] as const).map((step) => ({ step, n: r.find((x) => x.step === step)?.n ?? 0 }));
}
export const pagesRead = (q: Q, { from, to }: Span, most = 8) => many<{ page: string; n: number }>(q, "select page, sum(n)::int as n from clinic.site_days where step = 'view' and day between $1 and $2 group by 1 order by 2 desc limit $3", [from, to, most]);
/** For each reel, how many of those it brought came back. */
export const linkAgain = async (q: Q) => new Map((await many<{ id: string; n: number }>(q, `select v.link_id as id, count(distinct v.patient_id)::int as n from clinic.visits v where v.link_id is not null and v.status = 'done' and exists (select 1 from clinic.visits o where o.patient_id = v.patient_id and o.status = 'done' and o.day > v.day + ${RULES.sameTurn}) group by 1`)).map((x) => [x.id, x.n]));

export type Cohort = { first: string; name: string; n: number; /** Came again within so many months, or null while that time is not yet over for all of them. */ back: { months: 3 | 6 | 12; n: number | null }[] };
/** Everyone by the month of their first visit, and who came again. The look two weeks after a treatment is not coming again. */
export async function cohorts(q: Q, months = 12, now = today()): Promise<Cohort[]> {
  const [this_] = persianMonth(now), from = addPersianMonths(this_, -months), rows = await many<{ first: string; next: string | null }>(q, `select f.first, (select min(v.day) from clinic.visits v where v.patient_id = f.id and v.status = 'done' and v.day > f.first + ${RULES.sameTurn}) as next
    from (select patient_id as id, min(day) as first from clinic.visits where status = 'done' and patient_id is not null group by 1) f where f.first >= $1 and f.first < $2`, [from, this_]);
  const out: Cohort[] = [];
  for (let m = from; m < this_; m = addPersianMonths(m, 1)) {
    const last = persianMonth(m)[1], list = rows.filter((r) => r.first >= m && r.first <= last);
    out.push({ first: m, name: monthName(m), n: list.length, back: ([[3, 91], [6, 183], [12, 365]] as const).map(([k, days]) => ({ months: k, n: addDays(last, days) <= now ? list.filter((r) => r.next && daysBetween(r.first, r.next) <= days).length : null })) });
  }
  return out;
}
export const unknownNew = (all: readonly Sense[], day = today()) => all.filter((x) => !x.source && x.first && daysBetween(x.first, day) <= 60);
/** Whether anything was ever counted on the site. */
export const counted = async (q: Q) => (await one<{ d: string | null }>(q, "select min(day) as d from clinic.site_days"))!.d;
