/**
 * The month of what is published: reels, stories, pages and letters, planned and done. What was really published or sent
 * stands in it by itself, on its own day. Ideas come from what people really ask, counted by treatment and never quoted.
 */
import { treatmentsIn } from "@/content/lexicon";
import { bySlug } from "@/content/treatments";
import { addDays, daysBetween, today } from "./days";
import { isId, many, one, type Db, type Q } from "./db";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";
import { flat } from "./warning";

export const kinds = { reel: "ریل", story: "استوری", piece: "نوشته", letter: "ایمیل" } as const;
export type AgendaKind = keyof typeof kinds;
export type Entry = { id: string; day: string; kind: AgendaKind; title: string; done: boolean; href: string | null; /** It happened by itself and stays on its day. */ fixed: boolean };
const boss = (s: Staff) => { if (s.role === "assistant") throw new Refused("تقویم محتوا با پزشک و مدیر است."); };
const isDay = (d: string) => /^20\d\d-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d));

export async function agenda(q: Q, from: string, to: string): Promise<Entry[]> {
  const rows = await many<Omit<Entry, "href"> & { piece: string | null; campaign: string | null }>(q, `select a.id::text, a.day, a.kind, a.title, a.done_at is not null or p.published_at is not null or coalesce(c.state in ('on', 'done'), false) as done, false as fixed, a.piece_id as piece, a.campaign_id as campaign
      from clinic.agenda a left join clinic.pieces p on p.id = a.piece_id left join clinic.campaigns c on c.id = a.campaign_id where a.day between $1 and $2
    union all select 'piece ' || p.id, (p.published_at at time zone 'Asia/Tehran')::date, 'piece', p.title, true, true, p.id, null from clinic.pieces p where p.published_at is not null and (p.published_at at time zone 'Asia/Tehran')::date between $1 and $2 and not exists (select 1 from clinic.agenda a where a.piece_id = p.id)
    union all select 'answer ' || q.id, (q.published_at at time zone 'Asia/Tehran')::date, 'piece', q.title, true, true, null, null from clinic.questions q where q.published_at is not null and (q.published_at at time zone 'Asia/Tehran')::date between $1 and $2
    union all select 'letter ' || c.id, (c.signed_at at time zone 'Asia/Tehran')::date, 'letter', c.name, true, true, null, c.id from clinic.campaigns c where c.state = 'done' and not c.standing and (c.signed_at at time zone 'Asia/Tehran')::date between $1 and $2 and not exists (select 1 from clinic.agenda a where a.campaign_id = c.id)
    union all select 'reel ' || l.id, (l.created_at at time zone 'Asia/Tehran')::date, 'reel', l.title, true, true, null, null from clinic.links l where l.about is null and (l.created_at at time zone 'Asia/Tehran')::date between $1 and $2
    order by 2, 5 desc, 4`, [from, to]);
  return rows.map(({ piece, campaign, ...r }) => ({ ...r, href: r.id.startsWith("answer ") ? `/clinic/growth?view=questions&ask=${r.id.slice(7)}` : piece ? `/clinic/content?id=${piece}` : campaign ? `/clinic/campaigns?id=${campaign}` : r.fixed ? "/clinic/growth?view=sources" : null }));
}
export async function plan(db: Db, s: Staff, x: { day: string; kind: string; title: string; topic?: string | null }) {
  boss(s);
  const title = x.title.trim().replace(/\s+/g, " ").slice(0, 120);
  if (!isDay(x.day) || Math.abs(daysBetween(today(), x.day)) > 400) throw new Refused("روز را انتخاب کنید.");
  if (!Object.hasOwn(kinds, x.kind)) throw new Refused("نوع محتوا را انتخاب کنید.");
  if (title.length < 2) throw new Refused("بنویسید درباره‌ی چیست.");
  const { id } = (await one<{ id: string }>(db, "insert into clinic.agenda (day, kind, title, topic, created_by) values ($1, $2, $3, $4, $5) returning id", [x.day, x.kind, title, x.topic && bySlug(x.topic) ? x.topic : null, s.id]))!;
  await log(db, s.id, "agenda.add", { detail: { kind: x.kind } });
  return id;
}
const change = async (db: Db, s: Staff, id: string, sql: string, values: unknown[] = []) => { boss(s); if (!isId(id) || !(await one(db, `${sql} returning 1`, [id, ...values]))) throw new Refused("این مورد دیگر در تقویم نیست."); };
export async function moveEntry(db: Db, s: Staff, id: string, day: string) {
  if (!isDay(day) || Math.abs(daysBetween(today(), day)) > 400) throw new Refused("روز را انتخاب کنید.");
  await change(db, s, id, "update clinic.agenda set day = $2, updated_at = now() where id = $1", [day]);
}
export const doneEntry = (db: Db, s: Staff, id: string, done: boolean) => change(db, s, id, "update clinic.agenda set done_at = case when $2 then coalesce(done_at, now()) end, updated_at = now() where id = $1", [done]);
export const dropEntry = (db: Db, s: Staff, id: string) => change(db, s, id, "delete from clinic.agenda where id = $1");

/** Fewer than this and it could be one person's question. Then it is not shown at all. */
export const FEW = 3;
export type Topic = { slug: string; name: string; /** People who wrote about it, or 0 when they are too few to say. */ wrote: number; /** Times it was asked on the site. */ asked: number; planned: boolean; page: boolean };
/** What people ask about, over the last three months. One person who writes ten times is one. */
export async function topics(q: Q, now = today()): Promise<Topic[]> {
  const from = addDays(now, -90), [wrote, asked, sent, soon, pages] = await Promise.all([
    many<{ who: string; body: string }>(q, "select coalesce(patient_id::text, channel || ' ' || coalesce(thread, who)) as who, string_agg(body, ' ') as body from clinic.messages where created_at > $1::date and not auto group by 1 limit 4000", [from]),
    many<{ page: string; n: number }>(q, "select page, sum(n)::int as n from clinic.site_days where step = 'ask' and day > $1 group by 1", [from]),
    // Questions for the doctor that are about a treatment. Only its name and how many asked: the words stay on their own page.
    many<{ treatment: string; n: number }>(q, "select treatment, sum(asks)::int as n from clinic.questions where treatment is not null and state in ('new', 'answered') and created_at > $1::date group by 1", [from]),
    many<{ topic: string }>(q, "select distinct topic from clinic.agenda where topic is not null and day > $1::date - 30", [now]), many<{ treatment: string }>(q, "select distinct treatment from clinic.pieces where treatment is not null and published_at is not null"),
  ]);
  const n = new Map<string, { wrote: number; asked: number }>(), at = (k: string) => n.get(k) ?? n.set(k, { wrote: 0, asked: 0 }).get(k)!;
  for (const m of wrote) for (const t of treatmentsIn(flat(m.body))) at(t).wrote++;
  for (const a of asked) at(a.page.replace("/treatments/", "")).asked += a.n;
  for (const a of sent) at(a.treatment).asked += a.n;
  return [...n].flatMap(([slug, x]) => { const t = bySlug(slug); const people = x.wrote >= FEW ? x.wrote : 0; return t && people + x.asked >= FEW ? [{ slug, name: t.name, wrote: people, asked: x.asked, planned: soon.some((y) => y.topic === slug), page: pages.some((y) => y.treatment === slug) }] : []; }).sort((a, b) => Number(a.planned) - Number(b.planned) || b.wrote * 3 + b.asked - a.wrote * 3 - a.asked).slice(0, 8);
}
