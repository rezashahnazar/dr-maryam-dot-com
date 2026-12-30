/**
 * Messages that arrive by themselves from Instagram, WhatsApp, Telegram, Bale and email, and replies that go back the same way.
 * A message that describes a warning sign is answered at once with the fixed words, and goes to the doctor. Where the
 * doctor has opened the guide on a channel, a general question the site already answers is answered from there.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { doctorOnly } from "./access";
import { may, sortMessage } from "./ai";
import { many, one, transaction, type Db, type Q } from "./db";
import { faDigits } from "./days";
import { askGuide, guideOn, roomToday } from "./guide";
import { call, type Ways } from "./line";
import { bounced, mailOn, tellDoctor, tellMessage } from "./mail";
import { answerLetter, byMachine, enclosures, fetchLetter, forged, forUs, isResend, nameIn, openMailbox, ownWords, recentLetters, sender, vouched, widenMailbox, type Hook } from "./mailbox";
import { clinicalOn, demo } from "./mode";
import { note } from "./note";
import { deliver, mailEvent } from "./notify";
import { ORIGIN } from "./origin";
import { Refused } from "./refused";
import { log, sha, type Staff } from "./staff";
import { TELL, worry, worryText } from "./second";
import { alarmIn, alarmText } from "./warning";

export const directs = ["instagram", "whatsapp", "telegram", "bale", "email"] as const;
export type Direct = (typeof directs)[number];
type Meta = "instagram" | "whatsapp";
type Bot = "telegram" | "bale";
const isBot = (c: Direct): c is Bot => c === "telegram" || c === "bale";
const isMetaChannel = (c: Direct): c is Meta => c === "instagram" || c === "whatsapp";
export const isDirect = (c: string): c is Direct => (directs as readonly string[]).includes(c);
const env = {
  telegram: () => ({ token: process.env.TELEGRAM_BOT_TOKEN, api: process.env.TELEGRAM_API || "https://api.telegram.org" }),
  bale: () => ({ token: process.env.BALE_BOT_TOKEN, api: process.env.BALE_API || "https://tapi.bale.ai" }),
};
const graph = () => process.env.INSTAGRAM_API || "https://graph.instagram.com/v24.0";
const whatsapp = () => process.env.WHATSAPP_API || "https://graph.facebook.com/v24.0";
const secretOf = (c: Meta) => (c === "instagram" ? process.env.INSTAGRAM_APP_SECRET : process.env.WHATSAPP_APP_SECRET);
export const connected = (c: Direct) => (c === "instagram" ? Boolean(process.env.INSTAGRAM_TOKEN && secretOf(c)) : c === "whatsapp" ? Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID && process.env.WHATSAPP_ACCOUNT_ID && secretOf(c)) : c === "email" ? mailOn() : Boolean(env[c]().token));

/* who is calling */
const mac = (key: string, what: string) => createHmac("sha256", key).update(what).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
/** The last part of the address each messenger calls. Nobody can guess it without the bot's own token. */
export const hookKey = (c: "telegram" | "bale") => mac(env[c]().token ?? "", "clinic-hook").slice(0, 40);
export const hookUrl = (c: Direct) => `${ORIGIN}/api/inbox/${c}${isBot(c) ? `/${hookKey(c)}` : ""}`;
/** What to type as "Verify token" in Meta's settings. */
export const verifyToken = (c: Meta = "instagram") => mac(secretOf(c) ?? "", "clinic-verify").slice(0, 32);
export const isVerify = (c: Meta, given: string | null) => connected(c) && same(given ?? "", verifyToken(c));
export const isHook = (c: "telegram" | "bale", given: string) => connected(c) && same(given, hookKey(c));
export const isMeta = (c: Meta, raw: string, signature: string | null) => connected(c) && same(signature ?? "", `sha256=${mac(secretOf(c)!, raw)}`);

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
  const res = await call("instagram", `${new URL(graph()).origin}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(k?.token ?? process.env.INSTAGRAM_TOKEN!)}`);
  const body = res.ok ? ((await res.json().catch(() => null)) as { access_token?: string } | null) : null;
  if (!body?.access_token) throw new Error("Instagram did not renew its token");
  await q.query("insert into clinic.settings (key, value) values ('instagram', $1) on conflict (key) do update set value = excluded.value, at = now()", [JSON.stringify({ token: body.access_token, from: sha(process.env.INSTAGRAM_TOKEN!), at: now.toISOString() } satisfies Kept)]);
}

/* sending */
/** Null when it was taken, otherwise why not, in a word or two of the other side's. A message has no key against being sent twice, so it goes once. */
async function post(service: Direct, url: string, body: object, token?: string, o: Ways = { once: true }) {
  const res = await call(service, url, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }, o).catch((e: Error) => e);
  const out = res instanceof Response ? ((await res.json().catch(() => null)) as { ok?: boolean; error?: { message?: string }; description?: string } | null) : null;
  if (res instanceof Response && res.ok && out && out.ok !== false) return null;
  // Neither the address, which holds the bot's key, nor what the other side wrote goes to the log.
  note(`A message was not taken by ${service}`, res instanceof Response ? res.status : res);
  return res instanceof Response ? `${res.status} ${out?.error?.message ?? out?.description ?? ""}`.trim() : "slow";
}
/** Why a messenger or the mail service did not take an answer, as the desk needs to know it. */
export const refusedSaid = (why: string) => (/^(?:slow|408|429|5\d\d)/.test(why) ? "جواب نداد"
  : /window|24.?h|outside|re-?engage/i.test(why) ? "از آخرین پیام این شخص زیاد گذشته است و پیام‌رسان دیگر اجازه نمی‌دهد" : /block|deactivat|chat not found|not a contact|opted/i.test(why) ? "این شخص پیام‌های مطب را بسته است یا دیگر آنجا نیست"
  : /^40[13]|not connected/.test(why) ? "اتصال این پیام‌رسان قطع است. به مدیر سیستم خبر بدهید" : "پذیرفته نشد");
/** Null when it went, otherwise the reason. */
export async function sendTo(q: Q, c: Direct, thread: string, text: string, auto = false): Promise<string | null> {
  if (demo()) return null;
  if (!connected(c)) return "not connected";
  if (c === "email") return answerLetter(q, thread, text, auto);
  // Instagram takes a thousand bytes at a time, the others four thousand characters.
  for (const part of split(text, c === "instagram" ? 450 : 4000)) {
    const why = c === "instagram" ? await post(c, `${graph()}/me/messages`, { recipient: { id: thread }, message: { text: part } }, await igToken(q))
      : c === "whatsapp" ? await post(c, `${whatsapp()}/${process.env.WHATSAPP_PHONE_ID}/messages`, { messaging_product: "whatsapp", to: thread, type: "text", text: { body: part } }, process.env.WHATSAPP_TOKEN)
      : await post(c, `${env[c]().api}/bot${env[c]().token}/sendMessage`, { chat_id: thread, text: part });
    if (why) return why;
  }
  return null;
}
/** One picture with its words, or the words alone, on a channel of hers. Null when it is there; "slow" when nobody knows. */
export async function sendPost(c: "telegram" | "bale", chat: string, words: string, picture: Buffer | null): Promise<string | null> {
  if (demo()) return null;
  if (!connected(c)) return "not connected";
  if (!picture) return post(c, `${env[c]().api}/bot${env[c]().token}/sendMessage`, { chat_id: chat, text: words });
  const f = new FormData();
  f.set("chat_id", chat); f.set("caption", words); f.set("photo", new Blob([new Uint8Array(picture)], { type: "image/jpeg" }), "picture.jpg");
  const res = await call(c, `${env[c]().api}/bot${env[c]().token}/sendPhoto`, { method: "POST", body: f }, { once: true, wait: 30_000, total: 45_000 }).catch((e: Error) => e);
  const out = res instanceof Response ? ((await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null) : null;
  if (res instanceof Response && res.ok && out && out.ok !== false) return null;
  note(`A post was not taken by ${c}`, res instanceof Response ? res.status : res);
  return res instanceof Response ? `${res.status} ${out?.description ?? ""}`.trim() : "slow";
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
/** `patient` is given where the sender is known, or is known to be uncertain. `quiet` means nothing is answered by itself. */
type Incoming = { id: string; thread: string; who: string; text: string; patient?: string | null; quiet?: boolean; note?: string };
const HIDDEN = "متن این پیام اینجا نگه داشته نمی‌شود. آن را در خود پیام‌رسان بخوانید.", HIDDEN_LETTER = "متن این ایمیل اینجا نگه داشته نمی‌شود.";
/** Saves a message once, however many times it is delivered, and answers a warning sign at once. */
export async function receive(db: Db, c: Direct, m: Incoming) {
  // The fixed words first. Only when they are silent does the second reader look.
  const words = alarmIn(m.text), second = !words && (await may(db, "triage")) ? await worry(m.text, m.who) : null;
  const alarm = Boolean(words || second), warned = words ? alarmText(words) : second && second.sure >= TELL ? worryText(second) : null, said = m.text.trim() || (m.note ? "" : "پیام بدون متن (عکس، صدا یا فیلم)");
  const patient = m.patient !== undefined ? m.patient : (await one<{ patient_id: string }>(db, "select patient_id from clinic.messages where channel = $1 and thread = $2 and patient_id is not null order by created_at desc limit 1", [c, m.thread]))?.patient_id ?? null;
  // The message and the word to the doctor are written together, so neither is ever there without the other.
  const row = await transaction(db, async (q) => {
    const r = await one<{ id: string }>(q, "insert into clinic.messages (channel, who, body, need, thread, external_id, patient_id) values ($1, $2, $3, $4, $5, $6, $7) on conflict (channel, external_id) where external_id is not null do nothing returning id",
      [c, m.who.slice(0, 80) || "ناشناس", [clinicalOn() ? said.slice(0, 1900) : c === "email" ? HIDDEN_LETTER : HIDDEN, m.note].filter(Boolean).join("\n"), alarm ? "doctor" : "assistant", m.thread, m.id, patient]);
    if (r && alarm) await tellDoctor(q, { about: `message:${r.id}`, href: "/clinic/messages" });
    return r;
  });
  if (alarm) {
    // The other side calls again when it did not hear from us. If we stopped before the warning went out, it goes now.
    const id = row?.id ?? (await one<{ id: string }>(db, "select id from clinic.messages where channel = $1 and external_id = $2 and status = 'open' and created_at > now() - interval '1 hour'", [c, m.id]))?.id;
    if (id && warned && !m.quiet) await warn(db, c, m.thread, id, warned);
  } else if (row && !(await guided(db, c, m, row.id))) {
    await sortMessage(db, row.id, clinicalOn() ? undefined : m.text).catch((e) => note("A message was not sorted", e));
    // After sorting, because that may hand it up to the doctor.
    await tellMessage(db, row.id);
  }
  if (row) await deliver(db);
  return Boolean(row);
}
/** One fixed answer an hour is enough for one person. What someone from the office wrote does not count as one. */
async function warn(db: Db, c: Direct, thread: string, id: string, words: string) {
  if (await one(db, "select 1 from clinic.messages where channel = $1 and thread = $2 and reply is null and delivered_at > now() - interval '1 hour' limit 1", [c, thread])) return;
  if (!(await one(db, "update clinic.messages set claimed_at = now() where id = $1 and delivered_at is null and (claimed_at is null or claimed_at < now() - interval '1 minute') returning id", [id]))) return;
  const why = await sendTo(db, c, thread, words, true);
  await db.query(why ? "update clinic.messages set claimed_at = null where id = $1" : "update clinic.messages set delivered_at = now(), claimed_at = null where id = $1", [id]);
}
/** Answers one person at most this often in a day. After that, someone from the office does. */
const AUTO_A_DAY = 3;
const TO_PERSON = `پاسخ خودکار، از روی سایت. اگر جوابتان نبود، همین‌جا بنویسید «دستیار» تا از مطب جواب بگیرید.`;
/** True when the guide answered. Someone already waiting for a person, or asking for one, is never answered by it. */
async function guided(db: Db, c: Direct, m: Incoming, id: string) {
  // A letter is always answered by a person.
  if (c === "email" || m.text.trim().length < 6 || /دستیار|منشی|با (?:خود )?(?:دکتر|پزشک|مطب)|آدم|انسان|تلفنی/.test(m.text) || !(await guideOn(db, c))) return false;
  const before = await one<{ open: number; auto: number }>(db, "select count(*) filter (where status = 'open' and id <> $3)::int as open, count(*) filter (where auto and created_at > now() - interval '1 day')::int as auto from clinic.messages where channel = $1 and thread = $2", [c, m.thread, id]);
  if (before!.open || before!.auto >= AUTO_A_DAY || !(await roomToday(db))) return false;
  const a = await askGuide(db, "patients", m.text).catch(() => null);
  if (a?.kind !== "answer" || !a.page) return false;
  if (await sendTo(db, c, m.thread, `${a.text}\n\n${a.page.title}: ${ORIGIN}${a.page.href}\n\n${TO_PERSON}`)) return false;
  await db.query("update clinic.messages set status = 'done', auto = true, reply = $2, delivered_at = now(), closed_at = now() where id = $1", [id, clinicalOn() ? a.text : "پاسخ فرستاده شد."]);
  return true;
}
type BotUpdate = { message?: { message_id: number; chat?: { id: number | string; type?: string }; from?: { first_name?: string; last_name?: string; username?: string; is_bot?: boolean }; text?: string; caption?: string } };
const HELLO = `سلام. پیام شما به مطب دکتر مریم حاجی‌بابایی می‌رسد و دستیار مطب جواب می‌دهد.\nرزرو نوبت: ${ORIGIN}/book\nنام خانوادگی کامل و شماره‌ی کارت را اینجا ننویسید.`;
export async function fromBot(db: Db, c: Bot, u: BotUpdate) {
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
      // Someone answered from the phone. The task closes here too. What the guide itself has just said does not count.
      const own = x.recipient?.id && (await one(db, "select 1 from clinic.messages where channel = 'instagram' and thread = $1 and auto and delivered_at > now() - interval '3 minutes' limit 1", [x.recipient.id]));
      if (x.recipient?.id && !own && m.text && !/^با این علامت|^متأسفم که/.test(m.text)) await db.query("update clinic.messages set status = 'done', closed_at = now(), reply = coalesce(reply, 'در خود اینستاگرام پاسخ داده شد.') where channel = 'instagram' and thread = $1 and status = 'open'", [x.recipient.id]);
      continue;
    }
    if (!m.text && !m.attachments?.length) continue;
    await receive(db, "instagram", { id: m.mid, thread: x.sender.id, who: await nameOf(db, x.sender.id), text: m.text ?? "" });
  }
}
async function nameOf(db: Db, id: string) {
  const known = await one<{ who: string }>(db, "select who from clinic.messages where channel = 'instagram' and thread = $1 and who <> 'ناشناس' order by created_at desc limit 1", [id]);
  if (known) return known.who;
  const res = await call("instagram", `${graph()}/${encodeURIComponent(id)}?fields=name,username`, { headers: { Authorization: `Bearer ${await igToken(db)}` } }, { wait: 6_000, tries: 1 }).catch(() => null);
  const p = res?.ok ? ((await res.json().catch(() => null)) as { name?: string; username?: string } | null) : null;
  return p?.username ? `${p.name ? `${p.name}، ` : ""}${p.username}@` : p?.name ?? "ناشناس";
}

type WhatsappEvent = { object?: string; entry?: { changes?: { field?: string; value?: { metadata?: { phone_number_id?: string }; contacts?: { wa_id?: string; profile?: { name?: string } }[]; messages?: { id?: string; from?: string; type?: string; text?: { body?: string }; button?: { text?: string }; image?: { caption?: string }; video?: { caption?: string } }[] } }[] }[] };
export async function fromWhatsapp(db: Db, e: WhatsappEvent) {
  if (e.object !== "whatsapp_business_account") return;
  for (const v of (e.entry ?? []).flatMap((n) => n.changes ?? []).map((x) => x.value)) {
    if (!v?.messages || (v.metadata?.phone_number_id && v.metadata.phone_number_id !== process.env.WHATSAPP_PHONE_ID)) continue;
    for (const m of v.messages) {
      // Reactions and notices about the number itself ask for nothing.
      if (!m.id || !m.from || m.type === "reaction" || m.type === "system" || m.type === "unsupported") continue;
      const name = v.contacts?.find((x) => x.wa_id === m.from)?.profile?.name;
      await receive(db, "whatsapp", { id: m.id, thread: m.from, who: name || faDigits(m.from), text: m.text?.body ?? m.button?.text ?? m.image?.caption ?? m.video?.caption ?? "" });
    }
  }
}

/* letters */
/** So that nobody can fill the list, or the model's bill, by writing letters. */
const LETTERS_A_DAY = { one: 20, all: 300 };
export async function takeLetter(db: Db, id: string) {
  if (await one(db, "select 1 from clinic.messages where channel = 'email' and external_id = $1", [id])) return false;
  const l = await fetchLetter(id);
  if (!l || !forUs(l) || byMachine(l)) return false;
  const from = sender(l), files = enclosures(l).length;
  const n = (await one<{ own: number; total: number }>(db, "select count(*) filter (where thread = $1)::int as own, count(*)::int as total from clinic.messages where channel = 'email' and external_id is not null and created_at > now() - interval '1 day'", [from]))!;
  if (n.own >= LETTERS_A_DAY.one || n.total >= LETTERS_A_DAY.all) { console.error("Too many letters in one day, this one stays with Resend"); return false; }
  // Anyone can write any address on a letter. It is tied to a record only when the sender's own mail service vouches for it.
  const known = vouched(l) ? await many<{ id: string }>(db, "select id from clinic.patients where lower(email) = $1 limit 2", [from]) : [];
  const text = ownWords(l);
  return receive(db, "email", { id: l.id, thread: from, who: nameIn(l), text, patient: known.length === 1 ? known[0]!.id : null, quiet: forged(l), note: files ? `${faDigits(files)} پیوست دارد.` : text ? undefined : "ایمیل بدون متن است." });
}
const mailHook = async (q: Q) => (await one<{ value: Hook }>(q, "select value from clinic.settings where key = 'hook.email'"))?.value;
export const isMailbox = async (q: Q, raw: string, h: Pick<Headers, "get">) => connected("email") && isResend((await mailHook(q))?.secret ?? "", raw, h);
export async function fromResend(db: Db, e: { type?: string; data?: { email_id?: string } }) {
  if (!e.data?.email_id) return;
  if (e.type === "email.received") return void (await takeLetter(db, e.data.email_id));
  // First the letter itself, then the line of whoever it was for, which knows a full mailbox from a wrong address.
  if (e.type === "email.bounced" || e.type === "email.complained") await bounced(db, e.data.email_id, e.type === "email.complained");
  await mailEvent(db, e);
}
/** Looks for letters that Resend could not hand over. One that cannot be read does not hold up the others. */
export async function lookForLetters(db: Db) {
  if (!connected("email")) return;
  // Asked again here, so a mailbox that was connected long ago learns it too, and a day without an answer changes nothing.
  const had = await mailHook(db), wide = had && (await widenMailbox(had));
  if (wide) await db.query("update clinic.settings set value = $1, at = now() where key = 'hook.email' and value->>'id' = $2", [JSON.stringify(wide), wide.id]);
  let failed: unknown;
  for (const l of (await recentLetters()).reverse()) await takeLetter(db, l.id).catch((e) => { failed ??= e; });
  if (failed) throw failed;
}
export const sweepLetters = (db: Db) => lookForLetters(db).catch((e) => note("The mailbox was not read", e));

/* her own channels */
export type Channels = Partial<Record<"telegram" | "bale", string>>;
export const channelsOf = async (q: Q): Promise<Channels> => (await one<{ value: Channels }>(q, "select value from clinic.settings where key = 'channels'"))?.value ?? {};
export async function saveChannels(db: Db, s: Staff, next: Record<string, string>) {
  if (s.role === "assistant") doctorOnly(s);
  const out: Channels = {};
  for (const c of ["telegram", "bale"] as const) {
    const raw = (next[c] ?? "").trim().replace(/^https?:\/\/(?:t\.me|ble\.ir)\//, "").replace(/^@?/, "@");
    if (raw === "@") continue;
    if (!/^@[A-Za-z][A-Za-z0-9_]{3,40}$/.test(raw)) throw new Refused("نشانی کانال را مثل ‎@channel بنویسید.");
    out[c] = raw;
  }
  await db.query("insert into clinic.settings (key, value) values ('channels', $1) on conflict (key) do update set value = excluded.value, at = now()", [JSON.stringify(out)]);
}

/* connecting */
export async function connect(db: Db, s: Staff, c: string) {
  if (s.role === "assistant") doctorOnly(s);
  if (!isDirect(c) || !connected(c)) throw new Refused("این کانال هنوز آماده‌ی وصل شدن نیست.");
  if (c === "email") {
    const hook = await openMailbox(hookUrl(c), await mailHook(db));
    if (typeof hook === "string") throw new Refused(`وصل نشد: ${refusedSaid(hook)}.`);
    await db.query("insert into clinic.settings (key, value) values ('hook.email', $1) on conflict (key) do update set value = excluded.value, at = now()", [JSON.stringify(hook)]);
    await log(db, s.id, "inbox.connect", { detail: { channel: c } });
    return sweepLetters(db);
  }
  const why = c === "instagram"
    ? await post(c, `${graph()}/me/subscribed_apps`, { subscribed_fields: "messages" }, await igToken(db), {})
    : c === "whatsapp" ? await post(c, `${whatsapp()}/${process.env.WHATSAPP_ACCOUNT_ID}/subscribed_apps`, {}, process.env.WHATSAPP_TOKEN, {})
    : await post(c, `${env[c]().api}/bot${env[c]().token}/setWebhook`, { url: hookUrl(c), ...(c === "telegram" ? { allowed_updates: ["message"] } : {}) }, undefined, {});
  if (why) throw new Refused(`وصل نشد: ${refusedSaid(why)}.`);
  await db.query("insert into clinic.settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value, at = now()", [`hook.${c}`, JSON.stringify({ url: hookUrl(c) })]);
  await log(db, s.id, "inbox.connect", { detail: { channel: c } });
}
export const isConnected = async (q: Q, c: Direct) => connected(c) && (await one<{ value: { url: string } }>(q, "select value from clinic.settings where key = $1", [`hook.${c}`]))?.value.url === hookUrl(c);
