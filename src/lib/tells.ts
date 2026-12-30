/**
 * What each journey tells. Every function here gathers the facts and names the event; who hears it, when and in which
 * words is not decided here. They carry the names they had while letters were the only way, and mail.ts still offers them.
 */
import { randomUUID } from "node:crypto";
import { at, type Lang } from "@/content/lang";
import { eventNames, type EventKind } from "@/content/money";
import { reasons, type EventId } from "@/content/notices";
import { offices, type OfficeId } from "@/content/practice";
import { officeIn } from "@/content/said";
import { signs } from "@/content/signs";
import { courseOf } from "./course";
import { addDays, dayIn, faDigits, longDay, shortDay, today } from "./days";
import { isId, many, one, type Q } from "./db";
import { factsOf } from "./facts";
import { moment } from "./mail";
import { notify, practiceOf, settle, viaOf, type Told } from "./notify";
import { ORIGIN } from "./origin";
import { Refused } from "./refused";
import { sha, type Alert } from "./staff";

const REMIND_AT = "18:00";
export type V = { id: string; office: OfficeId; day: string; clock: string | null; minutes: number; name: string; status: string; lang: Lang; email: string | null; known: boolean; patient_id: string | null };
export const visitFor = (q: Q, id: string) => one<V>(q, "select v.id, v.office, v.day, v.clock, v.minutes, v.name, v.status, v.lang, v.patient_id, coalesce(v.email, p.email) as email, p.email is not null as known from clinic.visits v left join clinic.patients p on p.id = v.patient_id where v.id = $1", [id]);

const place = (l: Lang, office: OfficeId, unit?: string) => { const o = officeIn(l, office, unit); return l === "fa" ? `${o.label}: ${o.address}\nنقشه: ${o.map}\nتلفن: ${o.phone}` : `${o.label}: ${o.address}\nMap: ${o.map}\nPhone: ${o.phone}`; };
export const slot = (l: Lang, v: { day: string; clock: string | null }) => `${dayIn.long(l, v.day)}${v.clock ? (l === "fa" ? `، ساعت ${faDigits(v.clock)}` : `, ${v.clock}`) : ""}`;
const about = (id: string) => `visit:${id}` as const;
/** Until the visit begins; after that nobody needs to hear of it. */
const start = (v: { day: string; clock: string | null }) => moment(v.day, v.clock ?? "23:59");

/** Brings what a patient was told in line with their visit. Call inside the transaction that changed it. */
export async function letters(q: Q, id: string, now = new Date(), byThemselves = false) {
  const v = await visitFor(q, id);
  if (!v) return;
  const ours: EventId[] = ["visit.confirmed", "visit.moved"], same = `${id} ${v.office} ${v.day} ${v.clock} ${v.email ? sha(v.email).slice(0, 8) : ""}`.trim();
  // The outbox also knows letters from before there were notices.
  const told = (await one<{ n: number }>(q, "select (select count(*) from clinic.outbox where visit_id = $1 and kind = 'confirm' and status in ('waiting', 'handed'))::int + (select count(*) from clinic.notices n where n.about = $2 and n.event = any($3) and n.settled_at is null and exists (select 1 from clinic.notice_sends s where s.notice_id = n.id and s.state not in ('skipped', 'dropped')))::int as n", [id, about(id), ours]))!.n;
  // Pressed again, or sent again by the office computer: they know this already.
  if (v.status === "confirmed" && (await one(q, "select 1 from clinic.notices n where n.about = $1 and n.event = any($2) and n.settled_at is null and n.key like '%' || $3 and exists (select 1 from clinic.notice_sends s where s.notice_id = n.id and s.state not in ('skipped', 'dropped')) limit 1", [about(id), ours, same]))) return;
  await settle(q, about(id), v.status === "cancelled" ? "cancelled" : "moved", [...ours, "visit.remind", "visit.cancelled"]);
  await q.query("update clinic.outbox set status = 'dropped' where visit_id = $1 and kind in ('confirm', 'remind') and (status = 'waiting' or (status = 'handed' and send_at > $2))", [id, now]);
  if (v.day < today(now)) return;
  const o = officeIn(v.lang, v.office), en = v.lang === "en", when = slot(v.lang, v), to = { patient: v.patient_id, visit: id, email: v.email, name: v.name, lang: v.lang }, common = { to, about: about(id), key: same, not: byThemselves ? "self" : undefined };
  const facts = { when, office: o.label, place: place(v.lang, v.office, (await factsOf(q)).unit[v.office]), link: `${ORIGIN}${at(v.lang, `/visit/${id}`)}`, page: v.known ? (en ? `Your visits and plan, in Persian: ${ORIGIN}/me` : `نوبت‌ها و برنامه‌ی شما: ${ORIGIN}/me`) : "" };
  const href = at(v.lang, `/visit/${id}`);
  if (v.status === "confirmed") {
    await notify(q, told ? "visit.moved" : "visit.confirmed", { ...common, facts, href, until: start(v) }, now);
    const eve = moment(addDays(v.day, -1), REMIND_AT);
    if (eve.getTime() - now.getTime() > 2 * 36e5) await notify(q, "visit.remind", { ...common, facts, href, at: eve, until: start(v), not: undefined }, now);
  } else if (v.status === "cancelled" && told) await notify(q, "visit.cancelled", { ...common, facts: { when, office: o.label, link: `${ORIGIN}${at(v.lang, `/book?office=${v.office}`)}`, phone: en ? `Phone of the ${offices[v.office].nameEn} office: ${offices[v.office].phoneEn}` : `تلفن مطب ${offices[v.office].name}: ${offices[v.office].phone}` }, href, until: start(v) }, now);
}

/** A time opened for someone who asked to come sooner. True when it could reach them. */
export async function soonerLetter(q: Q, to: { email: string | null; name: string; lang: Lang | null; /** They already have a later visit. */ has: boolean; patient?: string | null; visit?: string | null }, f: { office: OfficeId; day: string; clock: string }, path: string) {
  const l = to.lang ?? "fa", time = /time=([0-9a-f-]{36})/.exec(path)?.[1];
  const r = await notify(q, "visit.sooner", {
    to: { patient: to.patient, visit: to.visit, email: to.email, name: to.name, lang: l }, about: time ? `freed:${time}` : undefined, key: path, href: at(l, path), until: moment(f.day, f.clock),
    facts: { office: officeIn(l, f.office).label, when: slot(l, f), day: dayIn.long(l, f.day), link: `${ORIGIN}${at(l, path)}`, note: to.has ? (l === "fa" ? "تا آن را نگیرید، نوبت قبلی شما سر جایش هست." : "Until you take it, your present visit stays as it is.") : "" },
  });
  return r.went > 0;
}

/** Asks how someone is. It names no treatment, and says at once what should not wait for an answer. */
export async function followupLetter(q: Q, f: { id: string; name: string; email: string | null }) {
  const p = isId(f.id) ? await one<{ patient_id: string }>(q, "select patient_id from clinic.followups where id = $1", [f.id]) : undefined;
  return (await notify(q, "care.how", { to: { patient: p?.patient_id, email: f.email, name: f.name }, about: `followup:${f.id}`, href: `/how/${f.id}`, facts: { link: `${ORIGIN}/how/${f.id}`, signs: Object.values(signs).join("، "), phones: `کرج: ${offices.karaj.phone}\nتهران: ${offices.tehran.phone}` } })).went > 0;
}
export const reviewLetter = async (q: Q, p: { id?: string; name: string; email: string; lang: Lang }, phone: string, link: string) =>
  (await notify(q, "care.review", { to: { patient: p.id, email: p.email, name: p.name, lang: p.lang }, facts: { link, phone } })).went > 0;

/* to the people who work here: no names, only that there is something to look at */
/** Whoever phones back should know beforehand that the form was filled in English. */
export const tellOffice = (q: Q, office: OfficeId, day: string, lang: Lang = "fa", visit?: string) =>
  notify(q, "visit.asked", { office, ...(visit && { about: about(visit), key: `${visit} ${day}`, href: `/clinic/calendar?view=waiting#v-${visit}` }), until: moment(day, "23:59"), facts: { day: longDay(day), office: offices[office].name, note: lang === "en" ? "از صفحه‌ی انگلیسی سایت آمده است." : "" } });
const hour = (day: string, clock: string | null) => `${longDay(day)}${clock ? ` ساعت ${faDigits(clock)}` : ""}`;
export const tellCancelled = (q: Q, office: OfficeId, day: string, clock: string | null, visit?: string) =>
  notify(q, "visit.given_up", { office, ...(visit && { about: `left:${visit}`, key: `${visit} ${day}` }), href: `/clinic/calendar?day=${day}`, facts: { when: hour(day, clock), office: offices[office].name } });
/** A visit that was already settled moved forward by itself. Nobody has to phone. */
export const tellTaken = (q: Q, office: OfficeId, day: string, clock: string, visit: string) =>
  notify(q, "visit.took", { office, about: `left:${visit}`, key: `${visit} ${day} ${clock}`, href: `/clinic/calendar?day=${day}`, facts: { when: hour(day, clock), office: offices[office].name } });
/** `from` says which message or report it is, so that it can be opened, and so that nobody is called for one already seen. */
export const tellDoctor = (q: Q, from?: { about: `${string}:${string}`; office?: OfficeId | null; href?: string }) => notify(q, "warning", { about: from?.about, office: from?.office ?? null, ...(from?.href && { href: from.href }) });
/** A note from the doctor for whoever looks after the system. It is about a text on the site or in the app, never about a patient. */
export const tellAdmins = (q: Q, subject: string, body: string) => notify(q, "doctor.note", { key: sha(`${today()} ${subject} ${body}`).slice(0, 24), words: { title: subject, letter: { subject, body } } });

/** Once each morning: how many, never who. */
export async function digest(q: Q, day = today()) {
  const rows = await many<{ office: OfficeId; today: number; fresh: number; back: number }>(q, `select o.office, (select count(*) from clinic.visits v where v.office = o.office and v.day = $1 and v.status = 'confirmed')::int as today,
      (select count(*) from clinic.visits v where v.office = o.office and v.status = 'new' and v.day >= $1)::int as fresh,
      (select count(*) from clinic.returns r where r.office = o.office and r.status = 'open' and r.due <= $1)::int as back from (values ('karaj'), ('tehran')) o(office)`, [day]);
  const line = (r: (typeof rows)[number]) => `مطب ${offices[r.office].name}: ${faDigits(r.today)} نوبت امروز، ${faDigits(r.fresh)} درخواست منتظر تماس، ${faDigits(r.back)} نفر که وقت پیگیری‌شان رسیده.`;
  const busy = rows.filter((r) => r.today + r.fresh + r.back > 0);
  // One letter each, with the offices that person hears about.
  for (const p of await many<{ id: string; alerts: Alert[] }>(q, "select id, alerts from clinic.staff where active and password is not null and email_ok is not null and alerts <> '{}' order by created_at")) {
    const mine = busy.filter((r) => p.alerts.includes("doctor") || p.alerts.includes(r.office));
    if (mine.length) await notify(q, "summary", { staff: p.id, key: day, words: { title: "خلاصه‌ی امروز", letter: { subject: `امروز در مطب${mine.length === 1 ? ` ${offices[mine[0]!.office].name}` : ""}، ${shortDay(day)}`, body: mine.map(line).join("\n") } } });
  }
}

/* what was not told before */
const channel: Record<string, string> = { instagram: "اینستاگرام", telegram: "تلگرام", bale: "بله", whatsapp: "واتساپ", email: "ایمیل", phone: "تلفن", page: "صفحه‌ی خود بیمار" };
/** A message that waits for a person. Asked again after it was handed on, so the next one hears and the first no longer does. */
export async function tellMessage(q: Q, id: string, by?: string) {
  const m = await one<{ need: string; channel: string; office: OfficeId | null; status: string }>(q, "select need, channel, office, status from clinic.messages where id = $1", [id]);
  if (m?.status !== "open") return;
  const doctors = m.need === "doctor";
  await notify(q, doctors ? "message.doctor" : "message.new", { office: m.office, about: `message:${id}`, not: by, facts: { from: channel[m.channel] ?? "پیام‌رسان" } });
}
export const tellQuestion = (q: Q, checkin: string, office: OfficeId, patient: string) => notify(q, "page.question", { office, about: `checkin:${checkin}`, href: `/clinic/patients/${patient}` });
export async function tellPlan(q: Q, plan: string, patient: string) {
  await notify(q, "plan.ready", { to: { patient }, about: `plan:${plan}`, href: "/me#plan", facts: { link: `${ORIGIN}/me#plan` } });
  await tellLimits(q, plan, patient);
}
/**
 * When a time limit in the plan is over, once for each moment, read by the same fixed rules as the page itself. All of it is
 * written down at the signature, so nobody has to look for it later, and a plan that ends or is replaced takes it back.
 */
async function tellLimits(q: Q, plan: string, patient: string) {
  // Off at first. While it is off nothing is kept, so switching it on speaks for the plans signed from then on.
  if (!viaOf(await practiceOf(q), "plan.limit").length) return;
  const p = await one<{ body: string; signed_at: Date }>(q, "select body, signed_at from clinic.plans where id = $1 and ended_at is null", [plan]);
  const ends = new Set((p ? courseOf(p.body, p.signed_at) : []).flatMap((l) => (l.limit && l.limit.end > Date.now() ? [l.limit.end] : [])));
  for (const end of [...ends].sort((a, b) => a - b).slice(0, 12)) await notify(q, "plan.limit", { to: { patient }, about: `plan:${plan}`, key: `${plan} ${end}`, at: new Date(end) });
}
export const tellAnswer = (q: Q, checkin: string, patient: string) => notify(q, "page.answered", { to: { patient }, about: `answer:${checkin}`, href: "/me#told", facts: { link: `${ORIGIN}/me#told` } });

/** Rows that came from the other copy tell whoever works at this one, in one burst after hours apart. What is answered or long gone rings nobody. */
export async function tellArrived(q: Q, came: readonly { t: string; k: string }[]) {
  const ids = (t: string) => came.filter((r) => r.t === t && isId(r.k)).map((r) => r.k), young = "> now() - interval '3 days'";
  if (ids("visits").length) for (const v of await many<{ id: string; office: OfficeId; day: string; lang: Lang }>(q, `select id, office, day, lang from clinic.visits where id = any($1) and status = 'new' and day >= $2 and created_at ${young} order by created_at limit 40`, [ids("visits"), today()])) await tellOffice(q, v.office, v.day, v.lang, v.id);
  if (ids("messages").length) for (const m of await many<{ id: string }>(q, `select id from clinic.messages where id = any($1) and status = 'open' and created_at ${young} order by created_at limit 40`, [ids("messages")])) await tellMessage(q, m.id);
  if (ids("plans").length) for (const p of await many<{ id: string; patient_id: string }>(q, `select id, patient_id from clinic.plans where id = any($1) and ended_at is null and signed_at ${young} order by signed_at limit 40`, [ids("plans")])) await tellPlan(q, p.id, p.patient_id);
  for (const id of ids("money_asks")) await tellApproval(q, id);
  for (const id of ids("money_events")) await tellMoney(q, id);
  if (ids("checkins").length) for (const k of await many<{ id: string; patient_id: string; office: OfficeId; feeling: string }>(q, `select k.id, k.patient_id, k.feeling, p.office from clinic.checkins k join clinic.patients p on p.id = k.patient_id where k.id = any($1) and k.seen_at is null and k.feeling <> 'fine' and k.at ${young} order by k.at limit 40`, [ids("checkins")])) {
    if (k.feeling === "warning") await tellDoctor(q, { about: `checkin:${k.id}`, office: k.office, href: `/clinic/patients/${k.patient_id}` }); else await tellQuestion(q, k.id, k.office, k.patient_id);
  }
}

/* money */
const toman = (n: number) => `${Math.abs(n).toLocaleString("fa-IR")} تومان`;
/** Something unusual in the books, once, to the doctor, unless she did it herself. Called where it is written down (books.ts), and where it arrives from the other copy. */
export async function tellMoney(q: Q, id: string) {
  const e = await one<{ kind: EventKind; office: OfficeId | null; toman: number | null; link: string; staff_id: string | null; seen: boolean; old: boolean }>(q, "select kind, office, toman, link, staff_id, seen_at is not null as seen, at < now() - interval '3 days' as old from clinic.money_events where id = $1", [id]);
  if (!e) return;
  if (e.seen) return void (await settle(q, `money:${id}`, "handled"));
  if (!e.old) await notify(q, "money.unusual", { about: `money:${id}`, office: e.office, not: e.staff_id ?? undefined, href: e.link, facts: { what: [eventNames[e.kind], e.toman ? toman(e.toman) : "", e.office ? `مطب ${offices[e.office].name}` : ""].filter(Boolean).join("، ") } });
}
const asked = { discount: "تخفیف", refund: "برگشت پول", expense: "هزینه" } as const;
/** While it waits, the doctor hears of it. Her answer ends that, and goes to whoever asked. */
export async function tellApproval(q: Q, id: string) {
  const a = await one<{ kind: keyof typeof asked; office: OfficeId; patient_id: string | null; toman: number; state: string; staff_id: string; name: string; old: boolean }>(q, "select a.kind, a.office, a.patient_id, a.toman, a.state, a.staff_id, s.name, coalesce(a.closed_at, a.at) < now() - interval '3 days' as old from clinic.money_asks a join clinic.staff s on s.id = a.staff_id where a.id = $1", [id]);
  if (!a) return;
  if (a.state === "waiting") return void (await notify(q, "money.ask", { about: `approval:${id}`, office: a.office, not: a.staff_id, facts: { what: asked[a.kind], toman: toman(a.toman), from: a.name } }));
  await settle(q, `approval:${id}`, "answered");
  if (!a.old && (a.state === "yes" || a.state === "no")) await notify(q, "money.answered", { staff: a.staff_id, key: `${id} ${a.state}`, ...(a.patient_id && { href: `/clinic/patients/${a.patient_id}` }), facts: { what: `${asked[a.kind]} ${toman(a.toman)}: ${a.state === "yes" ? "تأیید شد" : "تأیید نشد"}` } });
}
/** A letter someone pressed for has to say so when it did not go. Call inside the transaction, so that nothing of it stays. */
const byMail = (t: Told) => { const why = t.not?.email; if (t.failed || !t.people || why) throw new Refused(why ? `ایمیل نرفت: ${reasons[why]}.` : "ایمیل نرفت. دوباره امتحان کنید."); };
export async function tellReceipt(q: Q, r: { id: string; patient: string; email: string; name: string; total: number; day: string; no: string }, url: string, days: number, names: boolean) {
  // Pressed again, it is sent again, and the one before it no longer matters.
  await settle(q, `receipt:${r.id}`, "over");
  byMail(await notify(q, "money.receipt", { to: { patient: r.patient, email: r.email, name: r.name }, about: `receipt:${r.id}`, href: `/me/receipt/${r.id}${names ? "?names=1" : ""}`, facts: { toman: toman(r.total), day: shortDay(r.day), no: r.no, link: url, for: faDigits(days) } }));
}
/** The words were written by a person, who read them before they went. */
export async function tellOwed(q: Q, patient: string, body: string) {
  const title = "یادآوری از مطب";
  byMail(await notify(q, "money.reminder", { to: { patient }, key: `owed ${randomUUID()}`, words: { title, line: "مانده‌ی حسابتان در همین صفحه است.", letter: { subject: title, body } } }));
}
