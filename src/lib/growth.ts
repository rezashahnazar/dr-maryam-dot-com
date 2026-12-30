/**
 * The first screen of the room for growth, worked out: what to do this week, who came and who came back, where they came
 * from, how full the next days are, and what the letters really brought. Fixed rules over the clinic's own books. Every
 * number here can be opened as a list of the people behind it (`listOf`).
 */
import { campaignKind } from "@/content/campaigns";
import { offices } from "@/content/practice";
import { isSource, sources } from "@/content/found";
import { ideas, journeys, lift, results, together, allCampaigns, type Journey, type Result } from "./campaigns";
import { addDays, daysBetween, faDigits, longDay, monthName, persianMonth, today } from "./days";
import { many, transaction, type Db, type Q } from "./db";
import type { Opening } from "./fill";
import { groupPeople, ready } from "./groups";
import { pauseNews, practiceOf } from "./notify";
import { reachable, senses, type Sense } from "./patient-sense";
import { Refused } from "./refused";
import { sourceRows, unknownNew, type Span } from "./sources";
import { log, type Staff } from "./staff";

const n = faDigits;
const boss = (s: Staff) => { if (s.role === "assistant") throw new Refused("این بخش با پزشک و مدیر است."); };

/** This Persian month so far, and the same days of the one before, so that like is laid beside like. */
export function spans(now = today()): { now: Span; before: Span } {
  const [first] = persianMonth(now), [was, end] = persianMonth(addDays(first, -1)), same = addDays(was, daysBetween(first, now));
  return { now: { from: first, to: now }, before: { from: was, to: same < end ? same : end } };
}
type Seen = { id: string; first: string };
/** Everyone who came in a stretch of days, with the day they were first here. */
const cameIn = (q: Q, { from, to }: Span) => many<Seen>(q, "select v.patient_id as id, (select min(o.day) from clinic.visits o where o.patient_id = v.patient_id and o.status = 'done') as first from clinic.visits v where v.status = 'done' and v.patient_id is not null and v.day between $1 and $2 group by 1", [from, to]);
export type Months = { fresh: number; freshBefore: number; back: number; backBefore: number };
export async function monthsNow(q: Q, now = today()): Promise<Months> {
  const x = spans(now), [a, b] = await Promise.all([cameIn(q, x.now), cameIn(q, x.before)]), fresh = (l: Seen[], s: Span) => l.filter((p) => p.first >= s.from).length;
  return { fresh: fresh(a, x.now), freshBefore: fresh(b, x.before), back: a.length - fresh(a, x.now), backBefore: b.length - fresh(b, x.before) };
}

/* the list behind a number */
const range = /^(new|back)\.(\d{4}-\d\d-\d\d)\.(\d{4}-\d\d-\d\d)$/, origin = /^source\.([a-z]{3,12})\.(\d{4}-\d\d-\d\d)\.(\d{4}-\d\d-\d\d)$/;
export async function listOf(q: Q, s: Staff, key: string, now = today(), given?: readonly Sense[]): Promise<{ title: string; people: Sense[]; group: string | null }> {
  boss(s);
  const all = given ?? (await senses(q, now)), days = (f: string, t: string) => (t === persianMonth(f)[1] || (f === persianMonth(now)[0] && t === now) ? monthName(f) : `${longDay(f)} تا ${longDay(t)}`), by = (ids: ReadonlySet<string>) => all.filter((x) => ids.has(x.id)).sort((a, b) => ((a.last ?? "") < (b.last ?? "") ? 1 : -1));
  const r = range.exec(key), o = origin.exec(key);
  if (r) { const list = await cameIn(q, { from: r[2]!, to: r[3]! }); return { title: `${r[1] === "new" ? "بیماران تازه" : "بیمارانی که برگشتند"}، ${days(r[2]!, r[3]!)}`, people: by(new Set(list.filter((p) => (p.first >= r[2]!) === (r[1] === "new")).map((p) => p.id))), group: null }; }
  if (o) { const row = (await sourceRows(q, { from: o[2]!, to: o[3]! }, all)).find((x) => x.id === o[1]); return { title: `${o[1] === "unknown" ? "منبعشان معلوم نیست" : isSource(o[1]) ? `از ${sources[o[1]]}` : ""}، ${days(o[2]!, o[3]!)}`, people: by(new Set(row?.people ?? [])), group: null }; }
  if (key === "unknown") return { title: "تازه‌واردهایی که نپرسیده‌ایم چطور آشنا شدند", people: unknownNew(all, now).sort((a, b) => (a.first! < b.first! ? 1 : -1)), group: null };
  if (key.startsWith("month.")) { const f = key.slice(6), t = /^\d{4}-\d\d-\d\d$/.test(f) ? persianMonth(f)[1] : ""; if (!t) throw new Refused("این فهرست پیدا نشد."); return { title: `اولین ویزیت، ${monthName(f)}`, people: by(new Set((await cameIn(q, { from: f, to: t })).filter((p) => p.first >= f).map((p) => p.id))), group: null }; }
  const g = await groupPeople(q, s, key, now, all);
  return { title: g.called, people: g.people, group: key };
}

/* what to do this week */
export type Todo = { key: string; title: string; detail: string; href: string; label: string };
export const openingName = (o: Pick<Opening, "office" | "day" | "clock">) => `${longDay(o.day)}${o.clock ? `، ساعت ${n(o.clock)}` : ""} در ${offices[o.office].name}`;
/**
 * At most three things. An hour that will be lost comes first, then people whose own time has come, then what makes the
 * next months easier. Nothing is here that has no one behind it.
 */
export async function week(q: Q, s: Staff, x: { all: readonly Sense[]; open: readonly Opening[]; journeys: readonly Journey[] }, now = today()): Promise<Todo[]> {
  const out: Todo[] = [], on = (k: string) => x.journeys.find((j) => j.kind === k)?.row?.state === "on", add = (t: Todo) => { if (out.length < 3) out.push(t); };
  const o = x.open.filter((y) => y.people.length && !y.sent).sort((a, b) => b.people.length - a.people.length)[0];
  if (o) add({ key: "fill", title: o.clock ? `${openingName(o)} خالی شد` : `${openingName(o)} ${o.full ? `فقط ${n(o.full)}٪ پر است` : "هنوز خالی است"}`, detail: `${o.people.length === 1 ? o.people[0]!.name : `${n(o.people.length)} نفر`} ${o.people.some((p) => p.wait) ? "منتظر وقت‌اند یا معمولاً همین موقع می‌آیند" : "معمولاً همین موقع می‌آی" + (o.people.length === 1 ? "د" : "ند")}`, href: `/clinic/growth?view=fill#${o.key}`, label: "پیشنهاد بده" });
  for (const [stage, title, kind] of [["due", "وقتشان رسیده و نوبت ندارند", "due"], ["late", "از وقتشان گذشته و نوبت ندارند", "late"]] as const) {
    const list = x.all.filter((y) => y.stage === stage && !y.matter), far = list.filter((y) => !reachable(y));
    if (list.length < 2) continue;
    if (!on(kind) && list.length - far.length >= 2) add({ key: kind, title: `${n(list.length)} نفر ${title}`, detail: `ایمیل «${campaignKind(kind)!.name}» خودش سر وقت می‌رود، اگر روشنش کنید`, href: `/clinic/growth?view=letters&journey=${kind}`, label: "ببینید" });
    else if (far.length) add({ key: `call-${kind}`, title: `${n(far.length)} نفر ${title}`, detail: "ایمیل به آن‌ها نمی‌رسد؛ یک تماس کوتاه کافی است", href: `/clinic/growth?view=people&of=${stage}`, label: "فهرست تماس" });
  }
  const once = x.all.filter((y) => ready.find((g) => g.id === "once")!.test(y, now) && reachable(y));
  if (!on("second") && once.length >= 3) add({ key: "second", title: `${n(once.length)} نفر یک بار آمده‌اند و برنگشته‌اند`, detail: "یک ایمیل کوتاه، یک ماه بعد از اولین ویزیت", href: "/clinic/growth?view=letters&journey=second", label: "ببینید" });
  const lost = unknownNew(x.all, now);
  if (lost.length >= 3) add({ key: "unknown", title: `نمی‌دانیم ${n(lost.length)} بیمار تازه از کجا آمده‌اند`, detail: "یک پرسش سر میز پذیرش، با یک دکمه", href: "/clinic/growth?view=people&of=unknown", label: "فهرست" });
  const flat = x.journeys.find((j) => j.row?.state === "on" && j.result.sent >= 50 && (lift(j.result) ?? 1) <= 0);
  if (flat) add({ key: "flat", title: `ایمیل «${campaignKind(flat.kind)!.name}» اثری نداشته`, detail: `${n(flat.result.sent)} نفر گرفتند و بیشتر از بقیه نیامدند`, href: `/clinic/growth?view=letters&journey=${flat.kind}`, label: "ببینید" });
  const quiet = x.all.filter((y) => ready.find((g) => g.id === "unasked")!.test(y, now));
  if (quiet.length >= 5) add({ key: "unasked", title: `از ${n(quiet.length)} نفر نپرسیده‌ایم خبر می‌خواهند یا نه`, detail: "بار بعد که آمدند، ایمیل و اجازه‌شان را بگیرید", href: "/clinic/growth?view=people&of=unasked", label: "فهرست" });
  if (out.length < 3) for (const i of (await ideas(q, now)).filter((y) => y.kind === "read" || y.kind === "season")) add({ key: i.key, title: i.title, detail: i.detail || `به ${n(i.fit)} نفر می‌رسد`, href: "/clinic/growth?view=letters", label: "ببینید" });
  return out;
}

/* what the letters brought */
export type Brought = { key: string; name: string; on: boolean; href: string; result: Result; extra: number | null };
/** Journeys and campaigns in one list and in the same words, what brought most first. */
export async function brought(q: Q): Promise<{ rows: Brought[]; all: Result }> {
  const done = await results(q), [js, cs] = await Promise.all([journeys(q, done), allCampaigns(q)]);
  const rows: Brought[] = [
    ...js.filter((j) => j.result.sent || j.row?.state === "on").map((j) => ({ key: j.kind, name: campaignKind(j.kind)!.name, on: j.row?.state === "on", href: `/clinic/growth?view=letters&journey=${j.kind}`, result: j.result, extra: lift(j.result) })),
    ...cs.filter((c) => !c.standing && (c.state === "done" || c.state === "on")).flatMap((c) => { const r = done.find((y) => y.id === c.id); return r ? [{ key: c.id, name: c.name, on: c.state === "on", href: `/clinic/campaigns?id=${c.id}`, result: r, extra: lift(r) }] : []; }),
  ];
  return { rows: rows.sort((a, b) => b.result.came - a.result.came || b.result.sent - a.result.sent), all: together("all", rows.map((r) => r.result)) };
}

/* the switch that stops everything */
export const stopped = async (q: Q) => Boolean((await practiceOf(q)).news.off);
export async function setStopped(db: Db, s: Staff, off: boolean) {
  boss(s);
  return transaction(db, async (q) => {
    await q.query("select pg_advisory_xact_lock(hashtext('notices'))");
    const back = await pauseNews(q, off);
    await log(q, s.id, off ? "news.stop" : "news.go", { detail: { n: back } });
    return back;
  });
}
