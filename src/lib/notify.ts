/**
 * The one way to tell anyone anything. Say WHAT happened; who hears it, by which medium, when, and in which words follow
 * from content/notices.ts, from lib/notice-rules.ts, and from what the practice and the person chose.
 *
 *   await notify(c, "visit.asked", { office: "karaj", about: `visit:${id}`, facts: { day: "دوشنبه ۷ دی", office: "کرج" } });
 *   await notify(c, "plan.ready",  { to: { patient }, about: `plan:${id}`, facts: { link: `${ORIGIN}/me#plan` } });
 *   await notify(c, "work.ready",  { staff: s.id, key: jobId, facts: { what: "گزارش ماه" }, href: "/clinic/money?view=month" });
 *   await notify(c, "news.letter", { to: { patient }, key: `journey:${j}`, words: { title, letter: { subject, body } } });
 *
 * Call it inside the transaction that made the change, with the same connection: both happen or neither. Then, after the
 * answer, `deliver(pool())`. It never breaks the work it reports on, it may be called again (the same `about` or `key` is
 * told once), and when the matter ends, settle() takes back what still waits. Every decision, also a no, is kept with its
 * reason. Codes for signing in and invitations do not come through here: they are secrets, so they are never written down.
 */
import { randomUUID } from "node:crypto";
import { asksFor, events, fill, isEvent, reasons, START, STAFF_QUIET, stopWords, wordsOf, type Audience, type Edited, type Event, type EventId, type Events, type Facts, type Letter, type MediumId, type Token, type Why } from "@/content/notices";
import type { Lang } from "@/content/lang";
import { offices, type OfficeId } from "@/content/practice";
import { addDays, faDigits, today, weekdayOf } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { flush, moment } from "./mail";
import { media, type Parcel, type Person, type Prefs } from "./media";
import { decide, nextTry, type Span, type Verdict } from "./notice-rules";
import { note } from "./note";
import { ORIGIN } from "./origin";
import { alive, theirs } from "./push";
import { closedOn, closuresFrom, hoursOf } from "./schedule";
import { sha, type Alert, type Role } from "./staff";

/* what a caller says */
type To = { patient?: string | null; visit?: string | null; /** Where the record has no address, or another one. */ email?: string | null; name?: string; lang?: Lang | null; /** Someone who left an address to hear about one subject. Their own yes, confirmed from that address, stands for the yes to news. */ follow?: string };
type Words = { title?: string; line?: string; letter?: Letter };
type Common = {
  /** What it is about, such as `visit:<id>`. When that matter ends the notice goes. */
  about?: `${string}:${string}`;
  /** Tells one thing from the next where `about` is not enough. The same key is told once. */
  key?: string;
  at?: Date; until?: Date | null;
  /** Where a touch leads, if not where the catalogue says. */
  href?: string;
  /** Whoever did it need not be told: a member of staff, or the patient themself ("self"). */
  not?: string;
  /** Only these media, such as a test of one of them. */
  only?: readonly MediumId[];
  campaign?: string;
};
export type Telling<E extends EventId> = Common
  & (Events[E]["to"] extends "patient" ? { to: To } : Events[E]["to"] extends "one" ? { staff: string } : { office?: OfficeId | null })
  & (Events[E] extends { given: true } ? { words: Words; facts?: Facts } : { facts?: Facts });
type Loose = Common & { to?: To; staff?: string; office?: OfficeId | null; words?: Words; facts?: Facts };
/** How many people it goes to, how many had been told already, and whether it broke. */
/** The call itself was wrong. Its words are ours, about an event and never about a person, so the log may carry them. */
class Misuse extends TypeError { constructor(readonly what: string) { super(what); } }
export type Told = { went: number; again: number; people: number; failed?: true; /** Which ways were not taken, and why. For whoever told one person. */ not?: Partial<Record<MediumId, Why>> };

export async function notify<E extends EventId>(q: Q, event: E, x: Telling<E>, now = new Date()): Promise<Told> {
  const work = (c: Q) => tell(c, event, x as Loose, now);
  const broke = (e: unknown): Told => { note(`Nobody was told: ${e instanceof Misuse ? e.what : event}`, e); return { went: 0, again: 0, people: 0, failed: true }; };
  // What it is told about must stand, whatever happens here. One line of a pool can be given back; the pool itself cannot.
  if (!("release" in q)) return transaction(q as Db, work).catch(broke);
  await q.query("savepoint told");
  try { const out = await work(q); await q.query("release savepoint told"); return out; } catch (e) {
    // Two that waited for each other: the whole piece of work is done once more, and with it the telling.
    if (["40001", "40P01"].includes((e as { code?: string }).code ?? "")) throw e;
    await q.query("rollback to savepoint told");
    return broke(e);
  }
}
/** The matter is over: what waits does not go, and what was shown leaves every list. */
export const settle = (q: Q, about: string, why: Why, only: readonly EventId[] | null = null) => q.query("select clinic.settle($1, $2, $3)", [about, only, why]);

/* how the practice wants it */
export type Practice = { media: Partial<Record<EventId, MediumId[]>>; words: Edited; quiet: Span; news: Span & { max: number; days: number; /** Someone here stopped every letter with news or an offer. */ off?: boolean }; climb: number };
export async function practiceOf(q: Q): Promise<Practice> {
  const v = (await one<{ value: Partial<Practice> }>(q, "select value from clinic.settings where key = 'notices'"))?.value ?? {};
  return { media: v.media ?? {}, words: v.words ?? {}, quiet: v.quiet ?? START.quiet, news: { ...START.news, ...v.news }, climb: v.climb ?? START.climb };
}
export const viaOf = (p: Pick<Practice, "media">, id: EventId): readonly MediumId[] => p.media[id] ?? events[id].via;
/** When someone is at work next. Now, if an office is open. */
export async function nextOpening(q: Q, only: OfficeId | null, now: Date): Promise<Date | null> {
  const [hours, shut] = await Promise.all([hoursOf(q), closuresFrom(q, today(now))]);
  let best: Date | null = null;
  for (let i = 0; i < 10 && !best; i++) for (const o of only ? [only] : (["karaj", "tehran"] as const)) {
    const day = addDays(today(now), i), h = hours[o][weekdayOf(day)] ?? { opens: "13:00", closes: "20:00" };
    if (!offices[o].days.includes(weekdayOf(day)) || closedOn(shut, o, day)) continue;
    const from = moment(day, h.opens), to = moment(day, h.closes);
    if (now < to) { const at = now > from ? now : from; if (!best || at < best) best = at; }
  }
  return best;
}

/* who */
const HERE = "interval '70 seconds'";
const bad = (email: string) => `exists (select 1 from clinic.outbox o join clinic.notice_sends b on b.id = o.id where o.email = ${email} and b.why in ('bounced', 'spam') and b.at > now() - interval '120 days')`;
type StaffRow = { id: string; name: string; role: Role; mobile: string; offices: OfficeId[]; alerts: Alert[]; email: string | null; bounced: boolean; prefs: Prefs | null; here: boolean; devices: number };
async function staffWho(q: Q, where: string, values: unknown[]): Promise<Person[]> {
  const rows = await many<StaffRow>(q, `select s.id, s.name, s.role, s.mobile, s.offices, s.alerts, case when s.email_ok is not null then s.email end as email, ${bad("s.email")} as bounced, f.value as prefs, coalesce(f.here_at > now() - ${HERE}, false) as here,
      (select count(*)::int from clinic.pushes u where u.staff_id = s.id and ${alive()}) as devices
    from clinic.staff s left join clinic.notice_prefs f on f.person = 'staff:' || s.id where s.active and s.password is not null and (${where}) order by s.created_at`, values);
  return rows.map((r) => ({ ref: `staff:${r.id}`, staff: { id: r.id, role: r.role, offices: r.offices, alerts: r.alerts }, patient: null, visit: null, name: r.name, lang: "fa", email: r.email, bounced: r.bounced, mobile: r.mobile, devices: r.devices, page: true, news: false, newsKey: null, told: 0, prefs: r.prefs ?? {}, here: r.here }));
}
const hears = (to: Audience, ticked: boolean) => to === "office" ? `(s.role = 'assistant' and ($1::text is null or $1 = any(s.offices)))${ticked ? " or $1 = any(s.alerts)" : ""}` : to === "doctor" ? `s.role = 'doctor'${ticked ? " or 'doctor' = any(s.alerts)" : ""}` : "s.role = 'admin'";
const staffFor = (q: Q, e: Pick<Event, "to" | "ticked" | "also">, x: Pick<Loose, "office" | "staff">) => e.to === "one"
  ? staffWho(q, "s.id = $1", [x.staff])
  : staffWho(q, `($1::text is null or true) and (${[e.to, ...(e.also ?? [])].map((a) => hears(a, Boolean(e.ticked))).join(" or ")})`, [x.office ?? null]);
/** Whoever follows a subject, as long as they still do. What they were told as a patient at the same address counts too. */
async function followerFor(q: Q, to: To, days: number): Promise<Person | null> {
  const f = isId(to.follow) ? await one<{ id: string; email: string }>(q, "select id, email from clinic.followers where id = $1 and confirmed_at is not null and left_at is null", [to.follow]) : undefined;
  if (!f) return null;
  const ref = `mail:${sha(f.email).slice(0, 24)}`, r = (await one<{ told: number; bounced: boolean }>(q, `select (select count(*)::int from clinic.notices n where n.kind = 'news' and (n.person = $1 or n.patient_id in (select id from clinic.patients where email = $2)) and n.made_at > now() - make_interval(days => $3) and exists (select 1 from clinic.notice_sends s where s.notice_id = n.id and s.state in ('waiting', 'sending', 'sent', 'reached', 'opened'))) as told, ${bad("$2::text")} as bounced`, [ref, f.email, days]))!;
  return { ref, staff: null, patient: null, visit: null, name: "", lang: "fa", email: f.email, mobile: null, news: true, newsKey: f.id, told: r.told, page: false, bounced: r.bounced, devices: 0, prefs: {}, here: false, stop: `/follow/${f.id}` };
}
async function patientFor(q: Q, to: To, days: number): Promise<Person | null> {
  if (to.follow) return followerFor(q, to, days);
  const p = to.patient ? await one<{ id: string; name: string; email: string | null; mobile: string; news: boolean; news_key: string; lang: Lang | null; told: number; page: boolean }>(q, `select p.id, p.name, p.email, p.mobile, p.news, p.news_key, (select v.lang from clinic.visits v where v.patient_id = p.id order by v.created_at desc limit 1) as lang,
      (select count(*)::int from clinic.notices n where n.patient_id = p.id and n.kind = 'news' and n.made_at > now() - make_interval(days => $2) and exists (select 1 from clinic.notice_sends s where s.notice_id = n.id and s.state in ('waiting', 'sending', 'sent', 'reached', 'opened'))) as told,
      p.email is not null or exists (select 1 from clinic.passes x where x.patient_id = p.id and x.revoked_at is null and x.until > now()) or exists (select 1 from clinic.patient_sessions x where x.patient_id = p.id and x.until > now()) as page
    from clinic.patients p where p.id = $1`, [to.patient, days]) : undefined;
  const v = to.visit ? await one<{ name: string; email: string | null; mobile: string; lang: Lang }>(q, "select name, email, mobile, lang from clinic.visits where id = $1", [to.visit]) : undefined;
  // Erased, or never there.
  if (to.patient && !p) return null;
  if (!p && !v && !to.email) return null;
  const email = to.email ?? v?.email ?? p?.email ?? null, ref = p ? `patient:${p.id}` : to.visit ? `visit:${to.visit}` : `mail:${sha(email!).slice(0, 24)}`;
  const more = (await one<{ prefs: Prefs | null; here: boolean; devices: number; bounced: boolean }>(q, `select (select value from clinic.notice_prefs where person = $4) as prefs, coalesce((select here_at > now() - ${HERE} from clinic.notice_prefs where person = $4), false) as here,
    (select count(*)::int from clinic.pushes u where ${theirs(1)} and ${alive()}) as devices, ${bad("$5::text")} as bounced`, [null, p?.id ?? null, to.visit ?? null, ref, email]))!;
  return { ref, staff: null, patient: p?.id ?? null, visit: to.visit ?? null, name: to.name ?? v?.name ?? p?.name ?? "", lang: to.lang ?? v?.lang ?? p?.lang ?? "fa", email, mobile: v?.mobile ?? p?.mobile ?? null, news: p?.news ?? false, newsKey: p?.news_key ?? null, told: p?.told ?? 0, page: p?.page ?? false, bounced: more.bounced, devices: more.devices, prefs: more.prefs ?? {}, here: more.here };
}

/** Whether one more piece of news may reach this person now, in whatever medium. For whoever counts people before writing to them. */
export async function newsLeft(q: Q, patient: string): Promise<boolean> {
  const r = await practiceOf(q), p = await patientFor(q, { patient }, r.news.days);
  return Boolean(!r.news.off && p?.news && p.told < r.news.max);
}

/**
 * Stops every letter with news or an offer at once, or lets them go again. What has not left yet is taken back, wherever it
 * waits, and whoever it was meant for is as if they had never been chosen: when it goes on, they are found again.
 */
export async function pauseNews(q: Q, off: boolean) {
  await q.query("select pg_advisory_xact_lock(hashtext('news'))");
  const r = await practiceOf(q);
  await q.query("insert into clinic.settings (key, value) values ('notices', $1) on conflict (key) do update set value = excluded.value, at = now()", [JSON.stringify({ ...r, news: { ...r.news, off } })]);
  if (!off) return 0;
  const back = await many<{ about: string | null; event: string; person: string }>(q, `with gone as (update clinic.notice_sends s set state = 'dropped', why = 'paused', words = null, at = now() from clinic.notices n
        where n.id = s.notice_id and n.kind = 'news' and s.state in ('waiting', 'held') and not exists (select 1 from clinic.outbox o where o.id = s.id and o.status = 'handed' and o.send_at <= now()) returning s.id, n.id as notice, n.about, n.event, n.person),
      out as (update clinic.outbox o set status = 'dropped' from gone where o.id = gone.id and (o.status = 'waiting' or (o.status = 'handed' and o.send_at > now())))
    select distinct g.about, g.event, g.person from gone g where not exists (select 1 from clinic.notice_sends x where x.notice_id = g.notice and x.medium <> 'app' and x.state in ('sending', 'sent', 'reached', 'opened'))`);
  const keys = back.flatMap((x) => (x.about?.startsWith("letter:") ? [x.about.slice(7)] : []));
  if (keys.length) {
    await q.query("update clinic.campaign_people set step = step - 1, next_at = (now() at time zone 'Asia/Tehran')::date where key = any($1) and step > 1 and over_at is null", [keys]);
    // A gift that was given stays given, and its letter stays counted, so that nobody gets two.
    await q.query("delete from clinic.campaign_people x using clinic.campaigns c where c.id = x.campaign_id and x.key = any($1) and x.step = 1 and c.gift is null", [keys]);
  }
  // Whoever follows a subject is written down with each letter, so that nobody gets it twice. This one never came.
  const topics = back.filter((x) => x.event === "topic.letter" && x.about);
  if (topics.length) await q.query("delete from clinic.topic_letters l using clinic.followers f, jsonb_to_recordset($1::jsonb) as g(about text, person text) where f.id = l.follower_id and l.item = g.about and g.person = 'mail:' || left(encode(sha256(convert_to(f.email, 'UTF8')), 'hex'), 24)", [JSON.stringify(topics)]);
  return back.length;
}

/* what they chose */
/** For a patient three groups are enough. For staff each event is one choice. */
export const groupOf = (id: EventId) => (events[id].kind === "news" ? "news" : events[id].kind === "care" ? "care" : "visit");
export const choiceKey = (staff: boolean, medium: MediumId, id: EventId) => `${medium}.${staff ? id : groupOf(id)}`;
/** What holds while someone has not chosen. News rings a phone only for whoever asked for that as well. */
export function usual(p: Pick<Person, "staff">, medium: MediumId, id: EventId, office: OfficeId | null) {
  const e = events[id];
  if (!p.staff) return !(e.kind === "news" && media.get(medium)?.loud);
  return medium === "email" && e.ticked ? p.staff.alerts.includes(e.to === "doctor" ? "doctor" : office ?? "karaj") : true;
}
const verdictFor = (r: Practice, opens: Date | null, id: EventId, medium: MediumId, p: Person, t: { office: OfficeId | null; at: Date; until: Date | null; self: boolean }, now: Date): Verdict => {
  const e = events[id], m = media.get(medium);
  // They have just done it themselves, on this very screen.
  if (t.self && m?.loud) return { go: false, why: "own" };
  return decide({
    event: e, loud: m?.loud ?? false, connected: Boolean(m?.works()), on: viaOf(r, id).includes(medium), practice: { quiet: r.quiet, news: r.news, opens },
    person: { reach: m?.reach(p) ?? null, choice: medium === "app" ? undefined : p.prefs.set?.[choiceKey(Boolean(p.staff), medium, id)], usual: usual(p, medium, id, t.office), news: p.news, told: p.told, quiet: p.staff ? (p.prefs.quiet === undefined ? STAFF_QUIET : p.prefs.quiet) : r.quiet, wakes: p.prefs.wakes !== false, here: p.here },
    now, at: t.at, until: t.until,
  });
};

/* telling */
/** Parts that may be empty. */
const LOOSE: readonly Token[] = ["page", "note", "name", "office"];
/** The whole letter: the words, then the way out that belongs to this kind of letter. */
function letterFor(id: EventId, l: Letter, f: Facts, p: Person): Letter {
  const subject = fill(l.subject, f), body = fill(l.body, f), stop = p.newsKey ?? p.visit;
  if (p.staff) return { subject, body: `${body}\n\n${ORIGIN}/clinic` };
  if (!stop || body.includes(`/n/${stop}`)) return { subject, body };
  const link = `${ORIGIN}${p.stop ?? `/n/${stop}`}`;
  return events[id].kind === "news" ? { subject, body: `${body}\n\n${stopWords}: ${link}` } : { subject, body, choices: link };
}

async function tell(q: Q, id: EventId, x: Loose, now: Date): Promise<Told> {
  const e = events[id] as Event | undefined;
  if (!e || !isEvent(id)) throw new Misuse(`no such event: ${id}`);
  if (e.to === "patient" ? !x.to : e.to === "one" ? !isId(x.staff) : false) throw new Misuse(`${id}: nobody named`);
  if (Boolean(e.given) !== Boolean(x.words)) throw new Misuse(e.given ? `${id}: words are missing` : `${id}: its words are in the catalogue`);
  const base = wordsOf(id, x.to?.lang ?? "fa"), missing = e.given ? [] : [...new Set(asksFor([base.title, base.line, base.letter?.subject, base.letter?.body].join(" ")))].filter((t) => !LOOSE.includes(t as Token) && x.facts?.[t as Token] === undefined);
  if (x.about && !/^[a-z]{2,12}:[\w:-]{1,80}$/.test(x.about)) throw new Misuse(`${id}: about is not like "visit:<id>"`);
  if (missing.length) throw new Misuse(`${id}: not told ${missing.join(", ")}`);
  if (x.href && !/^\/(?![/\\])/.test(x.href)) throw new Misuse(`${id}: a link leads out`);

  // Whoever stops all news waits for the letters being written at this moment, and the next ones wait for them.
  if (e.kind === "news") await q.query("select pg_advisory_xact_lock_shared(hashtext('news'))");
  const r = await practiceOf(q), office = x.office ?? null, at = x.at ?? now, until = x.until === undefined ? new Date(at.getTime() + e.hours * 36e5) : x.until;
  const people = (e.to === "patient" ? [await patientFor(q, x.to!, r.news.days)].filter((p) => p !== null) : await staffFor(q, e, x)).filter((p) => p.staff?.id !== x.not || !p.staff);
  const opens = e.to !== "patient" && e.kind === "know" && people.some((p) => p.devices) ? await nextOpening(q, office, now) : null, out: Told = { went: 0, again: 0, people: people.length };
  const same = x.key ?? x.about ?? randomUUID();
  for (const p of people) {
    const key = [id, same, ...(p.staff || !x.to?.visit ? [p.ref] : [])].join(" ");
    const was = await one<{ id: string; told: boolean }>(q, "select n.id, exists (select 1 from clinic.notice_sends s where s.notice_id = n.id and s.state not in ('skipped', 'dropped')) as told from clinic.notices n where n.key = $1 and n.settled_at is null for update", [key]);
    if (was?.told) { await q.query("update clinic.notices set again = again + 1 where id = $1", [was.id]); out.again++; continue; }
    // It was asked for before and could reach nobody. Things may have changed since.
    if (was) await q.query("delete from clinic.notices where id = $1", [was.id]);

    const w = x.words, said = wordsOf(id, p.lang, r.words), f: Facts = { ...x.facts, name: p.name }, title = (w?.title ?? fill(said.title, f)).slice(0, 160), line = (w?.line ?? fill(said.line, f)).slice(0, 400);
    const letter = w?.letter ?? said.letter, ready = letter ? letterFor(id, letter, f, p) : null;
    const row = await one<{ id: string }>(q, "insert into clinic.notices (event, kind, person, staff_id, patient_id, visit_id, office, about, key, title, line, href, at, until, made_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) on conflict (key) where settled_at is null do nothing returning id",
      [id, e.kind, p.ref, p.staff?.id ?? null, p.patient, p.visit, office, x.about ?? null, key, title || events[id].name, line, x.href ?? e.href, at, until, now]);
    // Two said it at the same moment.
    if (!row) { out.again++; continue; }
    let first = false, went = 0;
    const list = [...new Set([...e.via, ...(e.may ?? []), ...viaOf(r, id)])].filter((m) => media.has(m) && (!x.only || x.only.includes(m)));
    for (const [place, name] of list.entries()) {
      const m = media.get(name)!, lacks = name === "email" && !ready, v: Verdict = lacks ? { go: false, why: "event-off" } : verdictFor(r, opens, id, name, p, { office, at, until, self: x.not === "self" }, now);
      const held = v.go && first && name !== "app", send = randomUUID(), state = !v.go ? "skipped" : held ? "held" : !m.send && !m.queue && v.at <= now ? "sent" : "waiting";
      await q.query("insert into clinic.notice_sends (id, notice_id, medium, place, state, why, words, send_at, at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)", [send, row.id, name, place, state, held ? "first" : v.why, held && ready ? JSON.stringify(ready) : null, v.go ? v.at : at, now]);
      if (!v.go) (out.not ??= {})[name] = v.why;
      if (!v.go || held) continue;
      went++;
      if (e.first && name !== "app") first = true;
      if (m.queue) await m.queue(q, { id: send, notice: row.id, event: id, kind: e.kind, person: p, office, title, line, href: x.href ?? e.href, letter: ready, at: v.at, until, campaign: x.campaign ?? null });
    }
    if (went) out.went++;
  }
  // Nobody opened it: the next one hears, and then the next. All of it is written now and taken back when someone looks, so
  // it holds at night too, when nothing here is awake: a letter waits at the mail service and goes by itself.
  let wait = 0, someone = out.went + out.again > 0;
  if (!out.again) for (const step of e.climbs ?? []) {
    if (someone) wait += r.climb;
    const next = await tell(q, step.as, { ...x, key: x.key ?? x.about ?? same, facts: { ...x.facts, minutes: faDigits(Math.max(1, wait)) }, at: new Date(now.getTime() + wait * 60_000) }, now);
    someone ||= next.went > 0;
  }
  return out;
}

/* handing over */
/** What has come due since the last look. One small question, so it can be asked often. */
export const DUE = `(exists (select 1 from clinic.notice_sends s where s.state in ('waiting', 'sending') and s.send_at <= now() and (s.medium <> 'email' or s.why = 'handed')) or exists (select 1 from clinic.posts p where p.state = 'waiting' and p.at <= now()))`;
export const isDue = async (q: Q) => (await one<{ due: boolean }>(q, `select ${DUE} as due`))!.due;

/** Lines that stand still move on: letters whose hour has passed, notices whose hour has come, and what nobody needs any more. */
async function tidy(q: Q, now: Date) {
  await q.query("with old as (update clinic.notice_sends s set state = 'dropped', why = 'late', words = null, at = $1 from clinic.notices n where n.id = s.notice_id and n.until <= $1 and (s.state = 'held' or (s.state = 'waiting' and (s.medium <> 'email' or exists (select 1 from clinic.outbox o where o.id = s.id and o.status = 'waiting')))) returning s.id) update clinic.outbox o set status = 'dropped' from old where o.id = old.id and o.status = 'waiting'", [now]);
  await q.query("update clinic.notice_sends set state = 'sent', why = null, at = send_at where medium = 'email' and state = 'waiting' and why = 'handed' and send_at <= $1", [now]);
  const plain = [...media.values()].filter((m) => !m.send && !m.queue).map((m) => m.id);
  await q.query("with shown as (update clinic.notice_sends set state = 'sent', why = null, at = $1 where medium = any($2) and state = 'waiting' and send_at <= $1 returning notice_id) update clinic.notices n set at = $1 from shown where n.id = shown.notice_id", [now, plain]);
}
type Due = { id: string; notice_id: string; medium: MediumId; tries: number; event: EventId; staff_id: string | null; patient_id: string | null; visit_id: string | null; office: OfficeId | null; title: string; line: string; href: string; about: string | null; at: Date; until: Date | null; made_at: Date; seen: boolean; settled: boolean; words: Letter | null };
const GIVE_UP = 10;
/** Someone who asked a push service for hours without an answer hears another way. */
const SILENT = "interval '3 hours'";

/** Hands over everything that is due, by every medium. Safe to run at any time, by several at once. */
export async function deliver(db: Db, now = new Date()): Promise<{ sent: number; failed: number }> {
  await tidy(db, now);
  const out = await flush(db, now), ways = [...media.values()].filter((m) => m.send);
  let lost = 0;
  for (let round = 0; round < 40; round++) {
    // A row is claimed first and called afterwards, so nobody holds the database while a slow service thinks. One that was
    // claimed by a process that died is free again after two minutes.
    const rows = await many<Due>(db, `with mine as (update clinic.notice_sends set state = 'sending', claimed_at = now(), tries = tries + 1 where id in (select id from clinic.notice_sends where medium = any($1) and ((state = 'waiting' and send_at <= $2) or (state = 'sending' and claimed_at < now() - interval '2 minutes')) order by send_at limit 12 for update skip locked) returning id, notice_id, medium, tries, words)
      select mine.*, n.event, n.staff_id, n.patient_id, n.visit_id, n.office, n.title, n.line, n.href, n.about, n.at, n.until, n.made_at, n.seen_at is not null or n.opened_at is not null as seen, n.settled_at is not null as settled from mine join clinic.notices n on n.id = mine.notice_id order by n.at`, [ways.map((m) => m.id), now]);
    if (!rows.length) break;
    const r = await practiceOf(db);
    // Different people at once, one person's own things one after another, so that several of a kind can become one.
    const each = new Map<string, Due[]>();
    for (const s of rows) { const who = s.staff_id ?? s.patient_id ?? s.visit_id ?? s.id; each.set(who, [...(each.get(who) ?? []), s]); }
    await Promise.all([...each.values()].map(async (own) => { for (const s of own) {
      const end = (state: string, why: Why | null, more: { at?: Date; ref?: string; usd?: number } = {}) => db.query("update clinic.notice_sends set state = $2, why = $3, send_at = coalesce($4, send_at), ref = coalesce($5, ref), usd = usd + $6, words = case when $2 in ('waiting', 'held') then words end, at = $7 where id = $1 and state = 'sending'", [s.id, state, why, more.at ?? null, more.ref ?? null, more.usd ?? 0, now]);
      try {
        if (s.settled) { await end("dropped", "over"); continue; }
        if (s.seen) { await end("dropped", "seen"); continue; }
        const e = events[s.event] as Event | undefined, m = media.get(s.medium)!;
        const p = s.staff_id ? (await staffWho(db, "s.id = $1", [s.staff_id]))[0] : await patientFor(db, { patient: s.patient_id, visit: s.visit_id }, r.news.days);
        if (!e || !p) { await end("dropped", "over"); continue; }
        // The hour, their choices and their devices may have changed while it waited. This one is already among those counted.
        const opens = e.to !== "patient" && e.kind === "know" ? await nextOpening(db, s.office, now) : null;
        const v = verdictFor(r, opens, s.event, s.medium, { ...p, told: Math.max(0, p.told - 1), here: false }, { office: s.office, at: now, until: s.until, self: false }, now);
        if (!v.go) { await end(v.why === "late" ? "dropped" : v.why === "no-device" ? "failed" : "skipped", v.why); continue; }
        if (v.at > now) { await end("waiting", v.why, { at: v.at }); continue; }
        // Several of the same kind in a short time ring once. The rest are found inside, in one line.
        if (m.loud && e.join && (await one(db, "select 1 from clinic.notices n join clinic.notice_sends x on x.notice_id = n.id and x.medium = $1 and x.state in ('sent', 'reached') where n.event = $2 and n.staff_id is not distinct from $3 and n.patient_id is not distinct from $4 and n.office is not distinct from $5 and n.id <> $6 and n.seen_at is null and n.settled_at is null and x.at > $7::timestamptz - make_interval(mins => $8) limit 1", [s.medium, s.event, s.staff_id, s.patient_id, s.office, s.notice_id, now, e.join]))) { await end("skipped", "joined"); continue; }
        const parcel: Parcel = { id: s.id, notice: s.notice_id, event: s.event, kind: e.kind, person: p, office: s.office, title: s.title, line: s.line, href: s.href, letter: s.words, at: now, until: s.until, campaign: null };
        const got = await m.send!(db, parcel, now);
        if (got.state === "sent") { out.sent++; await end("sent", null, got); continue; }
        const next = got.state === "again" ? new Date(now.getTime() + nextTry(s.tries, got.wait)) : null;
        if (next && s.tries < GIVE_UP && (!s.until || next < s.until)) { await end("waiting", "again", { at: next }); continue; }
        out.failed++;
        // A phone that is gone was not a failure of anything, and news that was missed is no loss.
        if (e.kind !== "news" && got.why !== "gone" && got.why !== "no-device") lost++;
        await end("failed", got.why);
      } catch (err) {
        note(`A notice was not handed over: ${s.medium}`, err);
        await end("waiting", "again", { at: new Date(now.getTime() + nextTry(s.tries)) }).catch(() => {});
      }
    } }));
  }
  await fallBack(db, now);
  // A letter that was refused goes again by itself. Only the last refusal is told.
  if (lost || (out.failed && (await one(db, "select 1 from clinic.outbox where status = 'failed' and handed_at > now() - interval '5 minutes' limit 1")))) await tellLost(db, now);
  return out;
}
/** Whoever looks after the system hears that something did not arrive: inside the app only, once a day, and never about this very notice. */
const tellLost = (q: Q, now = new Date()) => notify(q, "notices.failed", { key: today(now) }, now);
/** Where the first medium could not reach someone, or nothing was heard of it for hours, the next one goes. */
async function fallBack(db: Db, now: Date) {
  const rows = await many<{ id: string }>(db, `select distinct on (h.notice_id) h.id from clinic.notice_sends h join clinic.notices n on n.id = h.notice_id where h.state = 'held' and n.settled_at is null and n.seen_at is null and n.opened_at is null and (n.until is null or n.until > $1)
      and not exists (select 1 from clinic.notice_sends e where e.notice_id = h.notice_id and e.medium <> 'app' and e.place < h.place and (e.state in ('waiting', 'sending', 'reached', 'opened') or (e.state = 'sent' and e.at > $1::timestamptz - ${SILENT}))) order by h.notice_id, h.place limit 50`, [now]);
  let letters = 0;
  for (const { id } of rows) await transaction(db, async (c) => {
    const s = await one<Due & { kind: Event["kind"] }>(c, "select h.id, h.notice_id, h.medium, h.words, n.event, n.kind, n.staff_id, n.patient_id, n.visit_id, n.office, n.title, n.line, n.href, n.until from clinic.notice_sends h join clinic.notices n on n.id = h.notice_id where h.id = $1 and h.state = 'held' for update of h", [id]);
    const p = s && (s.staff_id ? (await staffWho(c, "s.id = $1", [s.staff_id]))[0] : await patientFor(c, { patient: s.patient_id, visit: s.visit_id }, START.news.days)), m = s && media.get(s.medium);
    if (!s || !p || !m) return;
    const no = m.reach(p);
    if (no || (m.queue && !s.words)) return void (await c.query("update clinic.notice_sends set state = 'skipped', why = $2, words = null, at = $3 where id = $1", [id, no ?? "broken", now]));
    await c.query("update clinic.notice_sends set state = 'waiting', why = null, words = case when $2 then null else words end, send_at = $3, at = $3 where id = $1", [id, Boolean(m.queue), now]);
    if (m.queue) { await m.queue(c, { id, notice: s.notice_id, event: s.event, kind: s.kind, person: p, office: s.office, title: s.title, line: s.line, href: s.href, letter: s.words, at: now, until: s.until, campaign: null }); letters++; }
  });
  if (letters) await flush(db, now);
}
/** Everything that is due, however much. */
export async function deliverAll(db: Db) { for (let i = 0; i < 25; i++) { const r = await deliver(db); if (r.sent + r.failed < 40) return; } }
const shared = globalThis as unknown as { clinicTick?: Promise<unknown>; clinicTicked?: number };
/**
 * There is no clock of our own: whoever is awake turns the wheel. Every open screen, the office computer's call every
 * twenty seconds, each visit to the booking page, the mail service's messages and the morning's run ask whether something
 * is due. Nothing that must not be late depends on it alone, because its letter already waits at the mail service.
 */
export function tick(db: Db, every = 15_000): Promise<unknown> {
  if (shared.clinicTick || Date.now() - (shared.clinicTicked ?? 0) < every) return shared.clinicTick ?? Promise.resolve();
  shared.clinicTicked = Date.now();
  // What goes to her own channels at an hour of its own has no other clock either.
  return (shared.clinicTick = isDue(db).then(async (due) => { if (due) { await deliver(db); await (await import("./posts")).sendPosts(db); } }).catch((e) => note("What was due stayed behind", e)).finally(() => { shared.clinicTick = undefined; }));
}

/* what became of it */
const rank = "array_position(array['skipped', 'dropped', 'failed', 'held', 'waiting', 'sending', 'sent', 'reached', 'opened'], state)";
/** Moves one line forward, never back, however often and in whatever order the news arrives. */
export const mark = (q: Q, id: string, to: "sent" | "reached" | "opened") => one<{ notice_id: string }>(q, `update clinic.notice_sends set state = $2, why = null, at = now() where id = $1 and state in ('waiting', 'sending', 'sent', 'reached') and ${rank} < array_position(array['skipped', 'dropped', 'failed', 'held', 'waiting', 'sending', 'sent', 'reached', 'opened'], $2) returning notice_id`, [id, to]);
/** What a browser says about a notification: that it was shown, or touched. Hears back whether the matter still stands. */
export async function receipt(q: Q, id: string, did: "shown" | "opened"): Promise<boolean> {
  if (!isId(id)) return false;
  await mark(q, id, did === "opened" ? "opened" : "reached");
  const n = await one<{ id: string; staff_id: string | null; about: string | null; still: boolean }>(q, "select n.id, n.staff_id, n.about, n.settled_at is null and n.opened_at is null and (n.until is null or n.until > now()) as still from clinic.notice_sends s join clinic.notices n on n.id = s.notice_id where s.id = $1", [id]);
  if (n && did === "opened") await openNotice(q, n.id);
  return Boolean(n?.still);
}
type MailEvent = { type?: string; data?: { email_id?: string; bounce?: { type?: string } } };
/** What the mail service says about a letter of ours. */
export async function mailEvent(q: Q, e: MailEvent) {
  const id = e.data?.email_id, find = () => one<{ id: string; email: string }>(q, "select id, email from clinic.outbox where provider_id = $1", [id]);
  let l = id ? await find() : undefined;
  // The news can be faster than our own note of the letter's number. While one is being handed over, it is looked for once more.
  if (id && !l && (await one(q, "select 1 from clinic.outbox where (status = 'waiting' and send_at < now() + interval '29 days') or handed_at > now() - interval '1 minute' limit 1"))) { await new Promise((ok) => setTimeout(ok, 1_500)); l = await find(); }
  if (!l) return;
  if (e.type === "email.sent") await mark(q, l.id, "sent");
  else if (e.type === "email.delivered") await mark(q, l.id, "reached");
  else if (e.type === "email.opened" || e.type === "email.clicked") await mark(q, l.id, "opened");
  else if (e.type === "email.bounced" || e.type === "email.suppressed" || e.type === "email.failed" || e.type === "email.complained") {
    // A full mailbox is not a wrong address.
    const why: Why = e.type === "email.complained" ? "spam" : e.type === "email.failed" || (e.data?.bounce?.type ?? "").toLowerCase() === "transient" ? "refused" : "bounced";
    const lost = await one(q, "update clinic.notice_sends set state = 'failed', why = $2, at = now() where id = $1 and (state <> 'opened') and why is distinct from $2 returning 1", [l.id, why]);
    if (lost && why !== "spam") await tellLost(q);
    // Someone who calls it spam has said no to news as clearly as one can.
    if (why === "spam") { await q.query("update clinic.patients set news = false, news_at = now(), updated_at = now() where email = $1 and news", [l.email]); await q.query("update clinic.followers set left_at = now() where email = $1 and left_at is null", [l.email]); }
  }
}
/** Someone touched it, or opened the thing itself. */
export async function openNotice(q: Q, id: string, person?: string) {
  const n = await one<{ about: string | null; staff_id: string | null; event: EventId }>(q, "update clinic.notices set opened_at = coalesce(opened_at, now()), seen_at = coalesce(seen_at, now()) where id = $1 and ($2::text is null or person = $2) returning about, staff_id, event", [id, person ?? null]);
  if (!n) return;
  await q.query("update clinic.notice_sends set state = 'opened', why = null, at = now() where notice_id = $1 and medium = 'app' and state in ('sent', 'reached')", [id]);
  if (n.about && n.staff_id && (n.event === "warning" || n.event === "warning.unopened")) await stopClimb(q, n.about);
}
const CLIMBS: readonly EventId[] = ["warning.unopened", "warning.waits"];
const stopClimb = (q: Q, about: string) => settle(q, about, "opened", CLIMBS);
/** Someone who can act has the thing itself in front of them, by whatever way they came. */
export async function lookedAt(q: Q, s: { id: string; role: Role }, abouts: readonly string[]) {
  if (!abouts.length) return;
  const rows = await many<{ id: string; about: string }>(q, "select id, about from clinic.notices where about = any($1) and settled_at is null and opened_at is null and (staff_id = $2 or event = any($3))", [abouts, s.id, CLIMBS]);
  for (const r of rows) await openNotice(q, r.id, `staff:${s.id}`);
  if (s.role !== "admin") for (const about of new Set(rows.map((r) => r.about))) await stopClimb(q, about);
}

/* after a database was put back */
/** Nothing that waited in an old copy may go out: it went long ago, from the database that is gone. */
export async function quietOld(q: Q) {
  await q.query("update clinic.notice_sends set state = 'dropped', why = 'restored', words = null, at = now() where state in ('waiting', 'held', 'sending') and not exists (select 1 from clinic.outbox o where o.id = notice_sends.id and o.status = 'handed')");
  // Only what the mail service could not have been given yet, a month ahead, may still go.
  await q.query("update clinic.outbox set status = 'dropped', provider_id = null where status = 'waiting' and send_at < now() + interval '29 days'");
  await q.query("update clinic.notice_sends s set state = 'waiting', why = null from clinic.outbox o where o.id = s.id and o.status = 'waiting'");
}
/** Four months are enough to answer why someone did or did not hear something. */
export async function forgetNotices(q: Q) {
  await q.query("delete from clinic.notices where made_at < now() - interval '120 days' and (until is null or until < now())");
  await q.query("delete from clinic.pushes where ended_at < now() - interval '90 days'");
}
export const whyText = (w: string | null) => (w && Object.hasOwn(reasons, w) ? reasons[w as Why] : "");
