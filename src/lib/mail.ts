/**
 * Email, the only way the clinic writes to anyone by itself. Letters are first written down, then handed to Resend.
 * A reminder is handed over as soon as the visit is confirmed, so it goes out even if nothing here is running then.
 * No letter says why someone is coming.
 */
import { doctor, offices, type OfficeId } from "@/content/practice";
import { addDays, faDigits, longDay, shortDay, today } from "./days";
import { many, one, transaction, type Db, type Q } from "./db";
import { signs } from "@/content/signs";
import { demo } from "./mode";
import { ORIGIN } from "./origin";
import type { Alert } from "./staff";

/** Never from the demo, whose patients are invented, nor from an office computer: the internet copy writes the letters. */
export const mailOn = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM) && !demo() && process.env.CLINIC_HUB !== "1";
const API = process.env.RESEND_URL || "https://api.resend.com";

/** A day and hour in Tehran as a moment. Iran keeps one offset all year. */
export const moment = (day: string, clock: string) => new Date(`${day}T${clock}:00+03:30`);
const REMIND_AT = "18:00";

type V = { id: string; office: OfficeId; day: string; clock: string | null; minutes: number; name: string; status: string; email: string | null; known: boolean };
const visitFor = (q: Q, id: string) => one<V>(q, "select v.id, v.office, v.day, v.clock, v.minutes, v.name, v.status, coalesce(v.email, p.email) as email, p.email is not null as known from clinic.visits v left join clinic.patients p on p.id = v.patient_id where v.id = $1", [id]);

const place = (o: OfficeId) => `مطب ${offices[o].name}: ${offices[o].address}\nنقشه: ${offices[o].map}\nتلفن: ${offices[o].phone}`;
const slot = (v: V) => `${longDay(v.day)}${v.clock ? `، ساعت ${faDigits(v.clock)}` : ""}`;
const change = (v: V) => `اگر نمی‌توانید بیایید، از اینجا خبر بدهید تا وقت به کس دیگری برسد:\n${ORIGIN}/visit/${v.id}`;

/** Brings a visit's letters in line with the visit. Call inside the transaction that changed it. */
export async function letters(q: Q, id: string, now = new Date()) {
  if (!mailOn()) return;
  const v = await visitFor(q, id);
  if (!v) return;
  const told = await one<{ n: number }>(q, "select count(*)::int as n from clinic.outbox where visit_id = $1 and kind = 'confirm' and status in ('waiting', 'handed')", [id]);
  await q.query("update clinic.outbox set status = 'dropped' where visit_id = $1 and kind in ('confirm', 'remind') and (status = 'waiting' or (status = 'handed' and send_at > $2))", [id, now]);
  if (!v.email || v.day < today(now)) return;
  const put = (kind: string, subject: string, body: string, at = now) => q.query("insert into clinic.outbox (kind, visit_id, email, subject, body, send_at) values ($1, $2, $3, $4, $5, $6)", [kind, id, v.email, subject, body, at]);
  if (v.status === "confirmed") {
    await put("confirm", told?.n ? `زمان نوبت شما تغییر کرد: ${slot(v)}` : `نوبت شما: ${slot(v)}`, `سلام ${v.name}،\n\nنوبت شما در مطب ${doctor.name} برای ${slot(v)} ثبت شد.\n\n${place(v.office)}\n\n${change(v)}${v.known ? `\n\nنوبت‌ها و برنامه‌ی شما: ${ORIGIN}/me` : ""}`);
    const at = moment(addDays(v.day, -1), REMIND_AT);
    if (at.getTime() - now.getTime() > 2 * 36e5) await put("remind", `یادآوری نوبت: ${slot(v)}`, `سلام ${v.name}،\n\nفردا، ${slot(v)}، در مطب ${doctor.name} منتظر شما هستیم.\n\n${place(v.office)}\n\n${change(v)}`, at);
  } else if (v.status === "cancelled" && told?.n) await put("cancel", `نوبت شما لغو شد: ${slot(v)}`, `سلام ${v.name}،\n\nنوبت شما برای ${slot(v)} لغو شد.\nبرای گرفتن نوبت دیگر: ${ORIGIN}/book?office=${v.office}\nتلفن مطب ${offices[v.office].name}: ${offices[v.office].phone}`);
}

/** Asks how someone is. It names no treatment, and says at once what should not wait for an answer. */
export async function followupLetter(q: Q, f: { id: string; name: string; email: string }) {
  await q.query("insert into clinic.outbox (kind, email, subject, body) values ('followup', $1, $2, $3)", [f.email, `حالتان چطور است؟ مطب ${doctor.name}`,
    `سلام ${f.name}،\n\nمی‌خواهیم بدانیم بعد از آخرین مراجعه حالتان چطور است.\n\nبه ما بگویید:\n${ORIGIN}/how/${f.id}\n\nاگر یکی از این‌ها را دارید، منتظر جواب نمانید و همین حالا تماس بگیرید: ${Object.values(signs).join("، ")}.\nکرج: ${offices.karaj.phone}\nتهران: ${offices.tehran.phone}\nاورژانس: ۱۱۵`]);
}

export async function reviewLetter(q: Q, p: { name: string; email: string }, phone: string, link: string) {
  await q.query("insert into clinic.outbox (kind, email, subject, body) values ('review', $1, $2, $3)", [p.email, `تجربه‌ی شما از مطب ${doctor.name}`,
    `سلام ${p.name}،\n\nاز اینکه به مطب آمدید ممنونیم. اگر دوست داشتید، تجربه‌ی خودتان را بنویسید. نظر صادقانه، خوب یا بد، به کسی که دنبال پزشک می‌گردد کمک می‌کند.\n\n${link}\n\nاگر چیزی هست که باید بدانیم، به خود مطب بگویید: ${phone}`]);
}

/* to the people who work here: no names, only that there is something to look at */
/** Everyone who is told about an office, or about warnings, each at their own proved address. */
export const alertsTo = async (q: Q, who: Alert) => (await many<{ email: string }>(q, "select email from clinic.staff where active and password is not null and email_ok is not null and $1 = any(alerts) order by created_at", [who])).map((x) => x.email);
const put = (q: Q, kind: string, to: string, subject: string, body: string) => q.query("insert into clinic.outbox (kind, email, subject, body) values ($1, $2, $3, $4)", [kind, to, subject, `${body}\n\n${ORIGIN}/clinic`]);
async function tell(q: Q, who: Alert, subject: string, body: string) {
  if (mailOn()) for (const to of await alertsTo(q, who)) await put(q, who === "doctor" ? "doctor" : "office", to, subject, body);
}
export const tellOffice = (q: Q, office: OfficeId, day: string) => tell(q, office, `درخواست نوبت تازه، مطب ${offices[office].name}`, `یک درخواست نوبت برای ${longDay(day)} ثبت شد.`);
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
  // One letter each, with the offices that person hears about.
  for (const p of await many<{ email: string; alerts: Alert[] }>(q, "select email, alerts from clinic.staff where active and password is not null and email_ok is not null and alerts <> '{}' order by created_at")) {
    const mine = busy.filter((r) => p.alerts.includes("doctor") || p.alerts.includes(r.office));
    if (mine.length) await put(q, "digest", p.email, `امروز در مطب${mine.length === 1 ? ` ${offices[mine[0]!.office].name}` : ""}، ${shortDay(day)}`, mine.map(line).join("\n"));
  }
}

/* handing them over */
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Gmail and others keep only what is inside the body, so the direction is written on every part that holds words. */
const RTL = 'dir="rtl" style="direction:rtl;text-align:right;margin:0 0 16px';
export function html(subject: string, body: string) {
  // A letter with one named link exists for that link, so it is drawn as the thing to press.
  const only = (body.match(/^[^\n]*?:\nhttps:\/\/\S+$/gm) ?? []).length === 1 && (body.match(/https:\/\//g) ?? []).length === 1;
  const link = (_: string, words: string | undefined, u: string) => `<a href="${u}" style="${only && words ? "display:inline-block;padding:9px 24px;border-radius:9px;background:#651d32;color:#fffdfc;text-decoration:none;font-weight:bold" : "color:#651d32"}">${words ?? u.replace(/^https:\/\/(www\.)?/, "")}</a>`;
  const text = escape(body).replace(/^(?:([^\n]*?):[ \n])?(https:\/\/[^\s<]+)$/gm, link).split("\n\n")
    .map((p) => (/^\d{6}$/.test(p) ? `<p ${RTL};font-size:30px;line-height:1.4;font-weight:bold;color:#651d32"><span dir="ltr" style="letter-spacing:6px">${p}</span></p>` : `<p ${RTL}">${p.replace(/\n/g, "<br>")}</p>`)).join("");
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${escape(subject)}</title></head><body dir="rtl" style="margin:0;background:#fffdfc"><div dir="rtl" style="direction:rtl;text-align:right;max-width:520px;margin:0 auto;padding:32px 22px;font:16px/2 Tahoma,Arial,sans-serif;color:#2b1018"><p ${RTL};margin-bottom:24px;font-weight:bold;color:#651d32">${doctor.name}</p>${text}</div></body></html>`;
}
const utc = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
export function calendarFile(v: V) {
  const from = moment(v.day, v.clock!), to = new Date(from.getTime() + v.minutes * 60_000);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//dr-maryam.com//FA", "BEGIN:VEVENT", `UID:${v.id}@dr-maryam.com`, `DTSTAMP:${utc(new Date())}`, `DTSTART:${utc(from)}`, `DTEND:${utc(to)}`, `SUMMARY:نوبت ${doctor.name}`, `LOCATION:${offices[v.office].address.replace(/([,;])/g, "\\$1")}`, `URL:${offices[v.office].map}`, "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}
type Letter = { id: string; kind: string; visit_id: string | null; email: string; subject: string; body: string; send_at: Date; tries: number; provider_id: string | null };
export const resend = (path: string, init: RequestInit) => fetch(`${API}${path}`, { ...init, headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", ...init.headers }, signal: AbortSignal.timeout(15_000) });

/** A letter that cannot wait and must not be written down, such as one with a code in it. */
export async function sendNow(to: string, subject: string, body: string) {
  const res = await resend("/emails", { method: "POST", body: JSON.stringify({ from: process.env.MAIL_FROM, to: [to], subject, text: body, html: html(subject, body) }) }).catch((e: Error) => e);
  if (res instanceof Response && res.ok) return true;
  console.error("A letter was not taken", res instanceof Response ? res.status : res.message);
  return false;
}

/** Mail programs show their own button for this, and it works with one press. */
const stopHeaders = (l: Letter) => { const url = l.kind === "campaign" || l.kind === "club" ? /https:\/\/\S+\/n\/[0-9a-f-]{36}/.exec(l.body)?.[0] : undefined; return url ? { headers: { "List-Unsubscribe": `<${url.replace("/n/", "/api/news/")}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}; };

/** Hands over what is waiting, and takes back reminders for visits that changed. Safe to run at any time, by several at once. */
export async function flush(db: Db, now = new Date()) {
  if (!mailOn()) return { sent: 0, failed: 0 };
  const out = { sent: 0, failed: 0 };
  for (const l of await many<{ id: string; provider_id: string }>(db, "select id, provider_id from clinic.outbox where status = 'dropped' and provider_id is not null and send_at > $1 limit 50", [now])) {
    const res = await resend(`/emails/${l.provider_id}/cancel`, { method: "POST" }).catch(() => null);
    if (res?.ok || res?.status === 404) await db.query("update clinic.outbox set provider_id = null where id = $1", [l.id]);
  }
  for (let i = 0; i < 40; i++) {
    const more = await transaction(db, async (c) => {
      // Resend takes letters for up to thirty days ahead. Later ones wait here for the daily run.
      const l = await one<Letter>(c, "select id, kind, visit_id, email, subject, body, send_at, tries, provider_id from clinic.outbox where status = 'waiting' and send_at < $1::timestamptz + interval '29 days' and (tries = 0 or coalesce(handed_at, created_at) < now() - make_interval(mins => tries * 5)) order by send_at limit 1 for update skip locked", [now]);
      if (!l) return false;
      const v = l.kind === "confirm" && l.visit_id ? await visitFor(c, l.visit_id) : undefined;
      const res = await resend("/emails", { method: "POST", headers: { "Idempotency-Key": l.id }, body: JSON.stringify({
        from: process.env.MAIL_FROM, to: [l.email], subject: l.subject, text: l.body, html: html(l.subject, l.body),
        ...(l.send_at.getTime() > now.getTime() + 60_000 ? { scheduled_at: l.send_at.toISOString() } : {}),
        ...stopHeaders(l),
        ...(v?.clock ? { attachments: [{ filename: "visit.ics", content: Buffer.from(calendarFile(v)).toString("base64") }] } : {}),
      }) }).catch((e: Error) => e);
      const body = res instanceof Response && res.ok ? ((await res.json().catch(() => ({}))) as { id?: string }) : null;
      if (body?.id) { await c.query("update clinic.outbox set status = 'handed', provider_id = $2, handed_at = now(), problem = null where id = $1", [l.id, body.id]); out.sent++; }
      else {
        const why = res instanceof Response ? `${res.status} ${(await res.text().catch(() => "")).slice(0, 160)}` : res.message;
        await c.query("update clinic.outbox set tries = tries + 1, handed_at = now(), problem = $2, status = case when tries >= 4 then 'failed' else 'waiting' end where id = $1", [l.id, why]);
        console.error("A letter was not taken", why.slice(0, 80));
        out.failed++;
      }
      return true;
    });
    if (!more) break;
  }
  return out;
}
export const mailTrouble = (q: Q) => one<{ failed: number; waiting: number; last: string | null }>(q, "select count(*) filter (where status = 'failed')::int as failed, count(*) filter (where status = 'waiting' and send_at < now())::int as waiting, (select problem from clinic.outbox where problem is not null order by created_at desc limit 1) as last from clinic.outbox where created_at > now() - interval '14 days'");
/** Everything that is waiting, however much. */
export async function flushAll(db: Db) { for (let i = 0; i < 25; i++) { const r = await flush(db); if (r.sent + r.failed < 40) return; } }
