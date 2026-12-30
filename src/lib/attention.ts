/**
 * The short list on the first screen: what needs this person, at the office they are in today.
 * The other office stays silent unless something there cannot wait.
 */
import { officeOn, offices, type OfficeId } from "@/content/practice";
import { looseOn } from "./ai";
import { returnsDue } from "./care";
import { addDays, faDigits, longDay, near, today, weekdayOf } from "./days";
import { many, one, type Q } from "./db";
import { unanswered } from "./followups";
import { questionOf } from "@/content/start";
import { asked } from "./decide";
import { conflicts, isHub } from "./hub";
import { hubState } from "./hub-run";
import { clinicalOn, demo } from "./mode";
import { mailOn, mailTrouble, untold } from "./mail";
import { morningTrouble } from "./morning";
import { obligations, openDays } from "./money";
import { moneyNeeds } from "./monthpack";
import { signs, unseen } from "./passes";
import { closedOn, closuresFrom } from "./schedule";
import { freedTimes } from "./sooner";
import type { Staff } from "./staff";
import { stockTrouble } from "./stock";
import { waiting } from "./visits";

export type Item = { key: string; tone: "alarm" | "now" | "soon"; title: string; detail: string; href: string; /** Found by the model in an old note. */ ai?: true };
export const SHOWN = 5;
const BACKUP_DAYS = 30;

/** Where this person is today: the office that is open, if it is one of theirs. */
export function placeToday(s: Staff, day = today()): OfficeId | null {
  const open = officeOn(weekdayOf(day));
  return open && s.offices.includes(open) ? open : null;
}
/** The same, but an office that is closed today is not a place to be. */
export async function placeNow(q: Q, s: Staff, day = today()): Promise<OfficeId | null> {
  const o = placeToday(s, day);
  return o && !closedOn(await closuresFrom(q, day), o, day) ? o : null;
}
const n = (x: number) => faDigits(x);

export async function attention(q: Q, s: Staff, now = today()): Promise<Item[]> {
  const here = await placeNow(q, s, now), mine = here ? [here] : s.offices;
  const out: Item[] = [];
  const add = (key: string, tone: Item["tone"], title: string, detail: string, href: string, ai?: true) => out.push({ key, tone, title, detail, href, ...(ai && { ai }) });

  if (clinicalOn() && s.role !== "admin") {
    const list = await unseen(q, s);
    for (const c of list.filter((x) => x.feeling === "warning")) add(`w${c.id}`, "alarm", `${c.name}: ${c.signs.map((x) => signs[x]).join("، ")}`, `از صفحه‌ی بیمار، ${near(today(c.at), now)}`, `/clinic/patients/${c.patient_id}`);
    const asked = list.filter((x) => x.feeling === "question");
    if (asked.length === 1) add("q", "now", `سؤال ${asked[0]!.name}`, asked[0]!.body?.slice(0, 90) ?? "", `/clinic/patients/${asked[0]!.patient_id}`);
    else if (asked.length) add("q", "now", `${n(asked.length)} سؤال از صفحه‌ی بیماران`, asked.slice(0, 3).map((x) => x.name).join("، "), "/clinic/messages");
  }

  // Her own agent stands still until she answers.
  const own = await one<{ k: number; agent: string }>(q, "select count(*)::int as k, min(a.name) as agent from clinic.agent_asks x join clinic.agents a on a.id = x.agent_id where x.staff_id = $1 and x.state = 'waiting' and x.at > now() - interval '24 hours'", [s.id]);
  if (own?.k) add("own", "now", own.k === 1 ? `${own.agent} منتظر تأیید شماست` : `${n(own.k)} کار منتظر تأیید شماست`, "از دستیار هوشمند خودتان", "/clinic/settings?view=agents");

  // Something said in an old note, brought back on the day its patient comes.
  if (clinicalOn() && s.role === "doctor") for (const l of (await looseOn(q, now, mine)).slice(0, 4)) add(`l${l.id}`, "now", `${l.name}${l.clock ? `، ساعت ${faDigits(l.clock)}` : ""}: «${faDigits(l.quote)}»`, `از یادداشت ${near(today(l.at), now)}. ${l.why}`, `/clinic/patients/${l.patient_id}`, true);
  if (clinicalOn() && s.role !== "admin") {
    const quiet = await unanswered(q, mine, now);
    if (quiet.length) add("how", "soon", `${n(quiet.length)} احوال‌پرسی تلفنی`, quiet.slice(0, 3).map((x) => x.name).join("، "), "/clinic/returns");
  }

  const [fresh, msgs, due, unclosed, stock, dates, left] = await Promise.all([
    waiting(q, s),
    many<{ who: string; need: string; created_at: Date }>(q, "select who, need, created_at from clinic.messages where status = 'open' and (office is null or office = any($1)) order by created_at", [s.offices]),
    returnsDue(q, mine, now, now),
    openDays(q, s.offices, now),
    stockTrouble(q, s.offices, now),
    obligations(q, s.offices, s.role !== "assistant"),
    one<{ k: number; name: string; id: string }>(q, "select count(*)::int as k, min(name) as name, min(id::text) as id from clinic.visits where status = 'arrived' and day < $1 and office = any($2)", [now, s.offices]),
  ]);

  const forMe = msgs.filter((m) => (s.role === "doctor" ? m.need === "doctor" : m.need === "assistant"));
  if (forMe.length) {
    const oldest = near(today(forMe[0]!.created_at), now);
    add("m", today(forMe[0]!.created_at) < now ? "now" : "soon", `${n(forMe.length)} پیام بی‌پاسخ`, `قدیمی‌ترین ${oldest}: ${forMe[0]!.who}`, "/clinic/messages");
  }
  if (fresh.length) add("r", s.role === "assistant" ? "now" : "soon", `${n(fresh.length)} درخواست نوبت منتظر تماس`, fresh.slice(0, 3).map((v) => v.name).join("، "), "/clinic/calendar?view=waiting");
  // Whoever has no email hears about an earlier time from the desk.
  for (const f of (await freedTimes(q, s.offices)).slice(0, 2)) add(`f${f.id}`, "now", `${longDay(f.day)}، ساعت ${faDigits(f.clock)} خالی شد`, `${f.phone === 1 ? f.first : `${n(f.phone)} نفر`} در فهرست وقت زودتر، مطب ${offices[f.office].name}`, "/clinic/calendar?view=sooner");
  const unbooked = due.filter((r) => !r.booked);
  if (unbooked.length) add("b", unbooked.some((r) => r.due < addDays(now, -7)) ? "now" : "soon", `وقت پیگیری ${n(unbooked.length)} نفر رسیده`, unbooked.slice(0, 3).map((r) => r.name).join("، "), "/clinic/returns");
  if (left?.k) add("v", "soon", left.k === 1 ? `ویزیت ${left.name} باز مانده` : `${n(left.k)} ویزیت باز مانده`, "بیمار آمده، ولی ویزیت بسته نشده است", `/clinic/calendar?view=open`);
  for (const d of unclosed.slice(0, 2)) add(`c${d.office}${d.day}`, "soon", `حساب ${longDay(d.day)} بسته نشده`, `مطب ${offices[d.office].name}`, `/clinic/money?view=day&office=${d.office}&day=${d.day}`);

  // Expired stock is dangerous anywhere. A shortage matters where she is, or where she will be next.
  const next = officeOn(weekdayOf([1, 2, 3].map((k) => addDays(now, k)).find((d) => officeOn(weekdayOf(d))) ?? now));
  // A shelf that holds only expired boxes is one problem, not two.
  const spoiled = new Set(stock.filter((t) => t.kind === "expired").map((t) => t.product + t.office));
  for (const t of stock) {
    if (t.kind === "out" && spoiled.has(t.product + t.office)) continue;
    if (t.kind !== "expired" && t.office !== here && t.office !== next) continue;
    const where = `مطب ${offices[t.office].name}`;
    if (t.kind === "expired") add(`s${t.batch}`, "now", `${t.product} تاریخ‌گذشته در انبار است`, where, `/clinic/stock?office=${t.office}`);
    else if (t.kind === "out") add(`o${t.product}${t.office}`, "now", `${t.product} تمام شده`, where, `/clinic/stock?office=${t.office}`);
    else if (t.kind === "low") add(`l${t.product}${t.office}`, "soon", `${t.product} رو به اتمام`, `${where}، ${n(t.left)} ${t.unit} مانده`, `/clinic/stock?office=${t.office}`);
    else add(`e${t.batch}`, "soon", `${t.product} ${near(t.expires!, now)} منقضی می‌شود`, `${where}، ${n(t.left)} ${t.unit} مانده`, `/clinic/stock?office=${t.office}`);
  }
  if (isHub()) {
    const h = await hubState(q), quiet = h.at ? (Date.now() - new Date(h.at).getTime()) / 60_000 : 0;
    if (h.problem && (quiet > 20 || !h.at)) add("hub", "soon", "این رایانه با سایت هماهنگ نیست", `${h.problem} کار مطب ادامه دارد.`, "/clinic/settings?view=hub");
  }
  if (s.role !== "assistant") {
    const k = (await conflicts(q)).length;
    if (k) add("both", "soon", `${n(k)} مورد در دو جا تغییر کرده`, "ببینید کدام درست است", "/clinic/settings?view=hub");
  }
  if (s.role === "doctor" && !demo()) {
    const b = await one<{ last: Date | null; since: Date | null }>(q, "select (select max(at) from clinic.audit where action = 'backup') as last, (select min(created_at) from clinic.patients) as since"), from = b?.last ?? b?.since;
    if (from && Date.now() - from.getTime() > BACKUP_DAYS * 864e5) add("backup", "soon", b?.last ? `${n(BACKUP_DAYS)} روز است نسخه‌ی پشتیبان نگرفته‌اید` : "هنوز نسخه‌ی پشتیبان نگرفته‌اید", "یک فایل رمزشده، برای نگه‌داشتن بیرون از سایت", "/clinic/settings?view=backup");
  }
  if (mailOn() && s.role !== "admin") {
    const list = await untold(q, s.offices);
    if (list.length) add("untold", "now", list.length === 1 ? `خبر نوبت به ${list[0]!.name} نرسید` : `خبر نوبت به ${n(list.length)} نفر نرسید`, list.length === 1 ? `نوبت ${longDay(list[0]!.day)}. تماس بگیرید` : `تماس بگیرید: ${list.slice(0, 3).map((x) => x.name).join("، ")}`, "/clinic/calendar");
  }
  if (s.role !== "assistant" && mailOn()) {
    const m = await mailTrouble(q);
    if (m?.failed) add("mail", "soon", `${n(m.failed)} ایمیل نرسید`, "تنظیمات ایمیل را ببینید", "/clinic/settings?view=mail");
  }
  if (s.role !== "assistant" && !isHub() && !demo()) {
    const late = await morningTrouble(q, now), who = s.role === "admin" ? "" : " به مدیر سیستم خبر بدهید.";
    if (late === "instagram") add("morning", "soon", "اتصال اینستاگرام رو به پایان است", s.role === "admin" ? "کلیدش هفت روز است تمدید نشده. دوباره وصلش کنید" : "از مدیر سیستم بخواهید دوباره وصلش کند", "/clinic/settings?view=channels");
    else if (late) add("morning", "soon", late === "silent" ? "کارهای صبح دو روز است انجام نشده" : "ایمیل‌های امروز صبح کامل نشد", `شاید کسی خبر امروزش را نگرفته باشد.${who}`, "/clinic/settings?view=mail");
  }
  if (s.role !== "assistant") for (const o of dates) {
    if (o.due > addDays(now, 10)) break;
    add(`d${o.id}`, o.due < now ? "now" : "soon", o.label, `${o.due < now ? "سررسید گذشته، " : "سررسید "}${near(o.due, now)}${o.office ? `، مطب ${offices[o.office].name}` : ""}`, "/clinic/money?view=spent");
  }
  for (const x of await moneyNeeds(q, s, now)) add(x.key, x.tone, x.title, x.detail, x.href);
  // What the doctor asked to have changed in a text.
  if (s.role === "admin") for (const d of await asked(q)) add(`note${d.topic}`, "now", `یادداشت پزشک: ${questionOf(d.topic)?.name ?? ""}`, d.note?.slice(0, 90) ?? "", `/clinic/start?q=${d.topic}`);
  const rank = { alarm: 0, now: 1, soon: 2 };
  return out.map((x, i) => ({ x, i })).sort((a, b) => rank[a.x.tone] - rank[b.x.tone] || a.i - b.i).map((r) => r.x);
}
