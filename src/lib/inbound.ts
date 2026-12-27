/**
 * Messages that arrive by themselves from Instagram, Telegram and Bale, and replies that go back the same way.
 * A message that describes a warning sign is answered at once with the fixed words, and goes to the doctor.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { doctorOnly } from "./access";
import { sortMessage } from "./ai";
import { one, type Db, type Q } from "./db";
import { flush, tellDoctor } from "./mail";
import { clinicalOn, demo } from "./mode";
import { ORIGIN } from "./origin";
import { Refused } from "./refused";
import { log, sha, type Staff } from "./staff";
import { alarmIn, alarmText } from "./warning";

export type Direct = "instagram" | "telegram" | "bale";
export const isDirect = (c: string): c is Direct => c === "instagram" || c === "telegram" || c === "bale";
const env = {
  telegram: () => ({ token: process.env.TELEGRAM_BOT_TOKEN, api: process.env.TELEGRAM_API || "https://api.telegram.org" }),
  bale: () => ({ token: process.env.BALE_BOT_TOKEN, api: process.env.BALE_API || "https://tapi.bale.ai" }),
};
const graph = () => process.env.INSTAGRAM_API || "https://graph.instagram.com/v24.0";
export const connected = (c: Direct) => (c === "instagram" ? Boolean(process.env.INSTAGRAM_TOKEN && process.env.INSTAGRAM_APP_SECRET) : Boolean(env[c]().token));

/* who is calling */
const mac = (key: string, what: string) => createHmac("sha256", key).update(what).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
/** The last part of the address each messenger calls. Nobody can guess it without the bot's own token. */
export const hookKey = (c: "telegram" | "bale") => mac(env[c]().token ?? "", "clinic-hook").slice(0, 40);
export const hookUrl = (c: Direct) => `${ORIGIN}/api/inbox/${c}${c === "instagram" ? "" : `/${hookKey(c)}`}`;
/** What to type as "Verify token" in Meta's settings. */
export const verifyToken = () => mac(process.env.INSTAGRAM_APP_SECRET ?? "", "clinic-verify").slice(0, 32);
export const isVerify = (given: string | null) => connected("instagram") && same(given ?? "", verifyToken());
export const isHook = (c: "telegram" | "bale", given: string) => connected(c) && same(given, hookKey(c));
export const isMeta = (raw: string, signature: string | null) => connected("instagram") && same(signature ?? "", `sha256=${mac(process.env.INSTAGRAM_APP_SECRET!, raw)}`);

/* Instagram's token lasts sixty days. The daily run renews it, and the new one is kept in the database. */
type Kept = { token: string; from: string; at: string };
const keptToken = async (q: Q) => {
  const k = (await one<{ value: Kept }>(q, "select value from clinic.settings where key = 'instagram'"))?.value;
  // A new token in the environment wins over one renewed from the old.
  return k && k.from === sha(process.env.INSTAGRAM_TOKEN ?? "") ? k : null;
};
const igToken = async (q: Q) => (await keptToken(q))?.token ?? process.env.INSTAGRAM_TOKEN!;
export async function renewInstagram(q: Q, now = new Date()) {
  if (!connected("instagram")) return;
  const k = await keptToken(q);
  if (k && now.getTime() - new Date(k.at).getTime() < 7 * 864e5) return;
  const res = await fetch(`${new URL(graph()).origin}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(k?.token ?? process.env.INSTAGRAM_TOKEN!)}`, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
  const body = res?.ok ? ((await res.json().catch(() => null)) as { access_token?: string } | null) : null;
  if (!body?.access_token) return void console.error("Instagram's token was not renewed", res?.status ?? "no answer");
  await q.query("insert into clinic.settings (key, value) values ('instagram', $1) on conflict (key) do update set value = excluded.value, at = now()", [JSON.stringify({ token: body.access_token, from: sha(process.env.INSTAGRAM_TOKEN!), at: now.toISOString() } satisfies Kept)]);
}

/* sending */
async function post(url: string, body: object, token?: string) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) }).catch(() => null);
  const out = (await res?.json().catch(() => null)) as { ok?: boolean; error?: { message?: string }; description?: string } | null;
  if (res?.ok && out && out.ok !== false) return null;
  // The address holds the bot's token, so only the answer is written to the log.
  const why = out?.error?.message ?? out?.description ?? `${res?.status ?? "no answer"}`;
  console.error("A message was not taken", why.slice(0, 120));
  return why;
}
/** Null when it went, otherwise the reason. */
export async function sendTo(q: Q, c: Direct, thread: string, text: string): Promise<string | null> {
  if (demo()) return null;
  if (!connected(c)) return "not connected";
  // Instagram takes a thousand bytes at a time, the others four thousand characters.
  for (const part of split(text, c === "instagram" ? 450 : 4000)) {
    const why = c === "instagram" ? await post(`${graph()}/me/messages`, { recipient: { id: thread }, message: { text: part } }, await igToken(q)) : await post(`${env[c]().api}/bot${env[c]().token}/sendMessage`, { chat_id: thread, text: part });
    if (why) return why;
  }
  return null;
}
export function split(text: string, max: number) {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const cut = Math.max(rest.lastIndexOf("\n", max), rest.lastIndexOf(" ", max));
    out.push(rest.slice(0, cut > max / 2 ? cut : max).trim());
    rest = rest.slice(cut > max / 2 ? cut : max).trim();
  }
  return rest ? [...out, rest] : out;
}

/* arriving */
type Incoming = { id: string; thread: string; who: string; text: string };
const HIDDEN = "متن این پیام اینجا نگه داشته نمی‌شود. آن را در خود پیام‌رسان بخوانید.";
/** Saves a message once, however many times it is delivered, and answers a warning sign at once. */
export async function receive(db: Db, c: Direct, m: Incoming) {
  const alarm = alarmIn(m.text);
  const row = await one<{ id: string }>(db, "insert into clinic.messages (channel, who, body, need, thread, external_id, patient_id) values ($1, $2, $3, $4, $5, $6, (select patient_id from clinic.messages where channel = $1 and thread = $5 and patient_id is not null order by created_at desc limit 1)) on conflict (channel, external_id) where external_id is not null do nothing returning id",
    [c, m.who.slice(0, 80) || "ناشناس", (clinicalOn() ? m.text.trim() || "پیام بدون متن (عکس، صدا یا فیلم)" : HIDDEN).slice(0, 2000), alarm ? "doctor" : "assistant", m.thread, m.id]);
  if (!row) return false;
  if (alarm) {
    // One fixed answer an hour is enough for one person.
    const told = await one(db, "select 1 from clinic.messages where channel = $1 and thread = $2 and delivered_at > now() - interval '1 hour' limit 1", [c, m.thread]);
    if (!told && !(await sendTo(db, c, m.thread, alarmText(alarm)))) await db.query("update clinic.messages set delivered_at = now() where id = $1", [row.id]);
    await tellDoctor(db);
    await flush(db);
  } else await sortMessage(db, row.id, clinicalOn() ? undefined : m.text).catch((e: Error) => console.error("A message was not sorted", e.message));
  return true;
}
type BotUpdate = { message?: { message_id: number; chat?: { id: number | string; type?: string }; from?: { first_name?: string; last_name?: string; username?: string; is_bot?: boolean }; text?: string; caption?: string } };
const HELLO = `سلام. پیام شما به مطب دکتر مریم حاجی‌بابایی می‌رسد و دستیار مطب جواب می‌دهد.\nرزرو نوبت: ${ORIGIN}/book\nنام خانوادگی کامل و شماره‌ی کارت را اینجا ننویسید.`;
export async function fromBot(db: Db, c: "telegram" | "bale", u: BotUpdate) {
  const m = u.message;
  if (!m?.chat || m.from?.is_bot || (m.chat.type && m.chat.type !== "private")) return;
  const text = m.text ?? m.caption ?? "", thread = String(m.chat.id);
  if (/^\/start\b/.test(text)) return void (await sendTo(db, c, thread, HELLO));
  await receive(db, c, { id: `${thread}:${m.message_id}`, thread, who: [m.from?.first_name, m.from?.last_name].filter(Boolean).join(" ") || m.from?.username || "ناشناس", text });
}
type MetaEvent = { object?: string; entry?: { messaging?: { sender?: { id?: string }; recipient?: { id?: string }; message?: { mid?: string; text?: string; is_echo?: boolean; is_deleted?: boolean; attachments?: unknown[] } }[] }[] };
export async function fromInstagram(db: Db, e: MetaEvent) {
  if (e.object !== "instagram") return;
  for (const x of (e.entry ?? []).flatMap((n) => n.messaging ?? [])) {
    const m = x.message;
    if (!m?.mid || !x.sender?.id) continue;
    if (m.is_deleted) { await db.query("update clinic.messages set body = 'فرستنده این پیام را پاک کرد.' where channel = 'instagram' and external_id = $1", [m.mid]); continue; }
    if (m.is_echo) {
      // Someone answered from the phone. The task closes here too. The guide's own fixed answer does not count.
      if (x.recipient?.id && m.text && !/^با این علامت|^متأسفم که/.test(m.text)) await db.query("update clinic.messages set status = 'done', closed_at = now(), reply = coalesce(reply, 'در خود اینستاگرام پاسخ داده شد.') where channel = 'instagram' and thread = $1 and status = 'open'", [x.recipient.id]);
      continue;
    }
    if (!m.text && !m.attachments?.length) continue;
    await receive(db, "instagram", { id: m.mid, thread: x.sender.id, who: await nameOf(db, x.sender.id), text: m.text ?? "" });
  }
}
async function nameOf(db: Db, id: string) {
  const known = await one<{ who: string }>(db, "select who from clinic.messages where channel = 'instagram' and thread = $1 and who <> 'ناشناس' order by created_at desc limit 1", [id]);
  if (known) return known.who;
  const res = await fetch(`${graph()}/${encodeURIComponent(id)}?fields=name,username`, { headers: { Authorization: `Bearer ${await igToken(db)}` }, signal: AbortSignal.timeout(8_000) }).catch(() => null);
  const p = res?.ok ? ((await res.json().catch(() => null)) as { name?: string; username?: string } | null) : null;
  return p?.username ? `${p.name ? `${p.name}، ` : ""}${p.username}@` : p?.name ?? "ناشناس";
}

/* connecting */
export async function connect(db: Db, s: Staff, c: string) {
  if (s.role === "assistant") doctorOnly(s);
  if (!isDirect(c) || !connected(c)) throw new Refused("اول توکن را در تنظیمات ورسل بگذارید و دوباره منتشر کنید.");
  const why = c === "instagram"
    ? await post(`${graph()}/me/subscribed_apps`, { subscribed_fields: "messages" }, await igToken(db))
    : await post(`${env[c]().api}/bot${env[c]().token}/setWebhook`, { url: hookUrl(c), ...(c === "telegram" ? { allowed_updates: ["message"] } : {}) });
  if (why) throw new Refused(`وصل نشد: ${why.slice(0, 160)}`);
  await db.query("insert into clinic.settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value, at = now()", [`hook.${c}`, JSON.stringify({ url: hookUrl(c) })]);
  await log(db, s.id, "inbox.connect", { detail: { channel: c } });
}
export const isConnected = async (q: Q, c: Direct) => connected(c) && (await one<{ value: { url: string } }>(q, "select value from clinic.settings where key = $1", [`hook.${c}`]))?.value.url === hookUrl(c);
