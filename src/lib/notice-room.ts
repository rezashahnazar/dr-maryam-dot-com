/** The screens around notify.ts: what someone has been told, what they chose, how the practice wants it, and what became of everything. */
import { choiceWords, eventIds, events, isEvent, reasons, states, tokens, wordsOf, wrongWith, type Edited, type EventId, type Kind, type MediumId, type Sent, type Why } from "@/content/notices";
import { isLang, type Lang } from "@/content/lang";
import { doctorOnly, mayOpen } from "./access";
import { stopNews } from "./campaigns";
import { addDays, clockNow, dayDate, faDigits, today } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { tellAnswer } from "./mail";
import type { Mine } from "./me";
import { media, mediumName, type Prefs } from "./media";
import { setNews } from "./news";
import type { Span } from "./notice-rules";
import { choiceKey, groupOf, notify, practiceOf, usual, viaOf, type Practice } from "./notify";
import { Refused } from "./refused";
import { isClock } from "./visits";
import { log, type Staff } from "./staff";

/* what someone has been told */
export type Line = { id: string; event: EventId; kind: Kind; title: string; line: string; href: string; at: string; fresh: boolean; n: number; /** What was asked and what the office answered, on a patient's own page. */ talk?: { asked: string | null; answer: string } };
export type Told = { unread: number; t: string; items: Line[] };
type Row = { id: string; event: EventId; kind: Kind; title: string; line: string; href: string; at: Date; office: string | null; seen: boolean; opened: boolean; about: string | null };
const LIVE = "n.settled_at is null and n.at <= now() and (n.until is null or n.until > now()) and exists (select 1 from clinic.notice_sends s where s.notice_id = n.id and s.medium = 'app' and s.state in ('sent', 'reached', 'opened'))";
export const markOf = async (q: Q, ref: string) => (await one<{ t: string }>(q, "select coalesce(max(touched), 0)::text as t from clinic.notices where person = $1", [ref]))!.t;
const rowsFor = (q: Q, ref: string, more: string, values: unknown[], limit: number) => many<Row>(q, `select n.id, n.event, n.kind, n.title, n.line, n.href, n.at, n.office, n.seen_at is not null as seen, n.opened_at is not null as opened, n.about from clinic.notices n where n.person = $1 and ${LIVE} and ${more} order by n.at desc limit ${limit}`, [ref, ...values]);

/** Several unread ones of a kind stand in one line. Names are read now and never kept: what a notice says about a person is where its link leads. */
export async function toldStaff(q: Q, s: Staff): Promise<Told> {
  const ref = `staff:${s.id}`, [t, rows] = await Promise.all([markOf(q, ref), rowsFor(q, ref, "(n.office is null or n.office = any($2))", [s.offices], 120)]);
  const ids = (k: string) => rows.filter((r) => r.about?.startsWith(`${k}:`)).map((r) => r.about!.slice(k.length + 1)).filter(isId);
  const names = new Map((await many<{ k: string; name: string }>(q, `select 'visit:' || id as k, name from clinic.visits where id = any($1) union all select 'message:' || id, who from clinic.messages where id = any($2) union all select 'checkin:' || c.id, p.name from clinic.checkins c join clinic.patients p on p.id = c.patient_id where c.id = any($3) and $4`, [[...ids("visit"), ...ids("left")], ids("message"), ids("checkin"), s.role !== "admin"])).map((x) => [x.k, x.name]));
  const items: Line[] = [], groups = new Map<string, { line: Line; names: string[] }>();
  for (const r of rows) {
    const e = events[r.event], fresh = !r.seen && !r.opened, name = r.about ? names.get(r.about.replace(/^left:/, "visit:")) : undefined, k = e?.join && fresh ? `${r.event} ${r.office}` : r.id, was = groups.get(k);
    if (was) { was.line.n++; if (name) was.names.push(name); continue; }
    const line: Line = { id: r.id, event: r.event, kind: r.kind, title: r.title, line: [name, r.line].filter(Boolean).join("، "), href: r.href, at: r.at.toISOString(), fresh, n: 1 };
    items.push(line); groups.set(k, { line, names: name ? [name] : [] });
  }
  // One line for all of them leads to the list, not to one of them.
  for (const { line, names: who } of groups.values()) if (line.n > 1) { const e = events[line.event]; line.title = (e.fa.many ?? e.fa.title).replace("{شمار}", faDigits(line.n)); line.line = [...new Set(who)].slice(0, 3).join("، ") || line.line; line.href = e.href; }
  return { unread: items.filter((x) => x.fresh).length, t, items: items.slice(0, 40) };
}
export async function toldPatient(q: Q, m: Pick<Mine, "id" | "scope">): Promise<Told> {
  const ref = `patient:${m.id}`, full = m.scope === "full";
  // A card opens the club, so it shows what concerns the club.
  const [t, rows] = await Promise.all([markOf(q, ref), rowsFor(q, ref, "($2 or n.kind = 'news')", [full], 30)]);
  const answers = new Map((await many<{ id: string; asked: string | null; answer: string }>(q, "select id, body as asked, reply as answer from clinic.checkins where patient_id = $1 and reply is not null and id::text = any($2)", [m.id, full ? rows.filter((r) => r.about?.startsWith("answer:")).map((r) => r.about!.slice(7)) : []])).map((x) => [`answer:${x.id}`, { asked: x.asked, answer: x.answer }]));
  const items = rows.map((r): Line => ({ id: r.id, event: r.event, kind: r.kind, title: r.title, line: r.line, href: r.href, at: r.at.toISOString(), fresh: !r.seen && !r.opened, n: 1, ...(r.about && answers.has(r.about) && { talk: answers.get(r.about)! }) }));
  return { unread: items.filter((x) => x.fresh).length, t, items };
}
/** Everything in the list was looked at. What still waits to ring a phone then stays silent. */
export async function seeAll(q: Q, ref: string) {
  await q.query(`with seen as (update clinic.notices n set seen_at = now() where n.person = $1 and n.seen_at is null and ${LIVE} returning id) update clinic.notice_sends s set state = 'reached', at = now() from seen where s.notice_id = seen.id and s.medium = 'app' and s.state = 'sent'`, [ref]);
}

/** The office answers a question from someone's own page. The answer is read there, and what reaches the phone says only that there is one. */
export async function answerPage(db: Db, s: Staff, id: string, text: string) {
  const c = isId(id) ? await one<{ patient_id: string; feeling: string }>(db, "select patient_id, feeling from clinic.checkins where id = $1", [id]) : undefined, words = text.trim().slice(0, 2000);
  if (!c) throw new Refused("پیدا نشد.");
  await mayOpen(db, s, c.patient_id);
  if (s.role === "admin") throw new Refused("پاسخ به بیمار با پزشک و دستیار است.");
  if (c.feeling === "warning") doctorOnly(s);
  if (words.length < 2) throw new Refused("پاسخ را بنویسید.");
  await transaction(db, async (q) => {
    if (!(await one(q, "update clinic.checkins set reply = $2, replied_at = now(), seen_at = coalesce(seen_at, now()), seen_by = coalesce(seen_by, $3) where id = $1 and reply is null returning 1", [id, words, s.id]))) throw new Refused("همکارتان همین حالا به این سؤال جواب داد.");
    await log(q, s.id, "checkin.reply", { patient: c.patient_id });
    await tellAnswer(q, id, c.patient_id);
  });
}

/* what someone chose */
export const prefsOf = async (q: Q, ref: string): Promise<Prefs> => (await one<{ value: Prefs }>(q, "select value from clinic.notice_prefs where person = $1", [ref]))?.value ?? {};
const keepPrefs = (q: Q, ref: string, v: Prefs) => q.query("insert into clinic.notice_prefs (person, value) values ($1, $2) on conflict (person) do update set value = excluded.value, at = now()", [ref, JSON.stringify(v)]);
/** What this person hears about at all. The steps after an unopened warning are not a matter of choice. */
export const hearsOf = (s: Pick<Staff, "role">, alerts: readonly string[]) => eventIds.filter((id) => {
  const e = events[id], to = [e.to, ...(e.also ?? [])];
  if (e.quiet || e.to === "patient" || id === "warning.unopened" || id === "warning.waits") return false;
  // Nobody answers her: she is the one who answers.
  if (id === "money.answered" && s.role === "doctor") return false;
  return id === "summary" ? alerts.length > 0 : to.includes("one") || (to.includes("office") && (s.role === "assistant" || (e.ticked && alerts.some((a) => a !== "doctor")))) || (to.includes("doctor") && (s.role === "doctor" || (e.ticked && alerts.includes("doctor")))) || (to.includes("admin") && s.role === "admin");
});
export type MyChoice = { id: EventId; name: string; kind: Kind; media: { id: MediumId; name: string; on: boolean; summary: boolean; mayWait: boolean }[] };
export async function myChoices(q: Q, s: Staff): Promise<{ rows: MyChoice[]; quiet: Span | null | undefined; wakes: boolean; alerts: string[] }> {
  const [p, r, me] = await Promise.all([prefsOf(q, `staff:${s.id}`), practiceOf(q), one<{ alerts: Staff["offices"] }>(q, "select alerts from clinic.staff where id = $1", [s.id])]), alerts = (me?.alerts ?? []) as string[];
  const rows = hearsOf(s, alerts).map((id): MyChoice => ({ id, name: events[id].name, kind: events[id].kind, media: [...media.values()].filter((m) => m.id !== "app" && viaOf(r, id).includes(m.id)).map((m) => {
    const own = p.set?.[choiceKey(true, m.id, id)], base = usualOf(s, alerts, m.id, id);
    return { id: m.id, name: m.name, on: own === undefined ? base : own === true, summary: own === "summary", mayWait: Boolean(events[id].summary) && m.id === "email" && alerts.length > 0 };
  }) })).filter((x) => x.media.length);
  return { rows, quiet: p.quiet, wakes: p.wakes !== false, alerts };
}
/** For an event of several offices any of them counts. */
const usualOf = (s: Pick<Staff, "id" | "role" | "offices">, alerts: readonly string[], m: MediumId, id: EventId) => {
  const who = { staff: { id: s.id, role: s.role, offices: s.offices, alerts: alerts as never } };
  return m === "email" && events[id].ticked && events[id].to === "office" ? alerts.some((a) => a !== "doctor") : usual(who, m, id, null);
};
export async function saveMine(db: Db, s: Staff, x: { set: Record<string, string>; quiet: { on: boolean; from: string; to: string }; wakes: boolean }) {
  const now = await myChoices(db, s), set: Prefs["set"] = {};
  for (const r of now.rows) {
    for (const m of r.media) {
      const k = choiceKey(true, m.id, r.id), v = x.set[k] === "summary" && m.mayWait ? "summary" : x.set[k] === "yes";
      // Only what differs from the usual is kept, so that whoever is ticked later in the email settings hears it.
      if (v !== usualOf(s, now.alerts, m.id, r.id)) set[k] = v;
    }
    if (events[r.id].wakes && r.media.every((m) => { const k = choiceKey(true, m.id, r.id); return (k in set ? set[k] : usualOf(s, now.alerts, m.id, r.id)) !== true; }) && r.media.some((m) => usualOf(s, now.alerts, m.id, r.id))) throw new Refused("هشدار بیمار باید دست‌کم از یک راه به شما برسد.");
  }
  if (x.quiet.on && (!isClock(x.quiet.from) || !isClock(x.quiet.to))) throw new Refused("ساعت سکوت را کامل بنویسید.");
  await keepPrefs(db, `staff:${s.id}`, { ...(await prefsOf(db, `staff:${s.id}`)), set, quiet: x.quiet.on ? { from: x.quiet.from, to: x.quiet.to } : null, wakes: x.wakes });
}

/** The three things a patient may hear about, and the two ways. The key comes from a letter: it opens these choices and nothing else. */
export const groups = { visit: { name: "نوبت، حساب و پاسخ مطب", en: "Your visits, account and our answers" }, care: { name: "احوال‌پرسی و مراقبت", en: "How you are after a visit" }, news: { name: "خبر و پیشنهاد", en: "News and offers" } } as const;
export type Group = keyof typeof groups;
export type Choices = { ref: string; key: string; lang: Lang; record: boolean; on: Record<Group, { email: boolean; push: boolean }>; devices: number };
export async function choicesBy(q: Q, key: string): Promise<Choices | null> {
  if (!isId(key)) return null;
  const p = await one<{ id: string; news: boolean; lang: Lang | null }>(q, "select p.id, p.news, (select v.lang from clinic.visits v where v.patient_id = p.id order by v.created_at desc limit 1) as lang from clinic.patients p where p.news_key = $1", [key]);
  const v = p ? undefined : await one<{ id: string; lang: Lang }>(q, "select id, lang from clinic.visits where id = $1", [key]);
  if (!p && !v) return null;
  const ref = p ? `patient:${p.id}` : `visit:${v!.id}`, set = (await prefsOf(q, ref)).set ?? {}, on = (m: string, g: Group, base: boolean) => (typeof set[`${m}.${g}`] === "boolean" ? (set[`${m}.${g}`] as boolean) : base), yes = p?.news ?? false;
  const n = await one<{ n: number }>(q, "select count(*)::int as n from clinic.pushes where ended_at is null and (patient_id = $1::uuid or visit_id = $2::uuid)", [p?.id ?? null, v?.id ?? null]);
  return { ref, key, lang: p?.lang ?? v?.lang ?? "fa", record: Boolean(p), devices: n!.n, on: { visit: { email: on("email", "visit", true), push: on("push", "visit", true) }, care: { email: on("email", "care", true), push: on("push", "care", true) }, news: { email: yes && on("email", "news", true), push: yes && on("push", "news", false) } } };
}
export async function choose(db: Db, key: string, group: string, medium: string, on: boolean) {
  const c = await choicesBy(db, key);
  if (!c || !Object.hasOwn(groups, group) || (medium !== "email" && medium !== "push") || (group !== "visit" && !c.record)) throw new Refused("این لینک دیگر کار نمی‌کند.");
  const g = group as Group, set = { ...(await prefsOf(db, c.ref)).set };
  if (g === "news") {
    const want = { ...c.on.news, [medium]: on };
    if (want.email || want.push) { set["email.news"] = want.email; set["push.news"] = want.push; }
    // Nothing is left of it, so that a yes given later, at the desk or on a form, means what it says.
    else { delete set["email.news"]; delete set["push.news"]; }
    await keepPrefs(db, c.ref, { ...(await prefsOf(db, c.ref)), set });
    // The yes itself is one thing, whatever the way. The last way switched off is a no.
    if (want.email || want.push) await setNews(db, c.ref.slice(8), true); else await stopNews(db, key);
    return;
  }
  set[`${medium}.${g}`] = on;
  await keepPrefs(db, c.ref, { ...(await prefsOf(db, c.ref)), set });
}
export { choiceWords };

/* how the practice wants it */
const boss = (s: Staff) => { if (s.role === "assistant") throw new Refused("این کار با شما نیست."); };
const keep = async (db: Db, s: Staff, change: (r: Practice) => Partial<Practice>, detail: object) => transaction(db, async (q) => {
  await q.query("select pg_advisory_xact_lock(hashtext('notices'))");
  const r = await practiceOf(q);
  await q.query("insert into clinic.settings (key, value) values ('notices', $1) on conflict (key) do update set value = excluded.value, at = now()", [JSON.stringify({ ...r, ...change(r) })]);
  await log(q, s.id, "notices.save", { detail });
});
export async function saveMedia(db: Db, s: Staff, id: string, on: readonly string[]) {
  boss(s);
  if (!isEvent(id) || events[id].quiet) throw new Refused("پیدا نشد.");
  const e = events[id], list = [...media.keys()].filter((m) => on.includes(m) || (m === "app" && e.to !== "patient" && e.via.includes("app")));
  if (e.wakes && !list.some((m) => m === "push" || m === "email")) throw new Refused("هشدار باید دست‌کم با ایمیل یا اعلان هم برود.");
  await keep(db, s, (r) => ({ media: { ...r.media, [id]: list } }), { label: e.name });
}
export async function saveLimits(db: Db, s: Staff, x: { quiet: Span; news: Span & { max: number; days: number }; climb: number }) {
  boss(s);
  if (![x.quiet.from, x.quiet.to, x.news.from, x.news.to].every(isClock)) throw new Refused("ساعت‌ها را کامل بنویسید.");
  if (x.news.from >= x.news.to) throw new Refused("ساعت پایان خبر و پیشنهاد باید بعد از شروع آن باشد.");
  if (!(x.news.max >= 0 && x.news.max <= 20) || !(x.news.days >= 7 && x.news.days <= 90)) throw new Refused("سقف خبر و پیشنهاد باید بین صفر و ۲۰، در ۷ تا ۹۰ روز باشد.");
  if (!(x.climb >= 3 && x.climb <= 120)) throw new Refused("مهلت باز کردن هشدار باید بین ۳ و ۱۲۰ دقیقه باشد.");
  await keep(db, s, (r) => ({ quiet: x.quiet, news: { ...x.news, off: r.news.off }, climb: Math.round(x.climb) }), { label: "ساعت‌ها و سقف‌ها" });
}
/** Whatever a patient will read is the doctor's to word. */
export async function saveWords(db: Db, s: Staff, id: string, lang: string, w: { title: string; line: string; subject: string; body: string } | null) {
  boss(s);
  if (!isEvent(id) || !isLang(lang) || events[id].given || events[id].quiet || (lang === "en" && !events[id].en)) throw new Refused("پیدا نشد.");
  if (events[id].to === "patient") doctorOnly(s);
  const clean = w && { title: w.title.trim(), line: w.line.trim(), subject: w.subject.trim(), body: w.body.replace(/\r\n?/g, "\n").trim() };
  if (clean) { const wrong = wrongWith(id, lang, clean); if (wrong.length) throw new Refused(wrong[0]!); }
  await keep(db, s, (r) => {
    const base = wordsOf(id, lang), next: Edited = { ...r.words, [id]: { ...r.words[id] } };
    // Only what she changed is kept, so that a correction of ours reaches the rest.
    const own = clean && Object.fromEntries(Object.entries({ title: base.title, line: base.line, subject: base.letter?.subject, body: base.letter?.body }).flatMap(([k, was]) => (was !== undefined && clean[k as keyof typeof clean] !== was ? [[k, clean[k as keyof typeof clean]]] : [])));
    if (own && Object.keys(own).length) next[id]![lang] = own; else delete next[id]![lang];
    if (!Object.keys(next[id]!).length) delete next[id];
    return { words: next };
  }, { label: events[id].name });
}
/** Everything a preview is filled with. Invented, like the names in the demo. */
export const example = (lang: Lang) => (lang === "fa"
  ? { name: "سارا رستگار", when: "دوشنبه ۷ دی، ساعت ۱۶:۳۰", day: "دوشنبه ۷ دی", office: "مطب کرج", place: "مطب کرج: چهارراه طالقانی، برج آراد\nتلفن: ۰۹۹۱ ۱۳۲ ۰۰۳۰", link: "dr-maryam.com/…", page: "", toman: "۱۰۰٬۰۰۰ تومان", phone: "۰۹۹۱ ۱۳۲ ۰۰۳۰", phones: "کرج: ۰۹۹۱ ۱۳۲ ۰۰۳۰\nتهران: ۰۹۳۰ ۳۰۱ ۹۱۰۹", signs: "درد شدید یا رو به افزایش، تنگی نفس", from: "تلگرام", what: "گزارش ماه", minutes: "۱۰", n: "۳", note: "" }
  : { name: "Jane Doe", when: "Monday, December 28, 16:30", day: "Monday, December 28", office: "Karaj office", place: "Karaj office: 8th floor, Arad Tower\nPhone: +98 991 132 0030", link: "dr-maryam.com/…", page: "", toman: "100,000 tomans", phone: "+98 991 132 0030", phones: "", signs: "", from: "Telegram", what: "", minutes: "10", n: "3", note: "" }) satisfies Partial<Record<keyof typeof tokens, string>>;

/* what became of everything */
export type Count = { sent: number; reached: number; opened: number; failed: number; waiting: number };
const counts = "count(*) filter (where s.state in ('sent', 'reached', 'opened'))::int as sent, count(*) filter (where s.state in ('reached', 'opened'))::int as reached, count(*) filter (where s.state = 'opened')::int as opened, count(*) filter (where s.state = 'failed')::int as failed, count(*) filter (where s.state in ('waiting', 'sending'))::int as waiting";
const TELLING = new Set<string>(["no-consent", "chose-off", "no-address", "bounced", "ceiling", "late", "restored"] satisfies Why[]);
export type Numbers = { media: (Count & { id: string; name: string })[]; events: (Count & { id: EventId; name: string; skipped: { why: string; n: number }[] })[]; days: { day: string; label: string; sent: Record<string, number>; failed: number }[] };
export async function numbers(q: Q, days: 7 | 30 = 7): Promise<Numbers> {
  const [byMedium, byEvent, skipped, byDay] = await Promise.all([
    many<Count & { id: string }>(q, `select s.medium as id, ${counts} from clinic.notice_sends s where s.at > now() - make_interval(days => $1) or s.state in ('waiting', 'sending') group by 1`, [days]),
    many<Count & { id: EventId }>(q, `select n.event as id, ${counts} from clinic.notice_sends s join clinic.notices n on n.id = s.notice_id where (s.at > now() - make_interval(days => $1) or s.state in ('waiting', 'sending')) and s.medium <> 'app' group by 1 order by 2 desc`, [days]),
    many<{ id: EventId; why: string; n: number }>(q, "select n.event as id, s.why, count(*)::int as n from clinic.notice_sends s join clinic.notices n on n.id = s.notice_id where s.at > now() - make_interval(days => $1) and s.state in ('skipped', 'dropped') and s.why is not null and s.medium <> 'app' group by 1, 2 order by 3 desc", [days]),
    many<{ day: string; medium: string; sent: number; failed: number }>(q, "select (s.at at time zone 'Asia/Tehran')::date::text as day, s.medium, count(*) filter (where s.state in ('sent', 'reached', 'opened'))::int as sent, count(*) filter (where s.state = 'failed')::int as failed from clinic.notice_sends s where s.at > now() - make_interval(days => $1 + 1) and s.medium <> 'app' group by 1, 2", [days]),
  ]);
  const zero = { sent: 0, reached: 0, opened: 0, failed: 0, waiting: 0 };
  return {
    media: [...media.values()].map((m) => ({ ...zero, ...byMedium.find((x) => x.id === m.id), id: m.id, name: m.name })),
    // A phone nobody turned on is no news. What is said is what someone may want to do something about.
    events: byEvent.filter((x) => isEvent(x.id)).map((x) => ({ ...x, name: events[x.id].name, skipped: skipped.filter((k) => k.id === x.id && TELLING.has(k.why)).slice(0, 4).map((k) => ({ why: k.why, n: k.n })) })).filter((x) => x.sent + x.failed + x.waiting + x.skipped.length),
    days: Array.from({ length: days }, (_, i) => { const day = addDays(today(), i - days + 1), mine = byDay.filter((x) => x.day === day); return { day, label: dayDate(day), sent: Object.fromEntries(mine.map((x) => [x.medium, x.sent])), failed: mine.reduce((n, x) => n + x.failed, 0) }; }),
  };
}
export type Failure = { id: string; what: string; medium: string; why: Why; who: string; ref: string; at: Date; act: "again" | "address" | "look"; href: string };
/** The last ones, newest first, each with the one thing that can be done about it. */
export async function failures(q: Q, limit = 8): Promise<Failure[]> {
  const rows = await many<{ id: string; event: EventId; medium: string; why: Why; at: Date; person: string; patient_id: string | null; name: string | null; live: boolean }>(q, `select s.id, n.event, s.medium, s.why, s.at, n.person, n.patient_id, coalesce(p.name, f.name, v.name) as name, n.settled_at is null and (n.until is null or n.until > now()) as live
    from clinic.notice_sends s join clinic.notices n on n.id = s.notice_id left join clinic.patients p on p.id = n.patient_id left join clinic.staff f on f.id = n.staff_id left join clinic.visits v on v.id = n.visit_id where s.state = 'failed' and s.at > now() - interval '30 days' order by s.at desc limit $1`, [limit]);
  return rows.map((r) => {
    const act = r.why === "bounced" ? "address" as const : r.live && r.why !== "gone" && r.why !== "spam" && r.why !== "no-device" ? "again" as const : "look" as const;
    return { id: r.id, what: events[r.event]?.name ?? r.event, medium: mediumName(r.medium), why: r.why, who: r.name ?? "بدون پرونده", ref: r.person, at: r.at, act, href: act === "address" && r.patient_id ? `/clinic/patients/${r.patient_id}` : act === "address" && r.person.startsWith("staff:") ? "/clinic/settings?view=staff" : `/clinic/settings?view=notices&who=${encodeURIComponent(r.person)}` };
  });
}
/** Once more, for one that failed and still means something. */
export async function sendAgain(db: Db, s: Staff, id: string) {
  boss(s);
  const row = isId(id) ? await one<{ medium: string }>(db, "update clinic.notice_sends s set state = 'waiting', why = null, tries = 0, send_at = now(), at = now() from clinic.notices n where n.id = s.notice_id and s.id = $1 and s.state = 'failed' and n.settled_at is null and (n.until is null or n.until > now()) returning s.medium", [id]) : undefined;
  if (!row) throw new Refused("این خبر دیگر به کار نمی‌آید.");
  if (row.medium === "email") await db.query("update clinic.outbox set status = 'waiting', tries = 0, problem = null, provider_id = null where id = $1 and status = 'failed'", [id]);
  await log(db, s.id, "notices.again");
}
export type Step = { medium: string; state: Sent; said: string; why: string; at: Date };
export type Heard = { id: string; name: string; title: string; at: Date; over: string; steps: Step[] };
/** Everything one person was told, and what was not sent, each with its reason. */
export async function timeline(q: Q, s: Staff, ref: string, limit = 40): Promise<{ name: string; items: Heard[] }> {
  const [kind, id] = ref.split(":"), own = kind === "staff" && id === s.id;
  if (!isId(id) || !["staff", "patient", "visit"].includes(kind!)) throw new Refused("پیدا نشد.");
  if (kind === "patient") await mayOpen(q, s, id); else if (!own) boss(s);
  const who = await one<{ name: string }>(q, `select name from clinic.${kind === "staff" ? "staff" : kind === "patient" ? "patients" : "visits"} where id = $1`, [id]);
  if (!who) throw new Refused("پیدا نشد.");
  const rows = await many<{ id: string; event: EventId; title: string; at: Date; settled_why: string | null; sends: { medium: string; state: Sent; why: Why | null; at: string; send_at: string }[] }>(q, `select n.id, n.event, n.title, n.made_at as at, n.settled_why, coalesce((select jsonb_agg(jsonb_build_object('medium', s.medium, 'state', s.state, 'why', s.why, 'at', s.at, 'send_at', s.send_at) order by s.place) from clinic.notice_sends s where s.notice_id = n.id and s.why is distinct from 'event-off'), '[]') as sends from clinic.notices n where n.person = $1 order by n.made_at desc limit $2`, [ref, limit]);
  return { name: who.name, items: rows.map((r) => ({
    id: r.id, name: events[r.event]?.name ?? r.event, title: r.title, at: r.at, over: r.settled_why ? reasons[r.settled_why as Why] ?? "" : "",
    steps: r.sends.map((x) => {
      const coming = x.state === "waiting" && new Date(x.send_at) > new Date(), at = new Date(coming ? x.send_at : x.at);
      return { medium: mediumName(x.medium), state: x.state, at, said: coming ? `برای ${faDigits(clockNow(at))}${today(at) === today() ? "" : `، ${dayDate(today(at))}`}` : states[x.state] ?? "", why: x.why && x.state !== "sent" && x.state !== "reached" && x.state !== "opened" ? reasons[x.why] ?? "" : "" };
    }),
  })) };
}
/** People to look up, by a few letters of a name. */
export const findHeard = (q: Q, words: string) => many<{ ref: string; name: string; staff: boolean }>(q, `select * from (select 'staff:' || id as ref, name, true as staff from clinic.staff where active and password is not null union all select 'patient:' || id, name, false from clinic.patients) x where name ilike '%' || $1 || '%' order by staff desc, name limit 12`, [words.trim().replace(/[%_\\]/g, "").slice(0, 60)]);
/** A test to one's own devices and address, saying which of them it can reach. */
export async function testMine(db: Db, s: Staff) {
  const before = Date.now(), t = await notify(db, "test", { staff: s.id, key: `test ${before}` });
  if (t.failed) throw new Refused("آزمایش انجام نشد. دوباره امتحان کنید.");
  return (await many<{ medium: string; state: string; why: Why | null }>(db, "select s.medium, s.state, s.why from clinic.notice_sends s join clinic.notices n on n.id = s.notice_id where n.key = $1 order by s.place", [`test test ${before} staff:${s.id}`])).filter((x) => x.medium !== "app");
}
export { groupOf };
