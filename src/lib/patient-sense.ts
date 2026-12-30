/**
 * What the clinic's own books say about each patient: where they stand, their own rhythm, when they are likely to come,
 * how they can be reached, and whether something is open that comes before any invitation. One question to the database
 * for everyone, then fixed rules in `senseOf`, each of which can be said in a sentence. No model, and no score.
 */
import { priceGroups } from "@/content/price-list";
import { isSource, says, type Source } from "@/content/found";
import { offices as facts, type OfficeId, type Weekday } from "@/content/practice";
import { bySlug } from "@/content/treatments";
import { addDays, faDigits, today } from "./days";
import { many, type Q } from "./db";
import type { Role } from "./staff";

/* the rules' numbers, in days */
export const RULES = {
  /** Visits closer than this are one and the same turn: a treatment and the look at it two weeks later. */
  sameTurn: 20,
  /** Turns of one kind before someone has a rhythm of their own. */
  turns: 3,
  /** Their time has come from so many days before it, and is past from so many after. */
  before: 10, after: 14,
  /** With no rhythm and no date, someone not seen for this long is away. */
  away: 180,
  /** More than this ahead of their time is too early to invite them. */
  early: 21,
  /** After this many days without a visit there is nothing left to go by. */
  usual: 540,
} as const;

export type Stage = "new" | "once" | "regular" | "due" | "late" | "away";
export const stageName: Record<Stage, string> = { new: "هنوز نیامده", once: "یک بار آمده", regular: "مرتب", due: "وقتش رسیده", late: "دیر کرده", away: "مدتی است نیامده" };
/** Something open that comes before any letter that invites. */
export type Matter = "warning" | "question" | "message" | "debt";
export const matterName: Record<Matter, string> = { warning: "علامت هشدار داده است", question: "سؤالی پرسیده که جواب نگرفته", message: "پیامش بی‌پاسخ مانده", debt: "درباره‌ی بدهی‌اش صحبت شده است" };
export type Part = "noon" | "afternoon" | "evening";
export const partName: Record<Part, string> = { noon: "سر ظهر", afternoon: "عصر", evening: "غروب" };
export const partOf = (clock: string): Part => (clock < "15:00" ? "noon" : clock < "18:00" ? "afternoon" : "evening");
export type Usual = { office: OfficeId; weekday: Weekday | null; part: Part | null; clock: string | null };
export type Sense = {
  id: string; name: string; mobile: string; office: OfficeId; stage: Stage;
  visits: number; first: string | null; last: string | null; next: string | null; places: OfficeId[];
  /** Days between one turn and the next. `own` when it is their own, seen in at least three turns. */
  gap: number | null; own: boolean;
  expected: string | null; /** Which treatment it is about. The doctor's alone to read. */ family: string | null;
  usual: Usual | null; came: number; missed: number;
  source: Source | null; link: string | null;
  /** The way a letter reaches them. Null: only the phone. */ way: "email" | "push" | null; news: boolean; /** They were asked whether they want news. */ asked: boolean;
  member: boolean; joined: string | null; /** How many came with their invitation, and when the last of them did. */ friends: number; friendAt: string | null;
  /** In the last year. */ paid: number;
  matter: Matter | null; early: boolean; families: string[];
};
export type Row = {
  id: string; name: string; mobile: string; office: OfficeId; email: boolean; push: boolean; news: boolean; asked: boolean;
  seen: [day: string, office: OfficeId, clock: string | null][]; next: string | null; missed: number; came: number;
  did: [item: string, day: string][]; /** Days the doctor set for coming back that nobody has closed. */ dues: string[];
  found: string | null; came_by: string | null; link: string | null; by_friend: boolean; joined: string | null; friends: number; friend_at: string | null; paid: number;
  warning: boolean; question: boolean; message: boolean; debt: boolean;
};
type Rule = { item: string; review_days: number | null; repeat_days: number | null };

/* Asked tens of thousands of times for one list, so these two do without a calendar. A day is a day in Tehran already. */
const number = (day: string) => Date.parse(day) / 864e5, WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const daysBetween = (from: string, to: string) => number(to) - number(from);
const weekdayOf = (day: string): Weekday => WEEK[new Date(day).getUTCDay()]!;

const items = new Map(priceGroups.flatMap((g) => g.items.map((i) => [i.id, i.for?.[0] ?? null] as const)));
/** Botox of one area and of the whole face are the same thing to come back for. */
export const familyOf = (item: string) => items.get(item) ?? null;
export const familyName = (slug: string) => bySlug(slug)?.name ?? slug;

const middle = (list: number[]) => { const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2); };
/** The first day of each turn. */
export function turnsIn(days: readonly string[]): string[] {
  const out: string[] = [];
  let last = "";
  for (const d of [...new Set(days)].sort()) { if (!last || daysBetween(last, d) > RULES.sameTurn) out.push(d); last = d; }
  return out;
}
const often = <T,>(list: readonly T[]): T | null => {
  const n = new Map<T, number>();
  for (const x of list) n.set(x, (n.get(x) ?? 0) + 1);
  const [best] = [...n].sort((a, b) => b[1] - a[1]);
  // Twice, and at least half of the time. Anything less is not a habit.
  return best && best[1] >= 2 && best[1] * 2 >= list.length ? best[0] : null;
};

export function senseOf(r: Row, day: string, rules: readonly Rule[] = []): Sense {
  const seen = r.seen.filter(([d]) => d <= day), days = [...new Set(seen.map(([d]) => d))].sort(), first = days[0] ?? null, last = days.at(-1) ?? null, ago = last ? daysBetween(last, day) : null;
  // Their own rhythm, by what they came for. Where nothing was written down about that, by the visits themselves.
  const by = new Map<string | null, string[]>();
  for (const [item, d] of r.did) if (d <= day) { const f = familyOf(item); if (f) by.set(f, [...(by.get(f) ?? []), d]); }
  if (!by.size) by.set(null, days);
  type Hope = { gap: number | null; own: boolean; expected: string; family: string | null };
  const hopes: Hope[] = [];
  for (const [family, list] of by) {
    const t = turnsIn(list);
    if (t.length < RULES.turns) continue;
    const gap = middle(t.slice(1).map((d, i) => daysBetween(t[i]!, d))), expected = addDays(t.at(-1)!, gap);
    // More than one whole turn late means that they have stopped coming for this one. It says something only while nothing else does.
    hopes.push({ gap, own: true, expected, family });
  }
  const lively = hopes.filter((h) => daysBetween(h.expected, day) <= h.gap!);
  let hope: Hope | null = (lively.length ? lively : hopes).sort((a, b) => (a.expected < b.expected ? -1 : 1))[lively.length ? 0 : hopes.length - 1] ?? null;
  // They came around that day or after it. That nobody ticked it off is the desk's matter, and no reason to call them late.
  const due = [...r.dues].sort().find((d) => !last || last < addDays(d, -RULES.before));
  if (!hope && due) hope = { gap: null, own: false, expected: due, family: null };
  if (!hope) {
    // The clinic's own rule for the last thing that was done, where she has set one.
    const latest = r.did.filter(([, d]) => d <= day).sort((a, b) => (a[1] < b[1] ? 1 : -1)).map(([item, d]) => ({ item, d, days: rules.find((x) => x.item === item)?.repeat_days })).find((x) => x.days);
    if (latest) hope = { gap: latest.days!, own: false, expected: addDays(latest.d, latest.days!), family: familyOf(latest.item) };
  }
  const past = hope ? daysBetween(hope.expected, day) : null;
  let stage: Stage = !days.length ? "new" : days.length === 1 ? "once" : "regular";
  if (days.length && !r.next) {
    const lost = hope ? past! > Math.max(90, hope.gap ?? 0) : ago! > RULES.away;
    if (lost) stage = "away";
    else if (hope && past! > RULES.after) stage = "late";
    else if (hope && past! >= -RULES.before) stage = "due";
  }
  const lately = seen.filter(([d]) => daysBetween(d, day) <= RULES.usual), place = often(lately.map((x) => x[1])), there = lately.filter((x) => x[1] === place), clocks = there.flatMap((x) => (x[2] ? [x[2]] : [])), part = often(clocks.map(partOf));
  const own = isSource(r.found) ? r.found : null, first_ = isSource(r.came_by) ? r.came_by : null;
  const source = (says(own) ? own : null) ?? (r.link ? "reel" : null) ?? (r.by_friend ? "friend" : null) ?? (says(first_) ? first_ : null);
  return {
    id: r.id, name: r.name, mobile: r.mobile, office: r.office, stage, visits: days.length, first, last, next: r.next, places: [...new Set(seen.map((x) => x[1]))],
    gap: hope?.gap ?? null, own: hope?.own ?? false, expected: hope?.expected ?? null, family: hope?.family ?? null,
    usual: place ? { office: place, weekday: often(there.map((x) => weekdayOf(x[0]))), part, clock: part ? clocks.filter((c) => partOf(c) === part).sort()[Math.floor(clocks.filter((c) => partOf(c) === part).length / 2)]! : null } : null,
    came: r.came, missed: r.missed, source, link: r.link, way: r.email ? "email" : r.push ? "push" : null, news: r.news, asked: r.asked,
    member: Boolean(r.joined), joined: r.joined, friends: r.friends, friendAt: r.friend_at, paid: r.paid,
    matter: r.warning ? "warning" : r.question ? "question" : r.message ? "message" : r.debt ? "debt" : null,
    early: past !== null && past < -RULES.early, families: [...by.keys()].filter((f): f is string => f !== null),
  };
}
/** May be written to now: they said yes, a letter reaches them, and nothing is open. */
export const reachable = (x: Pick<Sense, "news" | "way" | "matter">) => x.news && x.way === "email" && !x.matter;

/**
 * Everyone, as the books stood on that day. A day in the past is how a group is compared with a month ago: a visit counts
 * from the day it was made, a planned return until it was closed.
 */
export async function senses(q: Q, day = today(), only: readonly string[] | null = null): Promise<Sense[]> {
  const [rows, rules] = await Promise.all([many<Row>(q, `with v as (
      select v.patient_id, coalesce(jsonb_agg(jsonb_build_array(v.day, v.office, v.clock) order by v.day) filter (where v.status = 'done' and v.day <= $1), '[]') as seen,
        min(v.day) filter (where v.day >= $1 and v.created_at < $1::date + 1 and (v.status in ('new', 'confirmed', 'arrived') or ($3 and v.status in ('done', 'missed')))) as next,
        count(*) filter (where v.status = 'missed' and v.day between $1::date - ${RULES.usual} and $1)::int as missed, count(*) filter (where v.status in ('done', 'arrived') and v.day between $1::date - ${RULES.usual} and $1)::int as came,
        (array_agg(v.found order by v.created_at) filter (where v.found is not null))[1] as found, bool_or(v.friend is not null) as friend
      from clinic.visits v where v.patient_id is not null and ($2::uuid[] is null or v.patient_id = any($2)) group by 1
    ), t as (select patient_id, jsonb_agg(jsonb_build_array(item, day) order by day) as did from clinic.treatments where void_at is null and day <= $1 and ($2::uuid[] is null or patient_id = any($2)) group by 1
    ), r as (select patient_id, jsonb_agg(due) as dues from clinic.returns where kind in ('review', 'repeat') and created_at < $1::date + 1 and (status = 'open' or closed_at >= $1::date + 1) and ($2::uuid[] is null or patient_id = any($2)) group by 1
    ), m as (select patient_id, sum(toman) filter (where method <> 'credit' and day between $1::date - 365 and $1) as paid, sum(toman) as all_paid from clinic.payments where void_at is null and ($2::uuid[] is null or patient_id = any($2)) group by 1
    ), c as (select patient_id, sum(toman) as billed from clinic.charges where void_at is null and ($2::uuid[] is null or patient_id = any($2)) group by 1
    ), f as (select x.by, count(*)::int as n, max(x.first) as at from (select v.friend as by, v.patient_id, min(v.day) as first from clinic.visits v where v.friend is not null and v.friend_ok is distinct from false and v.status = 'done' and v.day <= $1 group by 1, 2) x group by 1
    ), k as (select patient_id, bool_or(feeling = 'warning' and (seen_at is null or at > $1::date - 14)) as warning, bool_or(feeling = 'question' and seen_at is null) as question from clinic.checkins where at > $1::date - 60 and ($2::uuid[] is null or patient_id = any($2)) group by 1
    ), w as (select distinct patient_id from clinic.messages where status = 'open' and patient_id is not null
    ), a as (select patient_id from clinic.agreements where void_at is null union select patient_id from clinic.audit where action = 'money.asked' and at > $1::date - 21
    ), b as (select distinct o.email from clinic.outbox o join clinic.notice_sends s on s.id = o.id where s.why in ('bounced', 'spam') and s.at > now() - interval '120 days'
    ), u as (select distinct patient_id from clinic.pushes where patient_id is not null and ended_at is null)
    select p.id, p.name, p.mobile, p.office, p.email is not null and b.email is null as email, u.patient_id is not null as push, p.news, p.news or p.news_at is not null as asked,
      coalesce(v.seen, '[]') as seen, v.next, coalesce(v.missed, 0) as missed, coalesce(v.came, 0) as came, coalesce(t.did, '[]') as did, coalesce(r.dues, '[]') as dues, p.found, v.found as came_by, case when l.about is null then l.title end as link, coalesce(v.friend, false) or g.friend_of is not null as by_friend,
      case when g.left_at is null then (g.joined_at at time zone 'Asia/Tehran')::date end as joined, coalesce(f.n, 0) as friends, f.at as friend_at, coalesce(m.paid, 0)::bigint as paid,
      coalesce(k.warning, false) as warning, coalesce(k.question, false) as question, w.patient_id is not null as message, a.patient_id is not null and coalesce(c.billed, 0) > coalesce(m.all_paid, 0) as debt
    from clinic.patients p left join v on v.patient_id = p.id left join t on t.patient_id = p.id left join r on r.patient_id = p.id left join m on m.patient_id = p.id left join c on c.patient_id = p.id left join f on f.by = p.id left join k on k.patient_id = p.id
      left join w on w.patient_id = p.id left join a on a.patient_id = p.id left join b on b.email = p.email left join u on u.patient_id = p.id left join clinic.links l on l.id = p.link_id left join clinic.members g on g.patient_id = p.id
    where ($2::uuid[] is null or p.id = any($2)) and p.created_at < $1::date + 1`, [day, only, day < today()]), many<Rule>(q, "select item, review_days, repeat_days from clinic.rules where repeat_days is not null")]);
  return rows.map((r) => senseOf(r, day, rules));
}
export const senseBy = async (q: Q, id: string, day = today()) => (await senses(q, day, [id]))[0];
/** What this person may read of it: money is for the doctor and the admin, treatments for whoever treats. */
export const seenBy = (x: Sense, role: Role): Sense => ({ ...x, ...(role === "assistant" && { paid: 0 }), ...(role === "admin" && { family: null, families: [] }) });

/* in words */
const count = ["", "", "دو", "سه", "چهار", "پنج", "شش", "هفت", "هشت", "نه", "ده", "یازده", "دوازده"];
const some = (n: number, unit: string) => (n <= 1 ? `یک ${unit}` : `${count[n] ?? faDigits(n)} ${unit}`);
/** "دو هفته", "پنج ماه". */
export const stretch = (days: number) => (days < 14 ? some(days, "روز") : days < 60 ? some(Math.round(days / 7), "هفته") : some(Math.round(days / 30.4), "ماه"));
export const rhythm = (x: Pick<Sense, "gap" | "own">) => (x.gap && x.own ? `معمولاً هر ${stretch(x.gap)} می‌آید` : null);
const weekdays: Record<Weekday, string> = { Sat: "شنبه", Sun: "یکشنبه", Mon: "دوشنبه", Tue: "سه‌شنبه", Wed: "چهارشنبه", Thu: "پنجشنبه", Fri: "جمعه" };
/** "بیشتر سه‌شنبه‌ها عصر، کرج". */
export const habit = (u: Usual | null) => (u && (u.weekday || u.part) ? `بیشتر ${[u.weekday && `${weekdays[u.weekday]}‌ها`, u.part && partName[u.part]].filter(Boolean).join(" ")}، ${facts[u.office].name}` : null);
/** Why they stand where they stand, in one sentence. */
export function why(x: Sense, day = today()): string {
  const past = x.expected ? daysBetween(x.expected, day) : 0, own = rhythm(x);
  if (x.next) return "نوبت دارد";
  if (x.stage === "new") return "هنوز نیامده است";
  if (x.stage === "due" || x.stage === "late" || (x.stage === "away" && x.expected)) {
    const when = past > 0 ? `${stretch(past)} از وقتش گذشته` : past === 0 ? "امروز وقتش است" : `${stretch(-past)} دیگر وقتش است`;
    return own ? `${own}؛ ${when}` : `${when.replace("وقتش", "وقت مراجعه‌اش")}`;
  }
  if (x.stage === "away") return `${stretch(daysBetween(x.last!, day))} است نیامده`;
  if (x.stage === "once") return `یک بار آمده، ${stretch(Math.max(1, daysBetween(x.last!, day)))} پیش`;
  return own ?? `${faDigits(x.visits)} بار آمده، آخرین بار ${stretch(Math.max(1, daysBetween(x.last!, day)))} پیش`;
}
export type Useful = { act: "book" | "found" | "news"; text: string; label: string };
/** The one next step on someone's record, or nothing. What is open or already arranged comes before any of these, and is shown elsewhere on that page. */
export function usefulFor(x: Sense, day = today()): Useful | null {
  if (x.matter) return null;
  if (!x.next && (x.stage === "due" || x.stage === "late" || x.stage === "away")) return { act: "book", text: why(x, day), label: "نوبت" };
  if (!x.source && x.first && daysBetween(x.first, day) <= 60) return { act: "found", text: "چطور با مطب آشنا شد؟", label: "" };
  if (!x.asked && x.visits > 0) return { act: "news", text: "هنوز نپرسیده‌اید خبر مطب را می‌خواهد یا نه", label: "می‌خواهد" };
  return null;
}
