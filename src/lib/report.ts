/** How the practice is doing, in the few numbers the plan set out to watch. Three Persian months, beside the three before. */
import { offices as facts, type OfficeId } from "@/content/practice";
import { addDays, addPersianMonths, persianMonth, today } from "./days";
import { many, one, type Q } from "./db";
import { clinicalOn } from "./mode";

export type Rate = { n: number; of: number };
export type Report = {
  first: string; last: string;
  /** People who came, by whether it was their first time. */
  came: { office: OfficeId; fresh: number; again: number }[];
  shown: Rate; reviews: Rate; again: Rate; days: number | null;
  closes: Rate; lost: { name: string; qty: number; unit: string }[];
  ai: Rate | null; sources: { title: string; people: number }[];
};
const rate = (r: { n: number; of: number } | undefined): Rate => ({ n: r?.n ?? 0, of: r?.of ?? 0 });

export async function report(q: Q, offices: readonly OfficeId[], first: string, last: string): Promise<Report> {
  const v = [offices, first, last], clinical = clinicalOn();
  const [came, shown, reviews, again, gap, closes, lost, ai, sources] = await Promise.all([
    many<{ office: OfficeId; fresh: number; again: number }>(q, `select office, count(*) filter (where not earlier)::int as fresh, count(*) filter (where earlier)::int as again from (
        select v.office, exists (select 1 from clinic.visits o where o.patient_id = v.patient_id and o.status = 'done' and o.day < v.day) as earlier from clinic.visits v where v.status in ('arrived', 'done') and v.office = any($1) and v.day between $2 and $3) x group by 1 order by 1`, v),
    one<Rate>(q, "select count(*) filter (where status in ('arrived', 'done'))::int as n, count(*)::int as of from clinic.visits where status in ('arrived', 'done', 'missed') and office = any($1) and day between $2 and $3", v),
    // A check that was due, and whether the patient was in the office from a week before it until two weeks after.
    one<Rate>(q, "select count(*) filter (where exists (select 1 from clinic.visits o where o.patient_id = r.patient_id and o.status in ('arrived', 'done') and o.day between r.due - 7 and r.due + 14))::int as n, count(*)::int as of from clinic.returns r where r.kind = 'review' and r.office = any($1) and r.due between $2 and least($3::date, (now() at time zone 'Asia/Tehran')::date - 14)", v),
    one<Rate>(q, "select count(*) filter (where exists (select 1 from clinic.visits o where o.patient_id = r.patient_id and o.status in ('arrived', 'done') and o.day between r.due - 30 and r.due + 45))::int as n, count(*)::int as of from clinic.returns r where r.kind = 'repeat' and r.office = any($1) and r.due between $2 and least($3::date, (now() at time zone 'Asia/Tehran')::date - 45)", v),
    clinical ? one<{ n: number | null }>(q, "select percentile_cont(0.5) within group (order by gap)::int as n from (select t.day - lag(t.day) over (partition by t.patient_id, t.item order by t.day) as gap, t.day, t.office from clinic.treatments t where t.void_at is null) x where gap > 21 and office = any($1) and day between $2 and $3", v) : undefined,
    one<Rate>(q, "select count(*) filter (where counted = expected)::int as n, count(*)::int as of from clinic.closes where office = any($1) and day between $2 and $3", v),
    many<{ name: string; qty: number; unit: string }>(q, "select p.name, p.unit, -sum(m.qty) as qty from clinic.stock_moves m join clinic.batches b on b.id = m.batch_id join clinic.products p on p.id = b.product_id where m.kind = 'waste' and m.void_at is null and b.office = any($1) and (m.at at time zone 'Asia/Tehran')::date between $2 and $3 group by p.id order by 1 limit 6", v),
    one<Rate>(q, "select count(*) filter (where kept)::int as n, count(*) filter (where kept is not null)::int as of from clinic.drafts where (at at time zone 'Asia/Tehran')::date between $2 and $3 and $1::text[] is not null", v),
    many<{ title: string; people: number }>(q, "select coalesce(l.title, '') as title, count(distinct v.patient_id)::int as people from clinic.visits v left join clinic.links l on l.id = v.link_id where v.status in ('arrived', 'done') and v.office = any($1) and v.day between $2 and $3 and not exists (select 1 from clinic.visits o where o.patient_id = v.patient_id and o.status = 'done' and o.day < v.day) group by 1 having count(distinct v.patient_id) > 0 order by 2 desc limit 6", v),
  ]);
  return { first, last, came, shown: rate(shown), reviews: rate(reviews), again: rate(again), days: gap?.n ?? null, closes: rate(closes), lost, ai: ai && ai.of ? rate(ai) : null, sources };
}
/** This Persian month and the two before it, and the three before those. */
export async function twoReports(q: Q, offices: readonly OfficeId[], now = today()) {
  const [start] = persianMonth(now), first = addPersianMonths(start, -2), earlier = addPersianMonths(first, -3);
  return { now: await report(q, offices, first, now), before: await report(q, offices, earlier, addDays(first, -1)) };
}
export const officeName = (o: OfficeId) => facts[o].name;
