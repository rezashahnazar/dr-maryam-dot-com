/**
 * Codes sent by email. Everyone here proves their address with one, enters with one on a browser we have not seen in the
 * last month, and sets a new password with one. Where no email can be sent, as on the office computer, the password is enough.
 *
 * The code is stored only as a hash made together with a secret that stays in the browser, so neither the database nor
 * someone who sees the code on another screen can use it.
 */
import { randomInt } from "node:crypto";
import { latinDigits } from "./days";
import { one, transaction, type Db, type Q } from "./db";
import { mailOn, sendNow } from "./mail";
import { ORIGIN } from "./origin";
import { Refused } from "./refused";
import { allow, checkPassword, hashPassword, log, openSession, secret, sha, shutOut, type Staff } from "./staff";

export const codesOn = () => mailOn();
export const STEP_MINUTES = 15;
export const DEVICE_DAYS = 30;
export const WAIT_SECONDS = 45;
const TRIES = 5, SENDS = 4;

export const kinds = ["enter", "email", "reset"] as const;
export type Kind = (typeof kinds)[number];
/** `wait` is how long until another code can be asked for. */
export type Step = { kind: Kind; email: string; passed: boolean; wait: number };
const MINUTES = 10;
const words: Record<Kind, { subject: string; what: string; unasked: string }> = {
  enter: { subject: "کد ورود", what: "کد ورود به برنامه‌ی مطب:", unasked: `اگر شما نبودید، کسی رمزتان را دارد. همین حالا عوضش کنید:\n${ORIGIN}/clinic/forgot` },
  email: { subject: "کد تأیید ایمیل", what: "کد تأیید ایمیل شما در برنامه‌ی مطب:", unasked: "اگر شما نبودید، کاری لازم نیست." },
  reset: { subject: "کد رمز تازه", what: "کد شما برای ساختن رمز تازه در برنامه‌ی مطب:", unasked: "اگر شما نبودید، کاری لازم نیست. رمزتان عوض نشده است." },
};
const letter = (kind: Kind, email: string, code: string) => sendNow(email, `${words[kind].subject}: ${code}`, `${words[kind].what}\n\n${code}\n\nتا ۱۰ دقیقه کار می‌کند. آن را به هیچ‌کس ندهید.\n\n${words[kind].unasked}`);
const hashOf = (token: string, code: string) => sha(`${token}:${code}`), fresh = () => String(randomInt(1_000_000)).padStart(6, "0");
/** The same words for a wrong code, an old one and one that was never sent, so they tell nobody whether an account exists. */
const wrong = () => new Refused("کد درست نیست، یا مهلتش گذشته است.");
const notSent = () => new Refused("ایمیل فرستاده نشد. چند دقیقه بعد دوباره امتحان کنید.");

/** Sends a code. What it returns belongs in the browser that asked. */
export async function sendCode(db: Db, staff: string, kind: Kind, email: string, token = secret()) {
  await db.query("delete from clinic.codes where until < now()");
  if (!(await allow(db, `code:${staff}`, 8, 60))) throw new Refused("چند بار پشت سر هم کد خواسته‌اید. یک ساعت دیگر دوباره امتحان کنید.");
  const code = fresh();
  await db.query("insert into clinic.codes (token_hash, staff_id, kind, email, code_hash, until) values ($1, $2, $3, $4, $5, now() + make_interval(mins => $6))", [sha(token), staff, kind, email, hashOf(token, code), MINUTES]);
  if (!(await letter(kind, email, code))) { await db.query("delete from clinic.codes where token_hash = $1", [sha(token)]); throw notSent(); }
  return token;
}
export const stepOf = (q: Q, token: string) => one<Step>(q, `select kind, email, passed, greatest(0, ceil(${WAIT_SECONDS} - extract(epoch from now() - sent_at)))::int as wait from clinic.codes where token_hash = $1 and until > now()`, [sha(token)]);
/** A new code to the same address. The old one stops working. */
export async function sendAgain(db: Db, token: string) {
  const code = fresh();
  const row = await one<{ kind: Kind; email: string }>(db, `update clinic.codes set code_hash = $2, tries = 0, sends = sends + 1, sent_at = now(), until = now() + make_interval(mins => $3) where token_hash = $1 and until > now() and not passed and sends < ${SENDS} and sent_at < now() - make_interval(secs => ${WAIT_SECONDS}) returning kind, email`, [sha(token), hashOf(token, code), MINUTES]);
  if (!row) throw new Refused("کمی صبر کنید و دوباره بزنید. اگر نشد، از اول شروع کنید.");
  if (!(await letter(row.kind, row.email, code))) throw notSent();
}

/** Asks for a new password. Says nothing about whether the address belongs to anyone. */
export async function askReset(db: Db, email: string, token: string) {
  const who = await one<{ id: string }>(db, "select id from clinic.staff where email = $1 and email_ok is not null and active and password is not null", [email]);
  if (who) await sendCode(db, who.id, "reset", email, token);
}

export type Passed = { kind: "enter" | "email"; session?: string; device: string; first: boolean } | { kind: "reset" };
const trust = async (q: Q, staff: string) => { const t = secret(); await q.query("delete from clinic.devices where until < now()"); await q.query("insert into clinic.devices (token_hash, staff_id, until) values ($1, $2, now() + make_interval(days => $3))", [sha(t), staff, DEVICE_DAYS]); return t; };
export const trusted = async (q: Q, staff: string, device: string | undefined) => Boolean(device && (await one(q, "select 1 from clinic.devices where token_hash = $1 and staff_id = $2 and until > now()", [sha(device), staff])));

/** Whether this browser has shown a code for that name, so a stranger who guesses at the name does not lock its owner out here. */
export const knownDevice = async (q: Q, name: string, device: string | undefined) => Boolean(device && (await one(q, "select 1 from clinic.devices d join clinic.staff s on s.id = d.staff_id where d.token_hash = $1 and d.until > now() and (s.email = $2 or s.mobile = $2)", [sha(device), name])));

/** Reads a code. `signed` is whoever is signed in here, needed to confirm an address. */
export async function passCode(db: Db, token: string, given: string, signed?: string): Promise<Passed> {
  const code = latinDigits(given).replace(/\D/g, "");
  // Counted before it is compared, so that many tries at once are still only five.
  const row = await one<{ staff_id: string; kind: Kind; email: string; code_hash: string }>(db, `update clinic.codes set tries = tries + 1 where token_hash = $1 and until > now() and not passed and tries < ${TRIES} returning staff_id, kind, email, code_hash`, [sha(token)]);
  if (!row || row.code_hash !== hashOf(token, code)) throw wrong();
  if (row.kind === "reset") {
    await db.query("update clinic.codes set passed = true, until = now() + make_interval(mins => $2) where token_hash = $1", [sha(token), STEP_MINUTES]);
    return { kind: "reset" };
  }
  if (row.kind === "email" && row.staff_id !== signed) throw new Refused("دوباره وارد شوید.");
  const kind = row.kind;
  let before: string | null = null;
  const out = await transaction(db, async (c) => {
    if (!(await one(c, "delete from clinic.codes where token_hash = $1 returning token_hash", [sha(token)]))) throw wrong();
    const was = await one<{ email: string | null; email_ok: Date | null }>(c, "select email, email_ok from clinic.staff where id = $1 and active and password is not null for update", [row.staff_id]);
    if (!was || (kind === "enter" && was.email !== row.email)) throw new Refused("دوباره وارد شوید.");
    if (kind === "email") {
      if (await one(c, "select 1 from clinic.staff where email = $1 and id <> $2", [row.email, row.staff_id])) throw taken();
      if (was.email_ok && was.email !== row.email) { before = was.email; await c.query("delete from clinic.devices where staff_id = $1", [row.staff_id]); }
      await log(c, row.staff_id, "staff.email");
    } else await log(c, row.staff_id, "signin", { detail: { code: true } });
    await c.query("update clinic.staff set email = $2, email_ok = coalesce(case when email = $2 then email_ok end, now()) where id = $1", [row.staff_id, row.email]);
    return { kind, device: await trust(c, row.staff_id), first: !was.email_ok, ...(kind === "enter" ? { session: await openSession(c, row.staff_id) } : {}) };
  });
  if (before) await sendNow(before, "ایمیل حساب شما عوض شد", `ایمیل حساب شما در برنامه‌ی مطب عوض شد. از این به بعد کدها به نشانی تازه می‌رود.\n\nاگر شما نبودید، همین حالا به مدیر سیستم خبر بدهید.`);
  return out;
}
const taken = () => new Refused("این ایمیل برای حساب دیگری است.");
/** Sends a code to the address someone wants to use. */
export async function askEmail(db: Db, s: Staff, email: string) {
  if (await one(db, "select 1 from clinic.staff where email = $1 and id <> $2", [email, s.id])) throw taken();
  return sendCode(db, s.id, "email", email);
}
/** After the code. Every other browser is signed out. */
export async function newPassword(db: Db, token: string, password: string) {
  checkPassword(password);
  const hash = await hashPassword(password);
  const out = await transaction(db, async (c) => {
    const row = await one<{ staff_id: string; email: string }>(c, "delete from clinic.codes where token_hash = $1 and kind = 'reset' and passed and until > now() returning staff_id, email", [sha(token)]);
    const who = row && (await one(c, "update clinic.staff set password = $2, invite_hash = null, invite_until = null where id = $1 and active and email = $3 returning id", [row.staff_id, hash, row.email]));
    if (!who) throw new Refused("مهلت این کد گذشت. در صفحه‌ی ورود دوباره «رمز را فراموش کرده‌ام» را بزنید.");
    await shutOut(c, row.staff_id);
    await log(c, row.staff_id, "staff.reset");
    return { email: row.email, session: await openSession(c, row.staff_id), device: await trust(c, row.staff_id) };
  });
  await sendNow(out.email, "رمز شما عوض شد", "رمز حساب شما در برنامه‌ی مطب عوض شد و از همه‌ی دستگاه‌های دیگر خارج شدید.\n\nاگر شما نبودید، همین حالا به مدیر سیستم خبر بدهید.");
  return out;
}
/** "r•••••r@gmail.com": enough to know which mailbox to open. */
export const masked = (email: string) => { const [n = "", d = ""] = email.split("@"); return `${n[0]}•••${n.length > 3 ? n.at(-1) : ""}@${d}`; };
