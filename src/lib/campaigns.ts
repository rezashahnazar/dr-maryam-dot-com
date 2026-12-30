/**
 * Campaigns, and journeys: the letters that go by themselves, to each person in their own time. Who gets one follows from
 * what the books say about them (lib/patient-sense.ts) and from what they asked for: a yes to news, an email, nothing open
 * that comes first, and nothing else from us lately. The doctor signs before anything goes out. One in ten is held back by
 * chance, so that what the letters really did can be told apart from what would have happened anyway.
 *
 * A journey is a campaign that keeps going: one row for each kind, one to three letters. It ends for someone the moment
 * they book, write, have something open or say no. The first two and the last are seen to in the database (migration 0022).
 */
import { randomBytes } from "node:crypto";
import { BOAST, campaignKind, campaignKinds, isJourney, journeyIds, MOST_LETTERS, seasons, TELLS_OF_FRIEND, TREATMENT, type CampaignKind, type JourneyId, type Step } from "@/content/campaigns";
import { doctor, isOfficeId, offices, type OfficeId } from "@/content/practice";
import { doctorOnly } from "./access";
import { clubRules, giveFor } from "./club";
import { addDays, clockNow, daysBetween, faDigits, longDay, near, persianParts, today, weekdayOf } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { groupTest } from "./groups";
import { mailOn, moment } from "./mail";
import { demo } from "./mode";
import { mayTellPatient } from "./model";
import { newsLeft, notify, practiceOf, settle } from "./notify";
import { ORIGIN } from "./origin";
import { partOf, senses, type Sense } from "./patient-sense";
import { Refused } from "./refused";
import { closedOn, closuresFrom, hoursOf, offers, onlineOn, type Offers } from "./schedule";
import { log, sha, type Staff } from "./staff";

export type About = { office?: OfficeId; day?: string; slug?: string; season?: string; /** A group, by its name in the code or its id, and what it was called that day. */ group?: string; called?: string };
export type Campaign = { id: string; kind: CampaignKind; name: string; subject: string; body: string; about: About; standing: boolean; gift: number | null; gift_days: number | null; hold: number; state: "draft" | "on" | "done" | "stopped"; /** The letters after the first. */ steps: Step[]; created_at: Date; signed_at: Date | null; ended_at: Date | null; by: string | null };
const cols = "c.id, c.kind, c.name, c.subject, c.body, c.about, c.standing, c.gift, c.gift_days, c.hold, c.steps, c.state, c.created_at, c.signed_at, c.ended_at, s.name as by";
const canWrite = (s: Staff) => { if (s.role === "assistant") throw new Refused("کمپین‌ها با پزشک و مدیر است."); };
/** The fewest days between two of these to one person. */
export const GAP = 21;
export const WINDOW = 45;

export const allCampaigns = (q: Q) => many<Campaign>(q, `select ${cols} from clinic.campaigns c left join clinic.staff s on s.id = c.signed_by order by c.state = 'on' desc, c.updated_at desc limit 80`);
export const campaignOf = (q: Q, id: string) => (isId(id) ? one<Campaign>(q, `select ${cols} from clinic.campaigns c left join clinic.staff s on s.id = c.signed_by where c.id = $1`, [id]) : Promise.resolve(undefined));

/* who it is for */
/** So long after their last letter someone is left alone, unless the journey they are in has one more to say. */
const LATE_BY = 540;
const who: Record<Exclude<CampaignKind, "group">, (x: Sense, ago: number, a: About, day: string) => boolean> = {
  welcome: (x, ago) => x.visits === 1 && !x.next && ago >= 1 && ago <= 3,
  second: (x, ago) => x.visits === 1 && !x.next && ago >= 28 && ago <= 75,
  due: (x) => x.stage === "due",
  late: (x) => x.stage === "late",
  lapsed: (x, ago) => x.stage === "away" && ago <= LATE_BY,
  // The day itself, or one of the two after it, if a morning was missed.
  birthday: (x, _ago, _a, day) => Boolean(x.joined) && daysBetween(x.joined!, day) > 300 && [0, 1, 2].some((i) => { const [, m, d] = persianParts(addDays(day, -i)), [, jm, jd] = persianParts(x.joined!); return m === jm && d === jd; }),
  // Weeks later and never on the day, so that the letter does not tell when the friend was here.
  friend: (x, _ago, _a, day) => Boolean(x.friendAt) && daysBetween(x.friendAt!, day) >= 21 && daysBetween(x.friendAt!, day) <= 35,
  quiet: (x, ago, a) => ago >= 21 && ago <= LATE_BY && !x.next && (!a.office || x.places.includes(a.office)),
  season: () => true, read: () => true, friends: (x) => x.member,
};
type Extra = { id: string; email: string | null; news_key: string; invite: string | null; recent: boolean; inside: boolean };
export type Person = Sense & Extra;
async function people(q: Q, c: Pick<Campaign, "id" | "kind" | "about">, day: string, all?: readonly Sense[]): Promise<Person[]> {
  const everyone = all ?? (await senses(q, day)), group = c.kind === "group" ? await groupTest(q, c.about.group ?? "") : null, k = campaignKind(c.kind)!;
  const list = everyone.filter((x) => (c.kind === "group" ? group!(x, day) : who[c.kind](x, x.last ? daysBetween(x.last, day) : 9999, c.about, day)));
  const more = new Map((await many<Extra>(q, `select p.id, p.email, p.news_key, m.invite,
      exists (select 1 from clinic.campaign_people x where x.patient_id = p.id and x.arm = 'sent' and coalesce(x.last_at, x.at) > $1::date - ${GAP}) as recent,
      exists (select 1 from clinic.campaign_people x where x.patient_id = p.id and x.campaign_id = $2 and x.at > $1::date - $3::int) as inside
    from clinic.patients p left join clinic.members m on m.patient_id = p.id and m.left_at is null where p.id = any($4)`, [day, c.id, k.again ?? 36500, list.map((x) => x.id)])).map((x) => [x.id, x]));
  return list.flatMap((x) => { const m = more.get(x.id); return m ? [{ ...x, ...m }] : []; }).sort((a, b) => ((a.last ?? "") < (b.last ?? "") ? 1 : -1));
}
const fits = (c: Pick<Campaign, "kind" | "gift">, p: Person) => Boolean(p.email) && p.way === "email" && p.news && !p.recent && !p.matter && !p.inside && (!c.gift || p.member) && !(campaignKind(c.kind)!.invites && p.early);
export type Reach = { all: number; fit: number; held: number; silent: number; noEmail: number; recent: number; /** Something open comes first. */ open: number; names: string[] };
export async function reach(q: Q, c: Pick<Campaign, "id" | "kind" | "about" | "gift" | "hold">, day = today(), all?: readonly Sense[]): Promise<Reach> {
  const list = (await people(q, c, day, all)).filter((p) => !p.inside), ok = list.filter((p) => fits(c, p));
  return { all: list.length, fit: ok.length, held: ok.filter((p) => held(c, p.id)).length, silent: list.filter((p) => p.email && !p.news).length, noEmail: list.filter((p) => !p.email).length, recent: list.filter((p) => p.email && p.news && p.recent).length, open: list.filter((p) => p.email && p.news && !p.recent && p.matter).length, names: ok.slice(0, 8).map((p) => p.name) };
}
/** Chance, but the same each time it is asked. Another time round it is another draw, so nobody is left out for good. */
const held = (c: Pick<Campaign, "id" | "hold">, patient: string, pass = 1) => parseInt(sha(`${c.id}${patient}${pass > 1 ? pass : ""}`).slice(0, 8), 16) % 100 < c.hold;
export const listeners = async (q: Q) => (await one<{ news: number; mailed: number; all: number; left: number }>(q, "select count(*) filter (where news and email is not null)::int as news, count(*) filter (where email is not null)::int as mailed, count(*)::int as all, (select count(*)::int from clinic.campaign_people where left_at > now() - interval '90 days') as left from clinic.patients"))!;

/* what it says */
const filled = (t: string, a: About, title = "") => t.replace(/\{روز\}/g, a.day ? longDay(a.day) : "").replace(/\{مطب\}/g, a.office ? offices[a.office].name : "").replace(/\{عنوان\}/g, title);
export async function newCampaign(db: Q, s: Staff, kind: string, about: About) {
  canWrite(s);
  const k = campaignKind(kind);
  if (!k) throw new Refused("نوع کمپین را انتخاب کنید.");
  let { subject, body, name } = k;
  const steps = k.steps ?? [];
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
  if (k.id === "group") {
    const g = await groupTest(db, about.group ?? "", s);
    a.group = about.group!; a.called = g.called; name = g.called;
  }
  const row = await one<{ id: string }>(db, "insert into clinic.campaigns (kind, name, subject, body, about, standing, steps, created_by) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id", [k.id, name.slice(0, 80), filled(subject, a, title), filled(body, a, title), JSON.stringify(a), k.standing, JSON.stringify(steps), s.id]);
  await log(db, s.id, "campaign.new", { detail: { kind: k.id } });
  return row!.id;
}
export type Edit = { subject: string; body: string; gift: number | null; giftDays: number | null; hold: number; /** The letters after the first. Left as they are when not given. */ steps?: Step[] };
export async function saveCampaign(db: Db, s: Staff, id: string, e: Edit) {
  canWrite(s);
  const c = await campaignOf(db, id), open = c && (c.state === "draft" || (c.standing && c.state === "stopped") || (c.standing && c.state === "on"));
  if (!open) throw new Refused("این کمپین دیگر پیش‌نویس نیست.");
  // What is already going out changes only by the hand that signs it.
  if (c.state === "on") doctorOnly(s);
  if (e.gift !== null && (e.gift < 10_000 || e.gift > 20_000_000)) throw new Refused("مبلغ هدیه درست نیست.");
  if (e.gift && !(e.giftDays && e.giftDays >= 3 && e.giftDays <= 365)) throw new Refused("مهلت هدیه را به روز بنویسید، از ۳ تا ۳۶۵.");
  if (e.gift && !(await clubRules(db)).on) throw new Refused("هدیه از راه باشگاه داده می‌شود و باشگاه هنوز باز نیست.");
  if (!(e.hold >= 0 && e.hold <= 50)) throw new Refused("گروه مقایسه باید بین صفر و ۵۰ درصد باشد.");
  const steps = (e.steps ?? c.steps).map((x) => ({ after: Math.round(x.after), subject: x.subject.trim().slice(0, 120), body: x.body.trim().slice(0, 3000) }));
  if (steps.length > (c.standing ? MOST_LETTERS - 1 : 0)) throw new Refused("بیشتر از سه ایمیل پشت سر هم برای یک نفر زیاد است.");
  if (steps.some((x) => !(x.after >= 3 && x.after <= 60))) throw new Refused("فاصله‌ی دو ایمیل باید بین ۳ و ۶۰ روز باشد.");
  const next = { kind: c.kind, subject: e.subject.trim().slice(0, 120), body: e.body.trim().slice(0, 3000), steps };
  if (c.state === "on") { const wrong = troubles(next); if (wrong.length) throw new Refused(wrong[0]!); }
  if (!(await one(db, "update clinic.campaigns set subject = $2, body = $3, gift = $4, gift_days = $5, hold = $6, steps = $7, updated_at = now(), signed_at = case when state = 'on' then now() else signed_at end, signed_by = case when state = 'on' then $8::uuid else signed_by end where id::text = $1 and state = $9 returning 1", [id, next.subject, next.body, e.gift, e.gift ? e.giftDays : null, Math.round(e.hold), JSON.stringify(steps), s.id, c.state]))) throw new Refused("همین حالا کس دیگری این را عوض کرد. صفحه را تازه کنید.");
  if (c.state === "on") await log(db, s.id, "campaign.sign", { detail: { id, kind: c.kind } });
}
/** What has to change before it may be sent. */
export function troubles(c: Pick<Campaign, "kind" | "subject" | "body"> & { steps?: readonly Step[] }): string[] {
  const each = [c, ...(c.steps ?? [])], all = each.map((x) => `${x.subject}\n${x.body}`).join("\n"), out: string[] = [], k = campaignKind(c.kind)!;
  if (each.some((x) => x.subject.trim().length < 4 || x.body.trim().length < 20)) out.push("عنوان و متن را کامل بنویسید.");
  if (c.kind === "friend" && TELLS_OF_FRIEND.test(all.replace(/\u200c/g, " "))) out.push("نگویید دوستشان آمده است. آمدن هر کس به مطب، حرف خودش است.");
  const t = k.fromRecord && TREATMENT.exec(all.replace(/\u200c/g, " "));
  if (t) out.push(`«${t[0]}» را بردارید. این ایمیل از روی پرونده فرستاده می‌شود و نباید معلوم کند کسی چه درمانی گرفته است.`);
  const b = BOAST.exec(all.replace(/\u200c/g, " "));
  if (b) out.push(`«${b[0]}» تبلیغ اغراق‌آمیز است و برای مطب پزشک مناسب نیست.`);
  else if (!mayTellPatient(all)) out.push("جمله‌ای در متن شبیه وعده یا توصیه‌ی دارویی است.");
  if (/https?:|www\.|\.com|\.ir/i.test(all)) out.push("لینک ننویسید؛ دکمه‌ی نوبت خودش اضافه می‌شود.");
  return out;
}
export const goTo: Record<CampaignKind, string> = { due: "گرفتن نوبت", second: "گرفتن نوبت", lapsed: "گرفتن نوبت", quiet: "گرفتن نوبت", season: "گرفتن نوبت", read: "خواندن در سایت", friends: "لینک دعوت شما", group: "گرفتن نوبت", late: "گرفتن نوبت", welcome: "صفحه‌ی شما", birthday: "صفحه‌ی شما", friend: "صفحه‌ی شما" };
/** The whole letter, as one person gets it. */
export function letterOf(c: Pick<Campaign, "kind" | "body" | "gift" | "gift_days">, p: { name: string; link: string; stop: string; /** Free times that suit them, each with its own link. */ times?: readonly { name: string; link: string }[] }, day = today()) {
  const gift = c.gift ? `\n\n${c.gift.toLocaleString("fa-IR")} تومان اعتبار تا ${longDay(addDays(day, c.gift_days ?? 30))} برای شما گذاشته‌ایم. در مطب از مبلغی که می‌پردازید کم می‌شود.` : "";
  const times = p.times?.length ? `\n\nاین وقت‌ها الان خالی است:\n${p.times.map((t) => `${t.name}: ${t.link}`).join("\n")}` : "";
  return `سلام ${p.name}،\n\n${c.body.trim()}${gift}${times}\n\n${p.times?.length ? "وقت‌های دیگر" : goTo[c.kind]}: ${p.link}\n\nمطب ${doctor.name}\nکرج: ${offices.karaj.phone}\nتهران: ${offices.tehran.phone}\n\nدیگر از این ایمیل‌ها نفرستید: ${p.stop}`;
}
export const stopLink = (key: string) => `${ORIGIN}/n/${key}`;

/* sending */
export async function startCampaign(db: Db, s: Staff, id: string, now = new Date()) {
  doctorOnly(s);
  if (!mailOn() && !demo()) throw new Refused("فرستادن ایمیل هنوز روشن نیست.");
  const c = await campaignOf(db, id);
  if (!c || !(c.state === "draft" || (c.standing && c.state === "stopped"))) throw new Refused("این کمپین دیگر پیش‌نویس نیست.");
  if ((await practiceOf(db)).news.off) throw new Refused("همه‌ی ایمیل‌های خبر و پیشنهاد متوقف است. اول در «کنترل» دوباره راهشان بیندازید.");
  const wrong = troubles(c);
  if (wrong.length) throw new Refused(wrong[0]!);
  if (c.kind === "quiet" && c.about.day! <= today(now)) throw new Refused("آن روز گذشته است.");
  if (!c.standing && !(await reach(db, c, today(now))).fit) throw new Refused("هنوز کسی نیست که این ایمیل به او برسد.");
  await db.query("update clinic.campaigns set state = 'on', signed_by = $2, signed_at = $3, ended_at = null, updated_at = now() where id = $1 and state = $4", [id, s.id, now, c.state])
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
  await db.query("select clinic.settle('letter:' || key, null, 'stopped') from clinic.campaign_people where campaign_id = $1 and arm = 'sent' and coalesce(last_at, at) > now() - interval '60 days'", [id]);
  await db.query("update clinic.campaign_people set next_at = null, over_at = coalesce(over_at, now()), over_why = coalesce(over_why, 'stopped') where campaign_id = $1 and next_at is not null", [id]);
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
/** Up to three free times that suit one person: at their office, on their usual day and part of the day first, on more than one day where that can be. */
export function timesFor(free: Offers, x: Pick<Sense, "usual" | "office" | "expected">, day: string, most = 3): { office: OfficeId; day: string; clock: string }[] {
  const office = x.usual?.office ?? x.office, list: { office: OfficeId; day: string; clock: string; far: number }[] = [];
  for (const o of free[office]) for (const clock of o.times ?? []) if (o.day > day) list.push({ office, day: o.day, clock, far: (x.usual?.weekday && weekdayOf(o.day) !== x.usual.weekday ? 2 : 0) + (x.usual?.part && partOf(clock) !== x.usual.part ? 3 : 0) + Math.abs(mins(clock) - mins(x.usual?.clock ?? "16:00")) / 600 + Math.abs(daysBetween(x.expected && x.expected > day ? x.expected : addDays(day, 3), o.day)) / 30 });
  list.sort((a, b) => a.far - b.far);
  const out: typeof list = [], twice = list.length && new Set(list.map((t) => t.day)).size > 1 ? most - 1 : most;
  for (const t of list) { if (out.length >= most) break; if (out.filter((y) => y.day === t.day).length < twice && !out.some((y) => y.day === t.day && Math.abs(mins(y.clock) - mins(t.clock)) < 60)) out.push(t); }
  return out.sort((a, b) => (a.day + a.clock < b.day + b.clock ? -1 : 1)).map(({ far: _, ...t }) => t);
}
const freeFor = async (q: Q, c: Pick<Campaign, "kind">, now: Date) => (campaignKind(c.kind)!.times && (await onlineOn(q)) ? offers(q, now) : null);
/** One letter of a campaign to one person, in the one engine that tells anyone anything. */
async function write(q: Q, c: Campaign, p: Person, k: string, n: number, free: Offers | null, at: Date, now: Date) {
  const day = today(now), said = n > 1 ? c.steps[n - 2]! : c, link = c.kind === "friends" && p.invite ? `${ORIGIN}/f/${p.invite}` : `${ORIGIN}/g/${k}`;
  const times = free ? timesFor(free, p, day).map((t) => ({ name: `${longDay(t.day)}، ساعت ${faDigits(t.clock)}`, link: `${link}?t=${t.day}.${t.clock.replace(":", "")}.${t.office}` })) : [];
  // A gift comes with the first letter and is said once.
  const letter = { subject: said.subject, body: letterOf({ kind: c.kind, body: said.body, gift: n > 1 ? null : c.gift, gift_days: c.gift_days }, { name: p.name, link, stop: stopLink(p.news_key), times }, day) };
  return notify(q, "news.letter", { to: { patient: p.id }, about: `letter:${k}`, key: `${c.id} ${k}${n > 1 ? ` ${n}` : ""}`, at, campaign: c.id, href: new URL(link).pathname, words: { title: said.subject, letter } }, now);
}
/** Brings in everyone who fits now. Safe to run every morning: nobody is written to twice. */
async function enroll(db: Db, c: Campaign, now = new Date(), all?: readonly Sense[]) {
  const day = today(now), list = (await people(db, c, day, all)).filter((p) => fits(c, p)), at = polite(now), rules = c.gift ? await clubRules(db) : null, free = list.length ? await freeFor(db, c, now) : null, again = campaignKind(c.kind)!.again ?? 36500;
  let sent = 0;
  for (const p of list) sent += await transaction(db, async (q) => {
    // Whoever else is bringing in the same person at this moment waits here, and then finds them inside.
    if (!(await one(q, "select 1 from clinic.patients where id = $1 and news and not exists (select 1 from clinic.outbox where campaign_id = $2 and email = $3 and status <> 'dropped' and created_at > now() - interval '21 days') for update", [p.id, c.id, p.email]))) return 0;
    // They may have booked in the moment since the list was drawn. The line above made this wait for that booking, so it can be seen now.
    if ((c.standing || c.kind === "quiet" || c.kind === "group") && (await one(q, "select 1 from clinic.visits where patient_id = $1 and status in ('new', 'confirmed', 'arrived') and day >= $2 limit 1", [p.id, day]))) return 0;
    // At the ceiling for news in all media together, they are neither written to nor counted among those held back.
    if (!(await newsLeft(q, p.id))) return 0;
    const pass = (await one<{ n: number }>(q, "select coalesce(max(pass), 0)::int + 1 as n from clinic.campaign_people where campaign_id = $1 and patient_id = $2", [c.id, p.id]))!.n, k = key(), off = held(c, p.id, pass);
    if (!(await one(q, "insert into clinic.campaign_people (campaign_id, patient_id, pass, arm, key, at, last_at, next_at) select $1, $2, $3, $4, $5, $6::timestamptz, $6::timestamptz, $7 where not exists (select 1 from clinic.campaign_people where campaign_id = $1 and patient_id = $2 and at > $8::date - $9::int) on conflict do nothing returning 1", [c.id, p.id, pass, off ? "held" : "sent", k, now, off || !c.steps[0] ? null : addDays(day, c.steps[0].after), day, again]))) return 0;
    if (off) return 0;
    if (c.gift && rules?.on) await giveFor(q, rules, { patient: p.id, toman: c.gift, tag: `campaign:${c.id}:${day}`, why: c.name, ends: addDays(day, c.gift_days ?? 30) }, day);
    // The gift and their place among the counted belong to the letter. Without it, nothing of this happened.
    if (!(await write(q, c, p, k, 1, free, at, now)).went) throw new Unreached();
    return 1;
  }).catch((e) => { if (!(e instanceof Unreached)) throw e; return 0; });
  return sent;
}
class Unreached extends Error {}
/** A letter that cannot go now is tried again each morning for a week, and then left out for good. */
const PATIENCE = 7;
/** The second and the third letter of a journey, for whoever is still in it. What ends it is looked at again before each one. */
async function follow(db: Db, c: Campaign, now: Date, all: readonly Sense[]) {
  const day = today(now), at = polite(now), rows = await many<{ patient_id: string; pass: number; step: number; key: string; next_at: string; since: string }>(db, "select patient_id, pass, step, key, next_at, (at at time zone 'Asia/Tehran')::date as since from clinic.campaign_people where campaign_id = $1 and next_at <= $2 and over_at is null and arm = 'sent' order by next_at limit 500", [c.id, day]);
  if (!rows.length) return 0;
  const free = await freeFor(db, c, now), more = new Map((await many<Extra>(db, "select p.id, p.email, p.news_key, null as invite, false as recent, true as inside from clinic.patients p where p.id = any($1)", [rows.map((r) => r.patient_id)])).map((x) => [x.id, x]));
  let sent = 0;
  for (const r of rows) sent += await transaction(db, async (q) => {
    const x = all.find((y) => y.id === r.patient_id), e = more.get(r.patient_id), mine = [c.id, r.patient_id, r.pass];
    if (!(await one(q, "select 1 from clinic.campaign_people where campaign_id = $1 and patient_id = $2 and pass = $3 and step = $4 and next_at is not null and over_at is null for update", [...mine, r.step]))) return 0;
    const over = async (why: string) => { await q.query("update clinic.campaign_people set over_at = $4, over_why = $5, next_at = null where campaign_id = $1 and patient_id = $2 and pass = $3", [...mine, now, why]); return 0; };
    if (!x || !e) return over("over");
    if (!x.news || x.way !== "email") return over(x.news ? "no-address" : "no-consent");
    if (x.next || (x.last && x.last > r.since)) return over("booked");
    if (x.matter) return over("matter");
    // She made the journey shorter while they were in it.
    if (!c.steps[r.step - 1]) return over("over");
    const went = (await newsLeft(q, x.id)) && (await write(q, c, { ...x, ...e }, r.key, r.step + 1, free, at, now)).went;
    if (!went) return daysBetween(r.next_at, day) >= PATIENCE ? over("ceiling") : 0;
    const later = c.steps[r.step];
    await q.query("update clinic.campaign_people set step = step + 1, last_at = $4, next_at = $5 where campaign_id = $1 and patient_id = $2 and pass = $3", [...mine, now, later ? addDays(day, later.after) : null]);
    return 1;
  });
  return sent;
}
export async function campaignsMorning(db: Db, now = new Date()) {
  if ((await practiceOf(db)).news.off) return 0;
  const on = await many<Campaign>(db, `select ${cols} from clinic.campaigns c left join clinic.staff s on s.id = c.signed_by where c.state = 'on' and c.standing order by array_position(array['welcome', 'due', 'late', 'second', 'lapsed', 'friend', 'birthday'], c.kind)`);
  if (!on.length) return 0;
  const all = await senses(db, today(now));
  let n = 0;
  // Whoever is in one already comes before whoever is new to one, so the ceiling is spent on finishing what was begun.
  for (const c of on) n += await follow(db, c, now, all);
  for (const c of on) n += await enroll(db, c, now, all);
  return n;
}
/** Where a letter's link leads. Remembers that it was used, and nothing else about whoever used it. */
export async function opened(db: Db, k: string, t = ""): Promise<string> {
  const row = /^[a-z0-9]{10}$/.test(k) ? await one<{ kind: CampaignKind; about: About }>(db, "update clinic.campaign_people x set opened_at = coalesce(opened_at, now()) from clinic.campaigns c where c.id = x.campaign_id and x.key = $1 returning c.kind, c.about", [k]) : undefined;
  if (row?.kind === "read" && row.about.slug) return `/read/${row.about.slug}`;
  if (row && ["welcome", "birthday", "friend"].includes(row.kind)) return "/me";
  // One of the times that stood in the letter. If someone else has it by now, the page offers what is left.
  const at = row && /^(20\d\d-\d\d-\d\d)\.([01]\d|2[0-3])([0-5]\d)\.(karaj|tehran)$/.exec(t);
  if (at) return `/book?office=${at[4]}&day=${at[1]}&clock=${at[2]}:${at[3]}`;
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

/** Several rows as one: a journey that was switched off and on again keeps all it has done. */
export const together = (id: string, list: readonly Result[]): Result => list.reduce((a, r) => ({ id, sent: a.sent + r.sent, held: a.held + r.held, opened: a.opened + r.opened, booked: a.booked + r.booked, came: a.came + r.came, heldCame: a.heldCame + r.heldCame, left: a.left + r.left, income: a.income + r.income, gifts: a.gifts + r.gifts }), { id, sent: 0, held: 0, opened: 0, booked: 0, came: 0, heldCame: 0, left: 0, income: 0, gifts: 0 });

/* journeys */
export type Journey = { kind: JourneyId; /** The row that holds its words. None until someone opens it for the first time. */ row: Campaign | null; result: Result; /** People who are in it now. */ inside: number };
/** Each journey once, with everything it ever did, also as the campaign it was before. */
export async function journeys(q: Q, given?: readonly Result[]): Promise<Journey[]> {
  const [rows, done, now] = await Promise.all([many<Campaign>(q, `select ${cols} from clinic.campaigns c left join clinic.staff s on s.id = c.signed_by where c.standing order by array_position(array['on', 'draft', 'stopped', 'done'], c.state), c.updated_at desc`), given ?? results(q), many<{ id: string; n: number }>(q, "select campaign_id as id, count(*)::int as n from clinic.campaign_people where next_at is not null and over_at is null group by 1")]);
  return journeyIds.map((kind) => { const own = rows.filter((r) => r.kind === kind), ids = new Set(own.map((r) => r.id)); return { kind, row: own.find((r) => r.state !== "done") ?? null, result: together(kind, done.filter((r) => ids.has(r.id))), inside: now.filter((x) => ids.has(x.id)).reduce((a, x) => a + x.n, 0) }; });
}
/** Its words, made ready the first time anyone looks. Nothing goes out until the doctor switches it on. */
export async function openJourney(db: Db, s: Staff, kind: string): Promise<string> {
  canWrite(s);
  if (!isJourney(kind)) throw new Refused("پیدا نشد.");
  return transaction(db, async (q) => {
    await q.query("select pg_advisory_xact_lock(hashtext($1))", [`journey ${kind}`]);
    const has = (await journeys(q, [])).find((j) => j.kind === kind)!.row;
    return has?.id ?? newCampaign(q, s, kind, {});
  });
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
  const all = await senses(q, day), has = (k: CampaignKind, same: (a: About) => boolean = () => true) => mine.some((m) => m.kind === k && (campaignKind(k)!.standing ? m.state !== "done" && m.state !== "stopped" : true) && same(m.about));
  const out: Idea[] = [], add = async (kind: CampaignKind, about: About, title: (r: Reach) => string, detail: string) => { const r = await reach(q, { id: "00000000-0000-0000-0000-000000000000", kind, about, gift: null, hold: 0 }, day, all); if (r.all) out.push({ key: `${kind}${about.day ?? about.slug ?? about.season ?? ""}`, kind, about, title: title(r), detail: detail || (r.fit < r.all ? `به ${faDigits(r.fit)} نفرشان می‌شود ایمیل فرستاد` : ""), fit: r.fit }); };
  if (!has("due")) await add("due", {}, (r) => `${faDigits(r.all)} نفر وقت مراجعه‌ی بعدی‌شان رسیده و نوبت ندارند`, "");
  if (quiet && !has("quiet", (a) => a.day === quiet.day && a.office === quiet.office)) await add("quiet", { office: quiet.office, day: quiet.day }, () => `${longDay(quiet.day)} در ${offices[quiet.office].name} ${quiet.full ? `فقط ${faDigits(quiet.full)}٪ پر است` : "هنوز خالی است"}`, near(quiet.day, day));
  if (!has("second")) await add("second", {}, (r) => `${faDigits(r.all)} نفر بعد از اولین ویزیت برنگشته‌اند`, "");
  if (!has("lapsed")) await add("lapsed", {}, (r) => `${faDigits(r.all)} نفر مدتی است نیامده‌اند`, "");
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
