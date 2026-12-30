/**
 * Campaigns. Who gets one follows from the records and from what they asked for: a yes to news, an email, no warning that
 * is still open, and nothing else from us lately. The doctor signs before anything goes out. One in ten is held back by
 * chance, so that what the letters really did can be told apart from what would have happened anyway.
 */
import { randomBytes } from "node:crypto";
import { BOAST, campaignKind, campaignKinds, seasons, TREATMENT, type CampaignKind } from "@/content/campaigns";
import { doctor, isOfficeId, offices, type OfficeId } from "@/content/practice";
import { doctorOnly } from "./access";
import { clubRules, giveFor } from "./club";
import { addDays, clockNow, faDigits, longDay, near, persianParts, today, weekdayOf } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { mailOn, moment } from "./mail";
import { demo } from "./mode";
import { mayTellPatient } from "./model";
import { newsLeft, notify, settle } from "./notify";
import { ORIGIN } from "./origin";
import { Refused } from "./refused";
import { closedOn, closuresFrom, hoursOf } from "./schedule";
import { log, sha, type Staff } from "./staff";

export type About = { office?: OfficeId; day?: string; slug?: string; season?: string };
export type Campaign = { id: string; kind: CampaignKind; name: string; subject: string; body: string; about: About; standing: boolean; gift: number | null; gift_days: number | null; hold: number; state: "draft" | "on" | "done" | "stopped"; created_at: Date; signed_at: Date | null; ended_at: Date | null; by: string | null };
const cols = "c.id, c.kind, c.name, c.subject, c.body, c.about, c.standing, c.gift, c.gift_days, c.hold, c.state, c.created_at, c.signed_at, c.ended_at, s.name as by";
const canWrite = (s: Staff) => { if (s.role === "assistant") throw new Refused("کمپین‌ها با پزشک و مدیر است."); };
/** The fewest days between two of these to one person. */
export const GAP = 21;
export const WINDOW = 45;

export const allCampaigns = (q: Q) => many<Campaign>(q, `select ${cols} from clinic.campaigns c left join clinic.staff s on s.id = c.signed_by order by c.state = 'on' desc, c.updated_at desc limit 80`);
export const campaignOf = (q: Q, id: string) => (isId(id) ? one<Campaign>(q, `select ${cols} from clinic.campaigns c left join clinic.staff s on s.id = c.signed_by where c.id = $1`, [id]) : Promise.resolve(undefined));

/* who it is for */
const upcoming = "exists (select 1 from clinic.visits u where u.patient_id = p.id and u.status in ('new', 'confirmed') and u.day >= $1)";
const who: Record<CampaignKind, (a: About) => string> = {
  due: () => `exists (select 1 from clinic.returns r where r.patient_id = p.id and r.status = 'open' and r.kind in ('review', 'repeat') and r.due between $1::date - 60 and $1::date + 10) and not ${upcoming}`,
  second: () => `v.n = 1 and v.last between $1::date - 75 and $1::date - 28 and not ${upcoming}`,
  lapsed: () => `v.last between $1::date - 540 and $1::date - 180 and not ${upcoming}`,
  quiet: (a) => `v.last between $1::date - 540 and $1::date - 21 and not ${upcoming}${a.office && isOfficeId(a.office) ? ` and exists (select 1 from clinic.visits o where o.patient_id = p.id and o.office = '${a.office}' and o.status = 'done')` : ""}`,
  season: () => "true", read: () => "true",
  friends: () => "exists (select 1 from clinic.members m where m.patient_id = p.id and m.left_at is null)",
};
export type Person = { id: string; name: string; email: string | null; news: boolean; news_key: string; recent: boolean; warned: boolean; inside: boolean; member: boolean; invite: string | null };
const people = (q: Q, c: Pick<Campaign, "id" | "kind" | "about">, day: string) => many<Person>(q, `select p.id, p.name, p.email, p.news, p.news_key,
    exists (select 1 from clinic.campaign_people x where x.patient_id = p.id and x.arm = 'sent' and x.at > $1::date - ${GAP}) as recent,
    exists (select 1 from clinic.checkins k where k.patient_id = p.id and k.feeling = 'warning' and k.seen_at is null) as warned,
    exists (select 1 from clinic.campaign_people x where x.patient_id = p.id and x.campaign_id = $2 ${c.kind === "due" || c.kind === "lapsed" ? "and x.at > $1::date - 180" : ""}) as inside,
    m.patient_id is not null as member, m.invite
  from clinic.patients p left join lateral (select max(day) as last, count(*)::int as n from clinic.visits where patient_id = p.id and status = 'done') v on true left join clinic.members m on m.patient_id = p.id and m.left_at is null
  where ${who[c.kind](c.about)} order by v.last desc nulls last limit 5000`, [day, c.id]);
const fits = (p: Person, gift: boolean) => Boolean(p.email) && p.news && !p.recent && !p.warned && !p.inside && (!gift || p.member);
export type Reach = { all: number; fit: number; held: number; silent: number; noEmail: number; recent: number; names: string[] };
export async function reach(q: Q, c: Pick<Campaign, "id" | "kind" | "about" | "gift" | "hold">, day = today()): Promise<Reach> {
  const list = (await people(q, c, day)).filter((p) => !p.inside), ok = list.filter((p) => fits(p, Boolean(c.gift)));
  return { all: list.length, fit: ok.length, held: ok.filter((p) => held(c, p.id)).length, silent: list.filter((p) => p.email && !p.news).length, noEmail: list.filter((p) => !p.email).length, recent: list.filter((p) => p.email && p.news && p.recent).length, names: ok.slice(0, 8).map((p) => p.name) };
}
/** Chance, but the same each time it is asked. */
const held = (c: Pick<Campaign, "id" | "hold">, patient: string) => parseInt(sha(`${c.id}${patient}`).slice(0, 8), 16) % 100 < c.hold;
export const listeners = async (q: Q) => (await one<{ news: number; mailed: number; all: number; left: number }>(q, "select count(*) filter (where news and email is not null)::int as news, count(*) filter (where email is not null)::int as mailed, count(*)::int as all, (select count(*)::int from clinic.campaign_people where left_at > now() - interval '90 days') as left from clinic.patients"))!;

/* what it says */
const filled = (t: string, a: About, title = "") => t.replace(/\{روز\}/g, a.day ? longDay(a.day) : "").replace(/\{مطب\}/g, a.office ? offices[a.office].name : "").replace(/\{عنوان\}/g, title);
export async function newCampaign(db: Db, s: Staff, kind: string, about: About) {
  canWrite(s);
  const k = campaignKind(kind);
  if (!k) throw new Refused("نوع کمپین را انتخاب کنید.");
  let { subject, body, name } = k;
  const a: About = {};
  if (k.id === "quiet") {
    if (!about.office || !isOfficeId(about.office) || !/^\d{4}-\d{2}-\d{2}$/.test(about.day ?? "") || about.day! <= today() || !offices[about.office].days.includes(weekdayOf(about.day!))) throw new Refused("روز و مطب را انتخاب کنید.");
    a.office = about.office; a.day = about.day!; name = `${longDay(a.day)}، ${offices[a.office].name}`;
  }
  if (k.id === "season") { const x = seasons.find((y) => y.id === about.season) ?? seasonNow(); a.season = x.id; ({ subject, body, name } = x); }
  let title = "";
  if (k.id === "read") {
    const p = await one<{ slug: string; title: string }>(db, "select slug, title from clinic.pieces where published_at is not null and slug is not null and ($1::text is null or slug = $1) order by published_at desc limit 1", [about.slug ?? null]);
    if (!p) throw new Refused("اول نوشته‌ای در سایت منتشر کنید.");
    a.slug = p.slug; title = p.title; name = p.title;
  }
  const row = await one<{ id: string }>(db, "insert into clinic.campaigns (kind, name, subject, body, about, standing, created_by) values ($1, $2, $3, $4, $5, $6, $7) returning id", [k.id, name.slice(0, 80), filled(subject, a, title), filled(body, a, title), JSON.stringify(a), k.standing, s.id]);
  await log(db, s.id, "campaign.new", { detail: { kind: k.id } });
  return row!.id;
}
export type Edit = { subject: string; body: string; gift: number | null; giftDays: number | null; hold: number };
export async function saveCampaign(db: Db, s: Staff, id: string, e: Edit) {
  canWrite(s);
  if (e.gift !== null && (e.gift < 10_000 || e.gift > 20_000_000)) throw new Refused("مبلغ هدیه درست نیست.");
  if (e.gift && !(e.giftDays && e.giftDays >= 3 && e.giftDays <= 365)) throw new Refused("مهلت هدیه را به روز بنویسید، از ۳ تا ۳۶۵.");
  if (e.gift && !(await clubRules(db)).on) throw new Refused("هدیه از راه باشگاه داده می‌شود و باشگاه هنوز باز نیست.");
  if (!(e.hold >= 0 && e.hold <= 50)) throw new Refused("گروه مقایسه باید بین صفر و ۵۰ درصد باشد.");
  if (!(await one(db, "update clinic.campaigns set subject = $2, body = $3, gift = $4, gift_days = $5, hold = $6, updated_at = now() where id::text = $1 and state = 'draft' returning 1", [id, e.subject.trim().slice(0, 120), e.body.trim().slice(0, 3000), e.gift, e.gift ? e.giftDays : null, Math.round(e.hold)]))) throw new Refused("این کمپین دیگر پیش‌نویس نیست.");
}
/** What has to change before it may be sent. */
export function troubles(c: Pick<Campaign, "kind" | "subject" | "body">): string[] {
  const all = `${c.subject}\n${c.body}`, out: string[] = [], k = campaignKind(c.kind)!;
  if (c.subject.trim().length < 4 || c.body.trim().length < 20) out.push("عنوان و متن را کامل بنویسید.");
  const t = k.fromRecord && TREATMENT.exec(all.replace(/\u200c/g, " "));
  if (t) out.push(`«${t[0]}» را بردارید. این ایمیل از روی پرونده فرستاده می‌شود و نباید معلوم کند کسی چه درمانی گرفته است.`);
  const b = BOAST.exec(all.replace(/\u200c/g, " "));
  if (b) out.push(`«${b[0]}» تبلیغ اغراق‌آمیز است و برای مطب پزشک مناسب نیست.`);
  else if (!mayTellPatient(all)) out.push("جمله‌ای در متن شبیه وعده یا توصیه‌ی دارویی است.");
  if (/https?:|www\.|\.com|\.ir/i.test(all)) out.push("لینک ننویسید؛ دکمه‌ی نوبت خودش اضافه می‌شود.");
  return out;
}
export const goTo: Record<CampaignKind, string> = { due: "گرفتن نوبت", second: "گرفتن نوبت", lapsed: "گرفتن نوبت", quiet: "گرفتن نوبت", season: "گرفتن نوبت", read: "خواندن در سایت", friends: "لینک دعوت شما" };
/** The whole letter, as one person gets it. */
export function letterOf(c: Pick<Campaign, "kind" | "body" | "gift" | "gift_days">, p: { name: string; link: string; stop: string }, day = today()) {
  const gift = c.gift ? `\n\n${c.gift.toLocaleString("fa-IR")} تومان اعتبار تا ${longDay(addDays(day, c.gift_days ?? 30))} برای شما گذاشته‌ایم. در مطب از مبلغی که می‌پردازید کم می‌شود.` : "";
  return `سلام ${p.name}،\n\n${c.body.trim()}${gift}\n\n${goTo[c.kind]}: ${p.link}\n\nمطب ${doctor.name}\nکرج: ${offices.karaj.phone}\nتهران: ${offices.tehran.phone}\n\nدیگر از این ایمیل‌ها نفرستید: ${p.stop}`;
}
export const stopLink = (key: string) => `${ORIGIN}/n/${key}`;

/* sending */
export async function startCampaign(db: Db, s: Staff, id: string, now = new Date()) {
  doctorOnly(s);
  if (!mailOn() && !demo()) throw new Refused("فرستادن ایمیل هنوز روشن نیست.");
  const c = await campaignOf(db, id);
  if (!c || c.state !== "draft") throw new Refused("این کمپین دیگر پیش‌نویس نیست.");
  const wrong = troubles(c);
  if (wrong.length) throw new Refused(wrong[0]!);
  if (c.kind === "quiet" && c.about.day! <= today(now)) throw new Refused("آن روز گذشته است.");
  if (!c.standing && !(await reach(db, c, today(now))).fit) throw new Refused("هنوز کسی نیست که این ایمیل به او برسد.");
  await db.query("update clinic.campaigns set state = 'on', signed_by = $2, signed_at = $3, updated_at = now() where id = $1 and state = 'draft'", [id, s.id, now])
    .catch((e: { constraint?: string }) => { throw e.constraint === "campaigns_one_standing" ? new Refused("یک کمپین همیشگی از همین نوع روشن است. اول آن را ببندید.") : e; });
  await log(db, s.id, "campaign.start", { detail: { id, kind: c.kind } });
  const n = await enroll(db, { ...c, state: "on" }, now);
  if (!c.standing) await db.query("update clinic.campaigns set state = 'done', ended_at = now(), updated_at = now() where id = $1", [id]);
  return n;
}
export async function stopCampaign(db: Db, s: Staff, id: string) {
  canWrite(s);
  if (!isId(id) || !(await one(db, "update clinic.campaigns set state = 'stopped', ended_at = now(), updated_at = now() where id = $1 and state = 'on' returning 1", [id]))) throw new Refused("این کمپین روشن نیست.");
  await settle(db, `campaign:${id}`, "stopped");
  await db.query("update clinic.outbox set status = 'dropped' where campaign_id = $1 and (status = 'waiting' or (status = 'handed' and send_at > now()))", [id]);
  await log(db, s.id, "campaign.stop", { detail: { id } });
}
export async function dropCampaign(db: Db, s: Staff, id: string) {
  canWrite(s);
  if (!isId(id) || !(await one(db, "delete from clinic.campaigns where id = $1 and state = 'draft' returning 1", [id]))) throw new Refused("فقط پیش‌نویس پاک می‌شود.");
}
/** Nobody is written to at night: from ten in the morning to eight in the evening in Tehran. */
export function polite(now = new Date()) {
  const clock = clockNow(now), day = today(now);
  return clock < "10:00" ? moment(day, "10:00") : clock >= "20:00" ? moment(addDays(day, 1), "10:00") : now;
}
const key = () => Array.from(randomBytes(10), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
/** Brings in everyone who fits now. Safe to run every morning: nobody is written to twice. */
async function enroll(db: Db, c: Campaign, now = new Date()) {
  const day = today(now), list = (await people(db, c, day)).filter((p) => fits(p, Boolean(c.gift))), at = polite(now), rules = c.gift ? await clubRules(db) : null;
  let sent = 0;
  for (const p of list) sent += await transaction(db, async (q) => {
    const k = key(), off = held(c, p.id);
    // At the ceiling for news in all media together, they are neither written to nor counted among those held back.
    if (!(await newsLeft(q, p.id))) return 0;
    if (!(await one(q, "select 1 from clinic.patients where id = $1 and news and not exists (select 1 from clinic.outbox where campaign_id = $2 and email = $3 and created_at > now() - interval '21 days') for share", [p.id, c.id, p.email]))) return 0;
    if (!(await one(q, `insert into clinic.campaign_people (campaign_id, patient_id, arm, key, at) values ($1, $2, $3, $4, $5) on conflict (campaign_id, patient_id) do update set arm = excluded.arm, key = excluded.key, at = excluded.at, opened_at = null where clinic.campaign_people.at < $5::timestamptz - interval '180 days' returning 1`, [c.id, p.id, off ? "held" : "sent", k, now]))) return 0;
    if (off) return 0;
    if (c.gift && rules?.on) await giveFor(q, rules, { patient: p.id, toman: c.gift, tag: `campaign:${c.id}:${day}`, why: c.name, ends: addDays(day, c.gift_days ?? 30) }, day);
    const link = c.kind === "friends" && p.invite ? `${ORIGIN}/f/${p.invite}` : `${ORIGIN}/g/${k}`;
    const told = await notify(q, "news.letter", { to: { patient: p.id }, about: `campaign:${c.id}`, key: `${c.id} ${k}`, at, campaign: c.id, href: new URL(link).pathname, words: { title: c.subject, letter: { subject: c.subject, body: letterOf(c, { name: p.name, link, stop: stopLink(p.news_key) }, day) } } }, now);
    // The gift and their place among the counted belong to the letter. Without it, nothing of this happened.
    if (!told.went) throw new Unreached();
    return 1;
  }).catch((e) => { if (!(e instanceof Unreached)) throw e; return 0; });
  return sent;
}
class Unreached extends Error {}
export async function campaignsMorning(db: Db, now = new Date()) {
  let n = 0;
  for (const c of await many<Campaign>(db, `select ${cols} from clinic.campaigns c left join clinic.staff s on s.id = c.signed_by where c.state = 'on' and c.standing order by array_position(array['due', 'second', 'lapsed'], c.kind)`)) n += await enroll(db, c, now);
  return n;
}
/** Where a letter's link leads. Remembers that it was used, and nothing else about whoever used it. */
export async function opened(db: Db, k: string): Promise<string> {
  const row = /^[a-z0-9]{10}$/.test(k) ? await one<{ kind: CampaignKind; about: About }>(db, "update clinic.campaign_people x set opened_at = coalesce(opened_at, now()) from clinic.campaigns c where c.id = x.campaign_id and x.key = $1 returning c.kind, c.about", [k]) : undefined;
  if (row?.kind === "read" && row.about.slug) return `/read/${row.about.slug}`;
  return row?.about.office ? `/book?office=${row.about.office}` : "/book";
}
/** "Do not write to me again", from the letter itself. */
export async function stopNews(db: Db, k: string, on = false) {
  const row = isId(k) ? await one<{ id: string; email: string | null }>(db, "update clinic.patients set news = $2, news_at = now(), updated_at = now() where news_key = $1 returning id, email", [k, on]) : undefined;
  if (!row) return false;
  // One address can stand on several records of a family. Whoever reads it said stop for all of them.
  if (!on && row.email) await db.query("update clinic.patients set news = false, news_at = now(), updated_at = now() where email = $1 and news", [row.email]);
  await db.query("update clinic.campaign_people set left_at = case when $2 then null else now() end where (campaign_id, patient_id) = (select campaign_id, patient_id from clinic.campaign_people where patient_id = $1 and arm = 'sent' order by at desc limit 1)", [row.id, on]);
  if (!on && row.email) await db.query("update clinic.outbox set status = 'dropped' where email = $1 and kind in ('campaign', 'club') and (status = 'waiting' or (status = 'handed' and send_at > now()))", [row.email]);
  return true;
}

/* what came of it */
export type Result = { id: string; sent: number; held: number; opened: number; booked: number; came: number; heldCame: number; left: number; income: number; gifts: number };
export const results = (q: Q, id: string | null = null) => many<Result>(q, `select x.campaign_id as id, count(*) filter (where arm = 'sent')::int as sent, count(*) filter (where arm = 'held')::int as held, count(*) filter (where opened_at is not null)::int as opened,
    count(*) filter (where arm = 'sent' and b.n > 0)::int as booked, count(*) filter (where arm = 'sent' and v.n > 0)::int as came, count(*) filter (where arm = 'held' and v.n > 0)::int as "heldCame", count(*) filter (where left_at is not null)::int as left,
    coalesce(sum(m.toman) filter (where arm = 'sent' and v.n > 0), 0)::bigint as income, coalesce(sum(g.toman), 0)::bigint as gifts
  from clinic.campaign_people x
  left join lateral (select count(*)::int as n from clinic.visits where patient_id = x.patient_id and created_at >= x.at and created_at < x.at + interval '${WINDOW} days' and status <> 'cancelled') b on true
  left join lateral (select count(*)::int as n from clinic.visits where patient_id = x.patient_id and status in ('arrived', 'done') and created_at >= x.at and day between x.at::date and x.at::date + ${WINDOW}) v on true
  left join lateral (select sum(toman) as toman from clinic.payments where patient_id = x.patient_id and void_at is null and method <> 'credit' and day between x.at::date and x.at::date + ${WINDOW}) m on true
  left join lateral (select sum(u.toman) as toman from clinic.credits c join clinic.credit_uses u on u.credit_id = c.id and u.void_at is null where c.patient_id = x.patient_id and c.tag like 'campaign:' || x.campaign_id || ':%') g on true
  where $1::uuid is null or x.campaign_id = $1 group by 1`, [id]);
/** Visits the letters themselves brought, by comparing with those who were held back. Null while there are too few to say. */
export function lift(r: Result): number | null {
  if (r.sent < 20 || r.held < 5) return null;
  return Math.round((r.came / r.sent - r.heldCame / r.held) * r.sent);
}

/* what is worth sending now */
const seasonNow = (day = today()) => { const m = persianParts(day)[1]; return seasons.find((x) => x.months.includes(m)) ?? seasons[0]!; };
export type Idea = { key: string; kind: CampaignKind; about: About; title: string; detail: string; fit: number };
const mins = (c: string) => Number(c.slice(0, 2)) * 60 + Number(c.slice(3, 5));
/** The emptiest day of the next ten, if it is really empty. */
export async function quietDay(q: Q, day = today()): Promise<{ day: string; office: OfficeId; full: number } | null> {
  const [hours, closed, used] = await Promise.all([hoursOf(q), closuresFrom(q, day), many<{ office: OfficeId; day: string; minutes: number }>(q, "select office, day, sum(minutes)::int as minutes from clinic.visits where day between $1::date + 2 and $1::date + 10 and status in ('new', 'confirmed') group by 1, 2", [day])]);
  let best: { day: string; office: OfficeId; full: number } | null = null;
  for (let i = 3; i <= 10; i++) for (const office of ["karaj", "tehran"] as const) {
    const d = addDays(day, i), h = hours[office][weekdayOf(d)];
    if (!h || !offices[office].days.includes(weekdayOf(d)) || closedOn(closed, office, d)) continue;
    const full = Math.round(((used.find((u) => u.office === office && u.day === d)?.minutes ?? 0) / (mins(h.closes) - mins(h.opens))) * 100);
    if (full < 35 && (!best || full < best.full)) best = { day: d, office, full };
  }
  return best;
}
/** Read from the clinic's own books, most useful first. Nothing here is a guess by a model. */
export async function ideas(q: Q, day = today()): Promise<Idea[]> {
  const [mine, quiet, piece, rules] = await Promise.all([
    many<{ kind: CampaignKind; state: string; about: About; at: Date }>(q, "select kind, state, about, coalesce(signed_at, created_at) as at from clinic.campaigns where state in ('draft', 'on') or coalesce(ended_at, created_at) > now() - interval '60 days'"),
    quietDay(q, day), one<{ slug: string; title: string }>(q, "select slug, title from clinic.pieces where published_at > now() - interval '45 days' and slug is not null order by published_at desc limit 1"), clubRules(q),
  ]);
  const has = (k: CampaignKind, same: (a: About) => boolean = () => true) => mine.some((m) => m.kind === k && (campaignKind(k)!.standing ? m.state !== "done" && m.state !== "stopped" : true) && same(m.about));
  const out: Idea[] = [], add = async (kind: CampaignKind, about: About, title: (r: Reach) => string, detail: string) => { const r = await reach(q, { id: "00000000-0000-0000-0000-000000000000", kind, about, gift: null, hold: 0 }, day); if (r.all) out.push({ key: `${kind}${about.day ?? about.slug ?? about.season ?? ""}`, kind, about, title: title(r), detail: detail || (r.fit < r.all ? `به ${faDigits(r.fit)} نفرشان می‌شود ایمیل فرستاد` : ""), fit: r.fit }); };
  if (!has("due")) await add("due", {}, (r) => `${faDigits(r.all)} نفر وقت مراجعه‌ی بعدی‌شان رسیده و نوبت ندارند`, "");
  if (quiet && !has("quiet", (a) => a.day === quiet.day && a.office === quiet.office)) await add("quiet", { office: quiet.office, day: quiet.day }, () => `${longDay(quiet.day)} در ${offices[quiet.office].name} ${quiet.full ? `فقط ${faDigits(quiet.full)}٪ پر است` : "هنوز خالی است"}`, near(quiet.day, day));
  if (!has("second")) await add("second", {}, (r) => `${faDigits(r.all)} نفر بعد از اولین ویزیت برنگشته‌اند`, "");
  if (!has("lapsed")) await add("lapsed", {}, (r) => `${faDigits(r.all)} نفر بیش از شش ماه است نیامده‌اند`, "");
  if (piece && !has("read", (a) => a.slug === piece.slug)) await add("read", { slug: piece.slug }, () => `«${piece.title}» هنوز برای کسی فرستاده نشده`, "");
  const x = seasonNow(day);
  if (!has("season", (a) => a.season === x.id)) await add("season", { season: x.id }, () => `نکته‌ی این فصل: ${x.name}`, "");
  if (rules.on && !has("friends")) await add("friends", {}, () => "اعضا را به معرفی دوستان دعوت کنید", "");
  return out;
}
export { campaignKinds };

/** What a model may know when it writes: the reason, the day, the page. Never a name, a number of people or anything from a record. */
export async function factsFor(q: Q, c: Campaign): Promise<string[]> {
  const k = campaignKind(c.kind)!, piece = c.about.slug ? await one<{ title: string; body: string }>(q, "select title, body from clinic.pieces where slug = $1", [c.about.slug]) : undefined;
  return [`برای چه کسانی: ${k.line}`, ...(c.about.day ? [`روز: ${longDay(c.about.day)}`] : []), ...(c.about.office ? [`مطب: ${offices[c.about.office].name}`] : []), ...(piece ? [`عنوان نوشته: ${piece.title}`, `آغاز نوشته: ${piece.body.replace(/^## .*$/gm, "").replace(/\s+/g, " ").slice(0, 500)}`] : []), `پیش‌نویس: ${c.subject}\n${c.body}`];
}
