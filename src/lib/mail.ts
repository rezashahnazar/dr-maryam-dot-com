/**
 * Email, one of the ways the clinic reaches people by itself. Letters are first written down, then handed to Resend.
 * A reminder is handed over as soon as the visit is confirmed, so it goes out even if nothing here is running then.
 * No letter says why someone is coming.
 */
import { randomUUID } from "node:crypto";
import { type Lang } from "@/content/lang";
import { doctor, offices, type OfficeId } from "@/content/practice";
import { doctorIn, officeIn } from "@/content/said";
import { choiceWords } from "@/content/notices";
import { many, one, type Db, type Q } from "./db";
import { call, LineDown, type Ways } from "./line";
import { demo } from "./mode";
import { note } from "./note";
import type { Alert } from "./staff";
import { visitFor, type V } from "./tells";

/** Never from the demo, whose patients are invented, nor from an office computer: the internet copy writes the letters. */
export const mailOn = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM) && !demo() && process.env.CLINIC_HUB !== "1";
const API = process.env.RESEND_URL || "https://api.resend.com";

/** A day and hour in Tehran as a moment. Iran keeps one offset all year. */
export const moment = (day: string, clock: string) => new Date(`${day}T${clock}:00+03:30`);

/* What each journey says is in tells.ts, and goes out through notify.ts. This file is the medium. */
export { digest, followupLetter, letters, reviewLetter, slot, soonerLetter, tellAdmins, tellAnswer, tellApproval, tellArrived, tellCancelled, tellDoctor, tellMessage, tellMoney, tellOffice, tellOwed, tellPlan, tellQuestion, tellReceipt, tellTaken } from "./tells";

/* to the people who work here: no names, only that there is something to look at */
/** Everyone who is told about an office, or about warnings, each at their own proved address. */
export const alertsTo = async (q: Q, who: Alert) => (await many<{ email: string }>(q, "select email from clinic.staff where active and password is not null and email_ok is not null and $1 = any(alerts) order by created_at", [who])).map((x) => x.email);

/* handing them over */
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Gmail and others keep only what is inside the body, so the direction is written on every part that holds words. */
const way = { fa: 'dir="rtl" style="direction:rtl;text-align:right;', en: 'dir="ltr" style="direction:ltr;text-align:left;' } as const;
export function html(subject: string, body: string, lang: Lang = "fa", choices?: string | null) {
  const side = `${way[lang]}margin:0 0 16px`;
  // A letter with one named link exists for that link, so it is drawn as the thing to press.
  const only = (body.match(/^[^\n]*?:\nhttps:\/\/\S+$/gm) ?? []).length === 1 && (body.match(/https:\/\//g) ?? []).length === 1;
  const link = (_: string, words: string | undefined, u: string) => `<a href="${u}" style="${only && words ? "display:inline-block;padding:9px 24px;border-radius:9px;background:#651d32;color:#fffdfb;text-decoration:none;font-weight:bold" : "color:#651d32"}">${words ?? u.replace(/^https:\/\/(www\.)?/, "")}</a>`;
  const text = escape(body).replace(/^(?:([^\n]*?):[ \n])?(https:\/\/[^\s<]+)$/gm, link).split("\n\n")
    .map((p) => (/^\d{6}$/.test(p) ? `<p ${side};font-size:30px;line-height:1.4;font-weight:bold;color:#651d32"><span dir="ltr" style="letter-spacing:6px">${p}</span></p>` : `<p ${side}">${p.replace(/\n/g, "<br>")}</p>`)).join("") + (choices ? `<p ${way[lang]}margin:28px 0 0;font-size:13px"><a href="${choices}" style="color:#695e61">${choiceWords[lang]}</a></p>` : "");
  return `<!doctype html><html lang="${lang}" dir="${lang === "fa" ? "rtl" : "ltr"}"><head><meta charset="utf-8"><title>${escape(subject)}</title></head><body dir="${lang === "fa" ? "rtl" : "ltr"}" style="margin:0;background:#fffdfb"><div ${way[lang]}max-width:520px;margin:0 auto;padding:32px 22px;font:16px/${lang === "fa" ? "2 Tahoma,Arial" : "1.65 Arial,Helvetica"},sans-serif;color:#21161a"><p ${side};margin-bottom:24px;font-weight:bold;color:#651d32">${doctorIn(lang).name}</p>${text}</div></body></html>`;
}
const utc = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
/** `at` is when the letter was written, so sending it again sends the very same letter. */
export function calendarFile(v: V, at = new Date()) {
  const from = moment(v.day, v.clock!), to = new Date(from.getTime() + v.minutes * 60_000);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//dr-maryam.com//${v.lang.toUpperCase()}`, "BEGIN:VEVENT", `UID:${v.id}@dr-maryam.com`, `DTSTAMP:${utc(at)}`, `DTSTART:${utc(from)}`, `DTEND:${utc(to)}`, `SUMMARY:${v.lang === "fa" ? `نوبت ${doctor.name}` : `Visit to ${doctor.latin}`}`, `LOCATION:${`${officeIn(v.lang, v.office).address}${v.lang === "fa" ? "" : `, ${offices[v.office].nameEn}`}`.replace(/([,;])/g, "\\$1")}`, `URL:${offices[v.office].map}`, "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}
type Letter = { id: string; kind: string; lang: Lang; visit_id: string | null; email: string; subject: string; body: string; send_at: Date; created_at: Date; tries: number; choices: string | null };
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
const stopHeaders = (l: Letter) => { const url = l.kind === "campaign" || l.kind === "club" || l.kind === "topic" ? /https:\/\/\S+\/(?:n|follow)\/[0-9a-f-]{36}/.exec(l.body)?.[0] : undefined; return url ? { headers: { "List-Unsubscribe": `<${url.replace(/\/(?:n|follow)\//, "/api/news/")}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}; };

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
      and (tries = 0 or coalesce(handed_at, created_at) < now() - make_interval(mins => least(tries * 5, 60))) order by send_at limit 1 for update skip locked) returning id, kind, lang, visit_id, email, subject, body, send_at, created_at, tries, choices`, [now]);
    if (!l) break;
    const v = l.kind === "confirm" && l.visit_id ? await visitFor(db, l.visit_id) : undefined;
    const go = (o: Ways) => resend("/emails", { method: "POST", headers: { "Idempotency-Key": l.id }, body: JSON.stringify({
      from: process.env.MAIL_FROM, to: [l.email], subject: l.subject, text: l.choices ? `${l.body}\n\n${choiceWords[l.lang]}: ${l.choices}` : l.body, html: html(l.subject, l.body, l.lang, l.choices),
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
