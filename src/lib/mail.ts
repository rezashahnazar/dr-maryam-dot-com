/**
 * Email, one of the ways the clinic reaches people by itself. Letters are first written down, then handed to Resend.
 * A reminder is handed over as soon as the visit is confirmed, so it goes out even if nothing here is running then.
 * No letter says why someone is coming.
 */
import { type Lang } from "@/content/lang";
import { doctor, offices } from "@/content/practice";
import { doctorIn, officeIn } from "@/content/said";
import { choiceWords } from "@/content/notices";
import { many, one, transaction, type Db, type Q } from "./db";
import { demo } from "./mode";
import type { Alert } from "./staff";
import { visitFor, type V } from "./tells";

/** Never from the demo, whose patients are invented, nor from an office computer: the internet copy writes the letters. */
export const mailOn = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM) && !demo() && process.env.CLINIC_HUB !== "1";
const API = process.env.RESEND_URL || "https://api.resend.com";

/** A day and hour in Tehran as a moment. Iran keeps one offset all year. */
export const moment = (day: string, clock: string) => new Date(`${day}T${clock}:00+03:30`);

/* What each journey says is in tells.ts, and goes out through notify.ts. This file is the medium. */
export { digest, followupLetter, letters, reviewLetter, slot, soonerLetter, tellAdmins, tellAnswer, tellArrived, tellCancelled, tellDoctor, tellMessage, tellOffice, tellPlan, tellQuestion, tellTaken } from "./tells";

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
export function calendarFile(v: V) {
  const from = moment(v.day, v.clock!), to = new Date(from.getTime() + v.minutes * 60_000);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//dr-maryam.com//${v.lang.toUpperCase()}`, "BEGIN:VEVENT", `UID:${v.id}@dr-maryam.com`, `DTSTAMP:${utc(new Date())}`, `DTSTART:${utc(from)}`, `DTEND:${utc(to)}`, `SUMMARY:${v.lang === "fa" ? `نوبت ${doctor.name}` : `Visit to ${doctor.latin}`}`, `LOCATION:${`${officeIn(v.lang, v.office).address}${v.lang === "fa" ? "" : `, ${offices[v.office].nameEn}`}`.replace(/([,;])/g, "\\$1")}`, `URL:${offices[v.office].map}`, "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}
type Letter = { id: string; kind: string; lang: Lang; visit_id: string | null; email: string; subject: string; body: string; send_at: Date; tries: number; provider_id: string | null; choices: string | null };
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
      const l = await one<Letter>(c, "select id, kind, lang, visit_id, email, subject, body, send_at, tries, provider_id, choices from clinic.outbox where status = 'waiting' and send_at < $1::timestamptz + interval '29 days' and (tries = 0 or coalesce(handed_at, created_at) < now() - make_interval(mins => tries * 5)) order by send_at limit 1 for update skip locked", [now]);
      if (!l) return false;
      const v = l.kind === "confirm" && l.visit_id ? await visitFor(c, l.visit_id) : undefined;
      const res = await resend("/emails", { method: "POST", headers: { "Idempotency-Key": l.id }, body: JSON.stringify({
        from: process.env.MAIL_FROM, to: [l.email], subject: l.subject, text: l.choices ? `${l.body}\n\n${choiceWords[l.lang]}: ${l.choices}` : l.body, html: html(l.subject, l.body, l.lang, l.choices),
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
