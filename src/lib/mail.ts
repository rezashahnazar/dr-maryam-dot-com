/**
 * Email, the only way the clinic writes to anyone by itself. Letters are first written down, then handed to Resend.
 * A reminder is handed over as soon as the visit is confirmed, so it goes out even if nothing here is running then.
 * No letter says why someone is coming.
 */
import { randomUUID } from "node:crypto";
import { at, type Lang } from "@/content/lang";
import { doctor, offices, type OfficeId } from "@/content/practice";
import { doctorIn, officeIn } from "@/content/said";
import { addDays, dayIn, faDigits, longDay, shortDay, today } from "./days";
import { many, one, type Db, type Q } from "./db";
import { signs } from "@/content/signs";
import { demo } from "./mode";
import { factsOf } from "./facts";
import { call, LineDown, type Ways } from "./line";
import { note } from "./note";
import { ORIGIN } from "./origin";
import type { Alert } from "./staff";

/** Never from the demo, whose patients are invented, nor from an office computer: the internet copy writes the letters. */
export const mailOn = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM) && !demo() && process.env.CLINIC_HUB !== "1";
const API = process.env.RESEND_URL || "https://api.resend.com";

/** A day and hour in Tehran as a moment. Iran keeps one offset all year. */
export const moment = (day: string, clock: string) => new Date(`${day}T${clock}:00+03:30`);
const REMIND_AT = "18:00";

type V = { id: string; office: OfficeId; day: string; clock: string | null; minutes: number; name: string; status: string; lang: Lang; email: string | null; known: boolean };
const visitFor = (q: Q, id: string) => one<V>(q, "select v.id, v.office, v.day, v.clock, v.minutes, v.name, v.status, v.lang, coalesce(v.email, p.email) as email, p.email is not null as known from clinic.visits v left join clinic.patients p on p.id = v.patient_id where v.id = $1", [id]);

/** Every sentence of the letters about a visit, in the language it was asked for in. */
const place = (l: Lang, office: OfficeId, unit?: string) => { const o = officeIn(l, office, unit); return l === "fa" ? `${o.label}: ${o.address}\nنقشه: ${o.map}\nتلفن: ${o.phone}` : `${o.label}: ${o.address}\nMap: ${o.map}\nPhone: ${o.phone}`; };
export const slot = (l: Lang, v: { day: string; clock: string | null }) => `${dayIn.long(l, v.day)}${v.clock ? (l === "fa" ? `، ساعت ${faDigits(v.clock)}` : `, ${v.clock}`) : ""}`;
const visitWords = {
  fa: {
    change: (id: string) => `اگر نمی‌توانید بیایید، از اینجا خبر بدهید تا وقت به کس دیگری برسد:\n${ORIGIN}/visit/${id}`,
    confirm: (v: V, moved: boolean, slot: string, rest: string) => [moved ? `زمان نوبت شما تغییر کرد: ${slot}` : `نوبت شما: ${slot}`, `سلام ${v.name}،\n\nنوبت شما در مطب ${doctor.name} برای ${slot} ثبت شد.\n\n${rest}${v.known ? `\n\nنوبت‌ها و برنامه‌ی شما: ${ORIGIN}/me` : ""}`],
    remind: (v: V, slot: string, rest: string) => [`یادآوری نوبت: ${slot}`, `سلام ${v.name}،\n\nفردا، ${slot}، در مطب ${doctor.name} منتظر شما هستیم.\n\n${rest}`],
    cancel: (v: V, slot: string) => [`نوبت شما لغو شد: ${slot}`, `سلام ${v.name}،\n\nنوبت شما برای ${slot} لغو شد.\nبرای گرفتن نوبت دیگر: ${ORIGIN}/book?office=${v.office}\nتلفن مطب ${offices[v.office].name}: ${offices[v.office].phone}`],
  },
  en: {
    change: (id: string) => `If you cannot come, let us know here so the time can go to someone else:\n${ORIGIN}/en/visit/${id}`,
    confirm: (v: V, moved: boolean, slot: string, rest: string) => [moved ? `The time of your visit has changed: ${slot}` : `Your visit: ${slot}`, `Hello ${v.name},\n\nYour visit at the office of ${doctor.latin} is set for ${slot}.\n\n${rest}${v.known ? `\n\nYour visits and plan, in Persian: ${ORIGIN}/me` : ""}`],
    remind: (v: V, slot: string, rest: string) => [`Reminder of your visit: ${slot}`, `Hello ${v.name},\n\nWe expect you tomorrow, ${slot}, at the office of ${doctor.latin}.\n\n${rest}`],
    cancel: (v: V, slot: string) => [`Your visit is cancelled: ${slot}`, `Hello ${v.name},\n\nYour visit on ${slot} is cancelled.\nTo book another time: ${ORIGIN}/en/book?office=${v.office}\nPhone of the ${offices[v.office].nameEn} office: ${offices[v.office].phoneEn}`],
  },
} as const satisfies Record<Lang, unknown>;

/** Brings a visit's letters in line with the visit. Call inside the transaction that changed it. */
export async function letters(q: Q, id: string, now = new Date()) {
  if (!mailOn()) return;
  const v = await visitFor(q, id);
  if (!v) return;
  const told = await one<{ n: number }>(q, "select count(*)::int as n from clinic.outbox where visit_id = $1 and kind = 'confirm' and status in ('waiting', 'handed')", [id]);
  await q.query("update clinic.outbox set status = 'dropped' where visit_id = $1 and kind in ('confirm', 'remind') and (status = 'waiting' or (status = 'handed' and send_at > $2))", [id, now]);
  if (!v.email || v.day < today(now)) return;
  const w = visitWords[v.lang], when = slot(v.lang, v), rest = `${place(v.lang, v.office, (await factsOf(q)).unit[v.office])}\n\n${w.change(v.id)}`;
  const put = (kind: string, [subject, body]: readonly string[], at = now) => q.query("insert into clinic.outbox (kind, visit_id, email, subject, body, send_at, lang) values ($1, $2, $3, $4, $5, $6, $7)", [kind, id, v.email, subject, body, at, v.lang]);
  if (v.status === "confirmed") {
    await put("confirm", w.confirm(v, Boolean(told?.n), when, rest));
    const at = moment(addDays(v.day, -1), REMIND_AT);
    if (at.getTime() - now.getTime() > 2 * 36e5) await put("remind", w.remind(v, when, rest), at);
  } else if (v.status === "cancelled" && told?.n) await put("cancel", w.cancel(v, when));
}

/** A time opened for someone who asked to come sooner. */
export async function soonerLetter(q: Q, to: { email: string; name: string; lang: Lang | null; /** They already have a later visit. */ has: boolean }, f: { office: OfficeId; day: string; clock: string }, path: string) {
  const l = to.lang ?? "fa", o = officeIn(l, f.office), link = `${ORIGIN}${at(l, path)}`;
  const [subject, body] = l === "fa"
    ? [`یک وقت زودتر خالی شد: ${longDay(f.day)}`, `سلام ${to.name}،\n\nدر ${o.label} یک وقت خالی شد: ${slot(l, f)}.\n\nبرای گرفتن آن:\n${link}\n\nاین وقت به اولین نفری می‌رسد که آن را بگیرد.${to.has ? " تا آن را نگیرید، نوبت قبلی شما سر جایش هست." : ""}`]
    : [`An earlier time has opened: ${dayIn.long(l, f.day)}`, `Hello ${to.name},\n\nA time has opened at the ${o.label}: ${slot(l, f)}.\n\nTo take it:\n${link}\n\nIt goes to the first person who takes it.${to.has ? " Until you take it, your present visit stays as it is." : ""}`];
  await q.query("insert into clinic.outbox (kind, email, subject, body, lang) values ('sooner', $1, $2, $3, $4)", [to.email, subject, body, l]);
}

/** Asks how someone is. It names no treatment, and says at once what should not wait for an answer. */
export async function followupLetter(q: Q, f: { id: string; name: string; email: string }) {
  await q.query("insert into clinic.outbox (kind, email, subject, body) values ('followup', $1, $2, $3)", [f.email, `حالتان چطور است؟ مطب ${doctor.name}`,
    `سلام ${f.name}،\n\nمی‌خواهیم بدانیم بعد از آخرین مراجعه حالتان چطور است.\n\nبه ما بگویید:\n${ORIGIN}/how/${f.id}\n\nاگر یکی از این‌ها را دارید، منتظر جواب نمانید و همین حالا تماس بگیرید: ${Object.values(signs).join("، ")}.\nکرج: ${offices.karaj.phone}\nتهران: ${offices.tehran.phone}\nاورژانس: ۱۱۵`]);
}

export async function reviewLetter(q: Q, p: { name: string; email: string; lang: Lang }, phone: string, link: string) {
  const [subject, body] = p.lang === "fa"
    ? [`تجربه‌ی شما از مطب ${doctor.name}`, `سلام ${p.name}،\n\nاز اینکه به مطب آمدید ممنونیم. اگر دوست داشتید، تجربه‌ی خودتان را بنویسید. نظر صادقانه، خوب یا بد، به کسی که دنبال پزشک می‌گردد کمک می‌کند.\n\n${link}\n\nاگر چیزی هست که باید بدانیم، به خود مطب بگویید: ${phone}`]
    : [`Your experience at the office of ${doctor.latin}`, `Hello ${p.name},\n\nThank you for coming to the office. If you like, write about your experience. An honest review, good or bad, helps someone who is looking for a doctor.\n\n${link}\n\nIf there is something we should know, tell the office itself: ${phone}`];
  await q.query("insert into clinic.outbox (kind, email, subject, body, lang) values ('review', $1, $2, $3, $4)", [p.email, subject, body, p.lang]);
}

/* to the people who work here: no names, only that there is something to look at */
/** Everyone who is told about an office, or about warnings, each at their own proved address. */
export const alertsTo = async (q: Q, who: Alert) => (await many<{ email: string }>(q, "select email from clinic.staff where active and password is not null and email_ok is not null and $1 = any(alerts) order by created_at", [who])).map((x) => x.email);
const put = (q: Q, kind: string, to: string, subject: string, body: string) => q.query("insert into clinic.outbox (kind, email, subject, body) values ($1, $2, $3, $4)", [kind, to, subject, `${body}\n\n${ORIGIN}/clinic`]);
async function tell(q: Q, who: Alert, subject: string, body: string) {
  if (mailOn()) for (const to of await alertsTo(q, who)) await put(q, who === "doctor" ? "doctor" : "office", to, subject, body);
}
/** Whoever phones back should know beforehand that the form was filled in English. */
export const tellOffice = (q: Q, office: OfficeId, day: string, lang: Lang = "fa") => tell(q, office, `درخواست نوبت تازه، مطب ${offices[office].name}`, `یک درخواست نوبت برای ${longDay(day)} ثبت شد.${lang === "en" ? " از صفحه‌ی انگلیسی سایت آمده است." : ""}`);
export const tellCancelled = (q: Q, office: OfficeId, day: string, clock: string | null) => tell(q, office, `یک نوبت لغو شد، مطب ${offices[office].name}`, `بیمار نوبت ${longDay(day)}${clock ? ` ساعت ${faDigits(clock)}` : ""} را لغو کرد. این وقت خالی است.`);
export const tellDoctor = (q: Q) => tell(q, "doctor", "یک بیمار علامت هشدار ثبت کرد", "برنامه‌ی مطب را باز کنید. به بیمار گفته شده که همین حالا تماس بگیرد.");
/** A note from the doctor for whoever looks after the system. It is about a text on the site or in the app, never about a patient. */
export async function tellAdmins(q: Q, subject: string, body: string) {
  for (const { email } of await many<{ email: string }>(q, "select email from clinic.staff where active and role = 'admin' and password is not null and email_ok is not null")) await put(q, "office", email, subject, body);
}
/** Once each morning: how many, never who. */
export async function digest(q: Q, day = today()) {
  if (!mailOn() || (await one(q, "select 1 from clinic.outbox where kind = 'digest' and created_at > now() - interval '18 hours' limit 1"))) return;
  const rows = await many<{ office: OfficeId; today: number; fresh: number; back: number }>(q, `select o.office, (select count(*) from clinic.visits v where v.office = o.office and v.day = $1 and v.status = 'confirmed')::int as today,
      (select count(*) from clinic.visits v where v.office = o.office and v.status = 'new' and v.day >= $1)::int as fresh,
      (select count(*) from clinic.returns r where r.office = o.office and r.status = 'open' and r.due <= $1)::int as back from (values ('karaj'), ('tehran')) o(office)`, [day]);
  const line = (r: (typeof rows)[number]) => `مطب ${offices[r.office].name}: ${faDigits(r.today)} نوبت امروز، ${faDigits(r.fresh)} درخواست منتظر تماس، ${faDigits(r.back)} نفر که وقت پیگیری‌شان رسیده.`;
  const busy = rows.filter((r) => r.today + r.fresh + r.back > 0);
  // One letter each, with the offices that person hears about. All in one go, so a second call never finds half of them.
  const all: [string, string, string][] = [];
  for (const p of await many<{ email: string; alerts: Alert[] }>(q, "select email, alerts from clinic.staff where active and password is not null and email_ok is not null and alerts <> '{}' order by created_at")) {
    const mine = busy.filter((r) => p.alerts.includes("doctor") || p.alerts.includes(r.office));
    if (mine.length) all.push([p.email, `امروز در مطب${mine.length === 1 ? ` ${offices[mine[0]!.office].name}` : ""}، ${shortDay(day)}`, `${mine.map(line).join("\n")}\n\n${ORIGIN}/clinic`]);
  }
  if (all.length) await q.query("insert into clinic.outbox (kind, email, subject, body) select 'digest', * from unnest($1::text[], $2::text[], $3::text[])", [0, 1, 2].map((i) => all.map((x) => x[i])));
}

/* handing them over */
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Gmail and others keep only what is inside the body, so the direction is written on every part that holds words. */
const way = { fa: 'dir="rtl" style="direction:rtl;text-align:right;', en: 'dir="ltr" style="direction:ltr;text-align:left;' } as const;
export function html(subject: string, body: string, lang: Lang = "fa") {
  const side = `${way[lang]}margin:0 0 16px`;
  // A letter with one named link exists for that link, so it is drawn as the thing to press.
  const only = (body.match(/^[^\n]*?:\nhttps:\/\/\S+$/gm) ?? []).length === 1 && (body.match(/https:\/\//g) ?? []).length === 1;
  const link = (_: string, words: string | undefined, u: string) => `<a href="${u}" style="${only && words ? "display:inline-block;padding:9px 24px;border-radius:9px;background:#651d32;color:#fffdfb;text-decoration:none;font-weight:bold" : "color:#651d32"}">${words ?? u.replace(/^https:\/\/(www\.)?/, "")}</a>`;
  const text = escape(body).replace(/^(?:([^\n]*?):[ \n])?(https:\/\/[^\s<]+)$/gm, link).split("\n\n")
    .map((p) => (/^\d{6}$/.test(p) ? `<p ${side};font-size:30px;line-height:1.4;font-weight:bold;color:#651d32"><span dir="ltr" style="letter-spacing:6px">${p}</span></p>` : `<p ${side}">${p.replace(/\n/g, "<br>")}</p>`)).join("");
  return `<!doctype html><html lang="${lang}" dir="${lang === "fa" ? "rtl" : "ltr"}"><head><meta charset="utf-8"><title>${escape(subject)}</title></head><body dir="${lang === "fa" ? "rtl" : "ltr"}" style="margin:0;background:#fffdfb"><div ${way[lang]}max-width:520px;margin:0 auto;padding:32px 22px;font:16px/${lang === "fa" ? "2 Tahoma,Arial" : "1.65 Arial,Helvetica"},sans-serif;color:#21161a"><p ${side};margin-bottom:24px;font-weight:bold;color:#651d32">${doctorIn(lang).name}</p>${text}</div></body></html>`;
}
const utc = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
/** `at` is when the letter was written, so sending it again sends the very same letter. */
export function calendarFile(v: V, at = new Date()) {
  const from = moment(v.day, v.clock!), to = new Date(from.getTime() + v.minutes * 60_000);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//dr-maryam.com//${v.lang.toUpperCase()}`, "BEGIN:VEVENT", `UID:${v.id}@dr-maryam.com`, `DTSTAMP:${utc(at)}`, `DTSTART:${utc(from)}`, `DTEND:${utc(to)}`, `SUMMARY:${v.lang === "fa" ? `نوبت ${doctor.name}` : `Visit to ${doctor.latin}`}`, `LOCATION:${`${officeIn(v.lang, v.office).address}${v.lang === "fa" ? "" : `, ${offices[v.office].nameEn}`}`.replace(/([,;])/g, "\\$1")}`, `URL:${offices[v.office].map}`, "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}
type Letter = { id: string; kind: string; lang: Lang; visit_id: string | null; email: string; subject: string; body: string; send_at: Date; created_at: Date; tries: number };
/** Asking again is safe for whatever only reads or takes away, and for a letter that carries its own key. Anything else goes once. */
export const resend = (path: string, init: RequestInit, o: Ways = {}) => {
  const headers = { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", ...(init.headers as Record<string, string> | undefined) };
  return call("mail", `${API}${path}`, { ...init, headers }, { once: init.method === "POST" && !headers["Idempotency-Key" as keyof typeof headers], ...o });
};

/** A letter that cannot wait and must not be written down, such as one with a code in it. */
export async function sendNow(to: string, subject: string, body: string) {
  const res = await resend("/emails", { method: "POST", headers: { "Idempotency-Key": `now-${randomUUID()}` }, body: JSON.stringify({ from: process.env.MAIL_FROM, to: [to], subject, text: body, html: html(subject, body) }) }, { wait: 10_000, total: 22_000 }).catch((e: Error) => e);
  if (res instanceof Response && res.ok) return true;
  note("A letter was not taken", res instanceof Response ? res.status : res);
  return false;
}

/** Mail programs show their own button for this, and it works with one press. */
const stopHeaders = (l: Letter) => { const url = l.kind === "campaign" || l.kind === "club" ? /https:\/\/\S+\/n\/[0-9a-f-]{36}/.exec(l.body)?.[0] : undefined; return url ? { headers: { "List-Unsubscribe": `<${url.replace("/n/", "/api/news/")}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}; };

/**
 * After this a letter says nothing useful any more, or something wrong: a reminder says "tomorrow". It is then counted
 * among the ones that did not arrive, so a person can phone. Until then a mail service that is away costs nothing but time.
 */
const LATE = `case kind when 'remind' then (now() at time zone 'Asia/Tehran')::date > (send_at at time zone 'Asia/Tehran')::date
  when 'digest' then created_at < now() - interval '12 hours' when 'sooner' then created_at < now() - interval '1 day' when 'campaign' then send_at < now() - interval '2 days'
  when 'office' then created_at < now() - interval '3 days' when 'doctor' then created_at < now() - interval '3 days'
  when 'confirm' then exists (select 1 from clinic.visits v where v.id = visit_id and v.day < (now() at time zone 'Asia/Tehran')::date) when 'cancel' then exists (select 1 from clinic.visits v where v.id = visit_id and v.day < (now() at time zone 'Asia/Tehran')::date)
  else send_at < now() - interval '5 days' end`;
/** The service itself is in trouble, not this letter. Such a letter is never given up while it is still useful. */
const theirs = (status: number) => status === 408 || status === 429 || status >= 500;

/** Hands over what is waiting, and takes back reminders for visits that changed. Safe to run at any time, by several at once. */
export async function flush(db: Db, now = new Date()) {
  if (!mailOn()) return { sent: 0, failed: 0 };
  const out = { sent: 0, failed: 0 };
  for (const l of await many<{ id: string; provider_id: string }>(db, "select id, provider_id from clinic.outbox where status = 'dropped' and provider_id is not null and send_at > $1 limit 50", [now])) {
    const res = await resend(`/emails/${l.provider_id}/cancel`, { method: "POST" }, { once: false }).catch(() => null);
    if (!res) break;
    if (res.ok || res.status === 404) await db.query("update clinic.outbox set provider_id = null where id = $1", [l.id]);
  }
  await db.query(`update clinic.outbox set status = 'failed', problem = 'late' where status = 'waiting' and ${LATE}`);
  for (let i = 0; i < 40; i++) {
    // Resend takes letters for up to thirty days ahead. Later ones wait here for the daily run. A letter is held while it is
    // on its way; if this machine stops in the middle, another takes it up, and its key keeps it from arriving twice.
    const l = await one<Letter>(db, `update clinic.outbox set claimed_at = now() where id = (select id from clinic.outbox where status = 'waiting' and send_at < $1::timestamptz + interval '29 days' and (claimed_at is null or claimed_at < now() - interval '3 minutes')
      and (tries = 0 or coalesce(handed_at, created_at) < now() - make_interval(mins => least(tries * 5, 60))) order by send_at limit 1 for update skip locked) returning id, kind, lang, visit_id, email, subject, body, send_at, created_at, tries`, [now]);
    if (!l) break;
    const v = l.kind === "confirm" && l.visit_id ? await visitFor(db, l.visit_id) : undefined;
    const go = (o: Ways) => resend("/emails", { method: "POST", headers: { "Idempotency-Key": l.id }, body: JSON.stringify({
      from: process.env.MAIL_FROM, to: [l.email], subject: l.subject, text: l.body, html: html(l.subject, l.body, l.lang),
      ...(l.send_at.getTime() > now.getTime() + 60_000 ? { scheduled_at: l.send_at.toISOString() } : {}),
      ...stopHeaders(l),
      ...(v?.clock ? { attachments: [{ filename: "visit.ics", content: Buffer.from(calendarFile(v, l.created_at)).toString("base64") }] } : {}),
    }) }, o).catch((e: Error) => e);
    // A line that broke is tried again now. A service that says it is busy is left alone until the next round.
    let res = await go({ tries: 1 });
    if (res instanceof LineDown ? res.why !== "resting" : res instanceof Response && res.status >= 500) res = await go({ tries: 2, pause: 800 });
    if (res instanceof LineDown && res.why === "resting") { await db.query("update clinic.outbox set claimed_at = null where id = $1", [l.id]); break; }
    const text = res instanceof Response ? await res.text().catch(() => "") : "", body = res instanceof Response && res.ok ? (read(text) as { id?: string }) : null;
    // The same key with other words: an earlier try was taken, and only its answer was lost.
    const before = res instanceof Response && res.status === 409 && text.includes("invalid_idempotent_request");
    if (body?.id || before) {
      // A visit that changed meanwhile has dropped this letter. It stays dropped, and the next round takes it back.
      await db.query("update clinic.outbox set status = case when status = 'waiting' then 'handed' else status end, provider_id = $2, handed_at = now(), claimed_at = null, problem = null where id = $1", [l.id, body?.id ?? null]);
      out.sent++;
      continue;
    }
    const down = !(res instanceof Response) || theirs(res.status), why = res instanceof Response ? `${res.status} ${text.slice(0, 160)}` : res instanceof LineDown ? res.why : "broken";
    await db.query("update clinic.outbox set tries = tries + 1, handed_at = now(), claimed_at = null, problem = $2, status = case when status = 'waiting' and tries >= 4 and not $3 then 'failed' else status end where id = $1", [l.id, why, down]);
    note("A letter was not taken", res instanceof Response ? res.status : res);
    out.failed++;
    // The next letter would fare no better.
    if (down) break;
  }
  return out;
}
const read = (text: string): unknown => { try { return JSON.parse(text) ?? {}; } catch { return {}; } };
/** What became of a letter after it was taken: an address that does not exist, or someone who called it unwanted. */
export async function bounced(q: Q, id: string, unwanted = false) {
  const l = await one<{ email: string }>(q, "update clinic.outbox set status = case when $2 then status else 'failed' end, problem = $3 where provider_id = $1 returning email", [id, unwanted, unwanted ? "unwanted" : "bounced"]);
  if (l && unwanted) await q.query("update clinic.patients set news = false, news_at = now(), updated_at = now() where email = $1 and news", [l.email]);
}
export const mailTrouble = (q: Q) => one<{ failed: number; waiting: number; last: string | null }>(q, "select count(*) filter (where status = 'failed')::int as failed, count(*) filter (where status = 'waiting' and send_at < now())::int as waiting, (select problem from clinic.outbox where problem is not null order by created_at desc limit 1) as last from clinic.outbox where created_at > now() - interval '14 days'");
/** The same in words, with what helps. What the service itself wrote is for the log. */
export const troubleSaid = (why: string) => (/^(?:slow|busy|broken|resting|408|429|5\d\d)/.test(why) ? "سرویس ایمیل جواب نمی‌دهد. ایمیل‌ها می‌مانند و خودشان دوباره فرستاده می‌شوند."
  : /^40[13]/.test(why) ? "سرویس ایمیل اجازه‌ی فرستادن نمی‌دهد. به مدیر سیستم خبر بدهید." : why === "late" ? "دیر شد و دیگر فرستاده نشد. اگر برای بیمار بود، تماس بگیرید."
  : why === "bounced" ? "یک نشانی ایمیل وجود ندارد یا پر است. آن را از صاحبش بپرسید." : why === "unwanted" ? "یک نفر ایمیل مطب را ناخواسته دانست. دیگر خبری برایش نمی‌رود." : "سرویس ایمیل یکی از نشانی‌ها را نپذیرفت.");
/** Visits ahead whose patient was not told what became of them. Someone who missed only the reminder knows already. */
export const untold = (q: Q, offices: readonly OfficeId[]) => many<{ id: string; name: string; day: string }>(q, `select distinct on (v.id) v.id, v.name, v.day from clinic.outbox o join clinic.visits v on v.id = o.visit_id where o.status = 'failed' and o.created_at > now() - interval '7 days' and v.office = any($1) and v.day >= (now() at time zone 'Asia/Tehran')::date
  and ((o.kind = 'confirm' and v.status = 'confirmed') or (o.kind = 'cancel' and v.status = 'cancelled')) and not exists (select 1 from clinic.outbox x where x.visit_id = v.id and x.created_at >= o.created_at and x.status in ('waiting', 'handed') and x.kind in ('confirm', 'cancel')) order by v.id, v.day limit 20`, [offices]);
/** Everything that is waiting, however much. */
const shared = globalThis as unknown as { clinicFlush?: { now: Promise<void>; again: boolean } };
export function flushAll(db: Db): Promise<void> {
  const round = async () => { for (let i = 0; i < 25; i++) { const r = await flush(db); if (r.sent + r.failed < 40) return; } };
  // One at a time here. Whoever comes meanwhile asks for one more round, and waits for it.
  if (shared.clinicFlush) { shared.clinicFlush.again = true; return shared.clinicFlush.now; }
  const mine = (shared.clinicFlush = { again: false, now: Promise.resolve() });
  mine.now = (async () => { try { do { mine.again = false; await round(); } while (mine.again); } finally { shared.clinicFlush = undefined; } })();
  return mine.now;
}
