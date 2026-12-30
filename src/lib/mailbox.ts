/**
 * Letters people write back to the clinic's own address. Resend keeps them, and says when one arrives.
 * Here a letter is fetched, what the person wrote is separated from the letter of ours they are answering,
 * and mail written by machines is told apart.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { one, type Q } from "./db";
import { html, mailOn, resend } from "./mail";
import { sha } from "./staff";

/** The address in MAIL_FROM. Mail to any other name on the domain is left alone. */
export const ownAddress = () => bare(process.env.MAIL_FROM ?? "");
const bare = (s: string) => (/<([^<>\s]+@[^<>\s]+)>/.exec(s)?.[1] ?? s).trim().toLowerCase();

export type Enclosure = { id: string; filename: string | null; content_type: string; content_disposition?: string | null; size?: number };
export type Letter = { id: string; from: string; to?: string[]; cc?: string[]; received_for?: string[]; subject?: string | null; text?: string | null; html?: string | null; headers?: Record<string, string> | null; message_id?: string | null; created_at?: string; authentication?: { spf?: string; dkim?: string; dmarc?: string } | null; attachments?: Enclosure[] | null };

/** Resend signs each call the way Svix does. A call older than five minutes is not believed. */
export function isResend(secret: string, raw: string, h: Pick<Headers, "get">, now = Date.now()) {
  const id = h.get("svix-id"), at = h.get("svix-timestamp"), given = h.get("svix-signature");
  if (!secret || !id || !at || !given || !(Math.abs(now / 1000 - Number(at)) < 300)) return false;
  const good = createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64")).update(`${id}.${at}.${raw}`).digest();
  return given.split(" ").some((x) => { const got = Buffer.from(x.replace(/^v1,/, ""), "base64"); return x.startsWith("v1,") && got.length === good.length && timingSafeEqual(got, good); });
}
/** Undefined when Resend no longer has it. Anything else that goes wrong is thrown, so that it is tried again. */
export async function fetchLetter(id: string): Promise<Letter | undefined> {
  const res = await resend(`/emails/receiving/${encodeURIComponent(id)}`, {});
  if (res.status === 404) return undefined;
  if (!res.ok) throw new Error(`A letter could not be read: ${res.status}`);
  return (await res.json()) as Letter;
}
export async function fetchEnclosure(letter: string, id: string) {
  const res = await resend(`/emails/receiving/${encodeURIComponent(letter)}/attachments/${encodeURIComponent(id)}`, {});
  const a = res.ok ? ((await res.json()) as { download_url?: string; content_type?: string; filename?: string }) : undefined;
  const file = a?.download_url ? await fetch(a.download_url, { signal: AbortSignal.timeout(20_000) }) : undefined;
  return file?.ok && file.body ? { body: file.body, type: a!.content_type ?? "" } : undefined;
}
/** The letters of the last days, for those Resend could not tell us about. */
export async function recentLetters(days = 3, now = Date.now()) {
  const res = await resend("/emails/receiving?limit=100", {});
  if (!res.ok) throw new Error(`The mailbox could not be read: ${res.status}`);
  return ((await res.json()) as { data?: Letter[] }).data?.filter((l) => forUs(l) && now - new Date(l.created_at ?? 0).getTime() < days * 864e5) ?? [];
}

/* who wrote it */
const header = (l: Letter, name: string) => Object.entries(l.headers ?? {}).find(([k]) => k.toLowerCase() === name)?.[1] ?? "";
export const forUs = (l: Letter) => [...(l.to ?? []), ...(l.cc ?? []), ...(l.received_for ?? [])].some((x) => bare(x) === ownAddress());
export const sender = (l: Letter) => bare(l.from);
/** The mail service of the sender's own domain vouches for the address. */
export const vouched = (l: Letter) => l.authentication?.dmarc === "pass";
export const forged = (l: Letter) => l.authentication?.dmarc === "fail";
/** Bounces, out-of-office notes, newsletters, and anything of ours that came back round. */
export const byMachine = (l: Letter) =>
  !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(sender(l)) || sender(l) === ownAddress() || /^(?:mailer-daemon|postmaster|no-?reply|do-?not-?reply|bounces?)[@+.-]/.test(sender(l))
  || /^(?!\s*no\b).+/i.test(header(l, "auto-submitted")) || /bulk|list|junk|auto_reply/i.test(header(l, "precedence")) || Boolean(header(l, "list-id") || header(l, "list-unsubscribe") || header(l, "x-autoreply") || header(l, "x-autorespond"));

/** Names in mail headers travel in an old seven-bit spelling. */
export const readable = (s: string) =>
  s.replace(/(=\?[^?]+\?[bq]\?[^?]*\?=)\s+(?==\?)/gi, "$1").replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (all, set: string, how: string, body: string) => {
    try {
      const bytes = how.toLowerCase() === "b" ? Buffer.from(body, "base64") : Buffer.from(body.replace(/_/g, " ").replace(/=([0-9a-f]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16))), "latin1");
      return new TextDecoder(set.replace(/\*.*/, "")).decode(bytes);
    } catch { return all; }
  });
export function nameIn(l: Letter) {
  const name = readable(header(l, "from")).replace(/<[^<>]*>\s*$/, "").trim().replace(/^"(.*)"$/s, "$1").replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069"\\]/g, "").trim();
  return name && !name.includes("@") ? `${name.slice(0, 40)}، ${sender(l)}` : sender(l);
}

/* what they wrote */
const entities: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", zwnj: "\u200c", rlm: "", lrm: "" };
export const plain = (h: string) =>
  h.replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<blockquote[\s\S]*<\/blockquote>/i, "\n")
    .replace(/\s+/g, " ").replace(/<br\s*\/?>|<\/(?:p|div|tr|li|h\d)>/gi, "\n").replace(/<[^>]*>/g, "")
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (all, d: string, x: string, n: string) => { const c = d ? Number(d) : x ? parseInt(x, 16) : 0; return c ? (c < 0x110000 ? String.fromCodePoint(c) : "") : entities[n?.toLowerCase()] ?? all; })
    .split("\n").map((x) => x.trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();

/** From here on, everything is the letter being answered. */
const REST = /^\s*(?:-{2,}\s*(?:original message|پیام اصلی|forwarded message)|_{10,}\s*$|\*?(?:from|از|فرستنده)\*?\s*[:：].*@)/im;
/** Sentences of our own that name warning signs. Quoted back to us, they must not look like the patient's words. */
const OURS = /^[>\s]*(?:اگر یکی از این‌ها را دارید|با این علامت، منتظر جواب|متأسفم که این‌قدر سخت)/;
const whole = (l: Letter) => (l.text?.trim() ? l.text : plain(l.html ?? "")).replace(/\r\n?/g, "\n");
/**
 * Only what this person wrote: the letter of ours that mail programs copy below an answer is left out.
 * Where it is not certain that a line is ours, it stays.
 */
export function ownWords(l: Letter) {
  const all = whole(l), cut = REST.exec(all), me = ownAddress(), lines = (cut ? all.slice(0, cut.index) : all).split("\n"), drop = new Set<number>();
  lines.forEach((x, i) => {
    if (/^\s*>/.test(x) || OURS.test(x)) drop.add(i);
    // "On Sunday … <clinic@…> wrote:", on one line or broken over two or three.
    const next = lines[i + 1] ?? "", ends = /[:：]\s*$/.test(x);
    if (!me || !x.toLowerCase().includes(me) || !(ends || (next.length < 24 && /[:：]\s*$/.test(next)))) return;
    drop.add(i);
    if (!ends) drop.add(i + 1);
    if (/^\s*(?:on\b.*\d|در تاریخ)/i.test(lines[i - 1] ?? "")) drop.add(i - 1);
  });
  const words = lines.filter((_, i) => !drop.has(i)).join("\n").replace(/\n{3,}/g, "\n\n").trim(), subject = readable(l.subject ?? "").trim();
  return [/^\s*(?:re|fw|fwd|پاسخ|بازارسال)\s*[:：]/i.test(subject) ? "" : subject, words].filter(Boolean).join("\n").slice(0, 10_000);
}
/** For reading: their own words, or everything when nothing could be told apart. */
export const forReading = (l: Letter) => ownWords(l) || whole(l).trim().slice(0, 10_000);
/** Pictures and papers that can be opened here. Small pictures are nearly always part of a signature. */
export const enclosures = (l: Letter) => (l.attachments ?? []).filter((a) => shown.test(a.content_type) && !(a.content_disposition === "inline" && (a.size ?? 0) < 12_000));
export const shown = /^(?:image\/(?:jpeg|png|webp|gif|heic|heif)|application\/pdf)$/i;

/** Answers in the same conversation. Null when it went, otherwise the reason. */
export async function answerLetter(q: Q, to: string, text: string, auto = false): Promise<string | null> {
  if (!mailOn()) return "not connected";
  const last = await one<{ external_id: string }>(q, "select external_id from clinic.messages where channel = 'email' and thread = $1 and external_id is not null order by created_at desc limit 1", [to]);
  const l = last ? await fetchLetter(last.external_id).catch(() => undefined) : undefined;
  const subject = `Re: ${readable(l?.subject ?? "").replace(/^\s*(?:re\s*[:：]\s*)+/i, "").replace(/\s+/g, " ").trim().slice(0, 150) || "پیام شما"}`, before = l ? header(l, "references").trim() : "";
  const res = await resend("/emails", { method: "POST", headers: { "Idempotency-Key": `answer-${sha(`${last?.external_id ?? to} ${text}`).slice(0, 40)}` }, body: JSON.stringify({
    from: process.env.MAIL_FROM, to: [to], subject, text, html: html(subject, text),
    headers: { ...(l?.message_id ? { "In-Reply-To": l.message_id, References: [before, l.message_id].filter(Boolean).join(" ").slice(-900).replace(/^[^<]*/, "") } : {}), ...(auto ? { "Auto-Submitted": "auto-replied" } : {}) },
  }) }).catch((e: Error) => e);
  if (res instanceof Response && res.ok) return null;
  const why = res instanceof Response ? `${res.status} ${((await res.json().catch(() => ({}))) as { message?: string }).message ?? ""}`.trim() : res.message;
  console.error("An answer was not taken", why.slice(0, 120));
  return why;
}

/* asking Resend to tell us */
export type Hook = { url: string; id?: string; secret?: string; /** What Resend tells us of. Missing on one that was opened when only letters coming in were asked for. */ events?: string[] };
export async function openMailbox(url: string, old?: Hook): Promise<Hook | string> {
  const res = await resend("/webhooks", { method: "POST", body: JSON.stringify({ endpoint: url, events: ["email.received"] }) }).catch(() => null);
  const out = ((await res?.json().catch(() => null)) ?? {}) as { id?: string; signing_secret?: string; message?: string };
  if (!res?.ok || !out.id || !out.signing_secret) return out.message ?? `${res?.status ?? "no answer"}`;
  if (old?.id) await resend(`/webhooks/${encodeURIComponent(old.id)}`, { method: "DELETE" }).catch(() => null);
  return { url, id: out.id, secret: out.signing_secret };
}
/** Letters coming in, and what became of ours. Whether a letter was opened is not asked: that takes a hidden picture in every letter. */
const HEARS = ["email.received", "email.sent", "email.delivered", "email.bounced", "email.complained", "email.failed", "email.suppressed"];
/** Asks to be told what became of our letters too. The mailbox works without it, so a refusal changes nothing. */
export async function widenMailbox(h: Hook): Promise<Hook | null> {
  if (!h.id || HEARS.every((e) => h.events?.includes(e))) return null;
  const res = await resend(`/webhooks/${encodeURIComponent(h.id)}`, { method: "PATCH", body: JSON.stringify({ endpoint: h.url, events: HEARS, status: "enabled" }) }).catch(() => null);
  if (!res?.ok) { console.error("The mail service was not asked for receipts", res?.status ?? "no answer"); return null; }
  return { ...h, events: HEARS };
}
