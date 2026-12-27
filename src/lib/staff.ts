/** Who works here, what each person may do, and the log of what they did. */
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { officeIds, type OfficeId } from "@/content/practice";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { sameId } from "./ids";
import { Refused } from "./refused";

export type Role = "doctor" | "assistant" | "admin";
export type Staff = { id: string; name: string; role: Role; offices: OfficeId[]; email?: string | null; verified?: boolean };
export type Member = Staff & { mobile: string; active: boolean; joined: boolean; invited: boolean };

export const roleName: Record<Role, string> = { doctor: "پزشک", assistant: "دستیار", admin: "مدیر سیستم" };
export const MIN_PASSWORD = 10;
export const HOURS = 12;
const INVITE_HOURS = 48;

export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const secret = () => randomBytes(32).toString("base64url");

/* passwords */
const COST = { N: 32768, r: 8, p: 1, maxmem: 96 * 1024 * 1024 } satisfies ScryptOptions;
const scrypt = (password: string, salt: Buffer) => new Promise<Buffer>((ok, no) => scryptCb(password.normalize("NFKC"), salt, 32, COST, (e, k) => (e ? no(e) : ok(k))));
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `s1$${salt.toString("base64")}$${(await scrypt(password, salt)).toString("base64")}`;
}
async function matches(password: string, stored: string | null) {
  const [, salt, hash] = (stored ?? "s1$AAAAAAAAAAAAAAAAAAAAAA==$AAAA").split("$");
  const given = await scrypt(password, Buffer.from(salt!, "base64")), real = Buffer.from(hash!, "base64");
  return stored !== null && real.length === given.length && timingSafeEqual(given, real);
}
export const checkPassword = (password: string) => {
  if (password.length < MIN_PASSWORD) throw new Refused("رمز باید دست‌کم ۱۰ نویسه باشد.");
  if (password.length > 200) throw new Refused("رمز خیلی بلند است.");
};

/* sessions */
const cols = "s.id, s.name, s.role, s.offices, s.email, s.email_ok is not null as verified";
export async function openSession(q: Q, staffId: string) {
  const token = secret();
  await q.query("delete from clinic.sessions where expires_at < now()");
  await q.query("insert into clinic.sessions (token_hash, staff_id, expires_at) values ($1, $2, now() + make_interval(hours => $3))", [sha(token), staffId, HOURS]);
  return token;
}
export type Known = { id: string; email: string | null; verified: boolean };
/** Whoever this email, or mobile, and password belong to. */
export async function knownBy(q: Q, name: string | null, password: string): Promise<Known | null> {
  const who = name ? await one<Known & { password: string | null }>(q, "select id, password, email, email_ok is not null as verified from clinic.staff where (email = $1 or mobile = $1) and active", [name]) : undefined;
  // The password is always checked, so the time taken does not say whether the name exists.
  if (!(await matches(password.slice(0, 200), who?.password ?? null)) || !who) return null;
  return { id: who.id, email: who.email, verified: who.verified };
}
export async function signIn(q: Q, name: string | null, password: string) {
  const who = await knownBy(q, name, password);
  if (!who) return null;
  const token = await openSession(q, who.id);
  await log(q, who.id, "signin");
  return token;
}
export const staffOf = (q: Q, token: string) =>
  one<Staff>(q, `select ${cols} from clinic.sessions x join clinic.staff s on s.id = x.staff_id where x.token_hash = $1 and x.expires_at > now() and s.active`, [sha(token)]);
export const signOut = (q: Q, token: string) => q.query("delete from clinic.sessions where token_hash = $1", [sha(token)]);

/* the first account, and invitations */
export const anyStaff = async (q: Q) => Boolean(await one(q, "select 1 from clinic.staff where password is not null limit 1"));
/** True when every office has someone who can read its requests. */
export async function everyOfficeStaffed(q: Q, proved = false) {
  const row = await one<{ offices: string[] | null }>(q, "select array_agg(distinct o) as offices from clinic.staff, unnest(offices) o where active and password is not null and role in ('doctor', 'assistant') and (email_ok is not null or not $1)", [proved]);
  return officeIds.every((id) => row?.offices?.includes(id));
}
/** Until everyone has a proved email, a mobile is still taken at the door. */
export const everyoneByEmail = async (q: Q) => !(await one(q, "select 1 from clinic.staff where active and password is not null and email_ok is null limit 1"));
export const setupKeySet = () => (process.env.CLINIC_SETUP_KEY ?? "").length >= 12;
const setupKeyIs = (given: string) => setupKeySet() && timingSafeEqual(Buffer.from(sha(given)), Buffer.from(sha(process.env.CLINIC_SETUP_KEY!)));

export type NewMember = { name: string; mobile: string; role: Role; offices: OfficeId[]; email?: string | null };
export async function firstAccount(db: Db, key: string, m: NewMember, password: string) {
  if (!setupKeyIs(key)) throw new Refused("کلید راه‌اندازی درست نیست.");
  checkPassword(password);
  const hash = await hashPassword(password);
  return transaction(db, async (c) => {
    await c.query("select pg_advisory_xact_lock(4712)");
    if (await anyStaff(c)) throw new Refused("حساب اول قبلاً ساخته شده است.");
    const { id } = (await one<{ id: string }>(c, "insert into clinic.staff (name, mobile, role, offices, password, id, email) values ($1, $2, $3, $4, $5, $6, $7) returning id", [m.name, m.mobile, m.role, m.role === "assistant" ? m.offices : officeIds, hash, sameId("staff", m.mobile), m.email ?? null]))!;
    await log(c, id, "staff.first", { detail: { role: m.role } });
    return openSession(c, id);
  });
}

export const canManageStaff = (s: Staff) => s.role !== "assistant";
/** Makes an account without a password, and the one-time link with which its owner sets one. */
export async function invite(db: Db, by: Staff, m: NewMember) {
  if (!canManageStaff(by)) throw new Refused("این کار با شما نیست.");
  if (m.role === "assistant" && !m.offices.length) throw new Refused("مطب دستیار را انتخاب کنید.");
  const token = secret();
  return transaction(db, async (c) => {
    if (m.role === "doctor" && by.role !== "doctor" && (await one(c, "select 1 from clinic.staff where role = 'doctor' and password is not null and active"))) throw new Refused("حساب پزشک را فقط پزشک می‌سازد.");
    const old = await one<{ id: string; password: string | null }>(c, "select id, password from clinic.staff where mobile = $1", [m.mobile]);
    if (old?.password) throw new Refused("این شماره قبلاً حساب دارد.");
    if (m.email && (await one(c, "select 1 from clinic.staff where email = $1 and mobile <> $2", [m.email, m.mobile]))) throw new Refused("این ایمیل قبلاً حساب دارد.");
    const row = (await one<{ id: string }>(c, `insert into clinic.staff (name, mobile, role, offices, invite_hash, invite_until, id, email) values ($1, $2, $3, $4, $5, now() + make_interval(hours => $6), $7, $8)
      on conflict (mobile) do update set name = excluded.name, email = excluded.email, email_ok = null, role = excluded.role, offices = excluded.offices, invite_hash = excluded.invite_hash, invite_until = excluded.invite_until, active = true returning id`,
      [m.name, m.mobile, m.role, m.role === "assistant" ? m.offices : officeIds, sha(token), INVITE_HOURS, sameId("staff", m.mobile), m.email ?? null]))!;
    await log(c, by.id, "staff.invite", { detail: { who: m.name, role: m.role } });
    return { id: row.id, token };
  });
}
/** A new link for someone who forgot the password. Their old one stops working when they use it. */
export async function reinvite(db: Db, by: Staff, id: string) {
  if (!canManageStaff(by) || !isId(id)) throw new Refused("این کار با شما نیست.");
  const token = secret();
  const row = await one<{ name: string; role: Role; email: string | null }>(db, "update clinic.staff set invite_hash = $2, invite_until = now() + make_interval(hours => $3) where id = $1 and active and (role <> 'doctor' or $4) returning name, role, email", [id, sha(token), INVITE_HOURS, by.role === "doctor"]);
  if (!row) throw new Refused("این کار انجام نشد.");
  await log(db, by.id, "staff.invite", { detail: { who: row.name, role: row.role } });
  return { token, name: row.name, role: row.role, email: row.email };
}
export const invited = (q: Q, token: string) => one<{ id: string; name: string; role: Role }>(q, "select id, name, role from clinic.staff where invite_hash = $1 and invite_until > now() and active", [sha(token)]);
export async function join(db: Db, token: string, password: string) {
  checkPassword(password);
  const hash = await hashPassword(password);
  return transaction(db, async (c) => {
    const row = await one<{ id: string }>(c, // The link may have come by hand, so the address has to be proved again.
      "update clinic.staff set password = $2, email_ok = null, invite_hash = null, invite_until = null where invite_hash = $1 and invite_until > now() and active returning id", [sha(token), hash]);
    if (!row) throw new Refused("این لینک دیگر معتبر نیست. یک لینک تازه بخواهید.");
    for (const t of ["sessions", "passkeys", "devices", "codes"]) await c.query(`delete from clinic.${t} where staff_id = $1`, [row.id]);
    await log(c, row.id, "staff.join");
    return openSession(c, row.id);
  });
}
export async function setActive(db: Db, by: Staff, id: string, active: boolean) {
  if (!canManageStaff(by) || !isId(id) || id === by.id) throw new Refused("این کار انجام نشد.");
  await transaction(db, async (c) => {
    const row = await one<{ name: string }>(c, "update clinic.staff set active = $2 where id = $1 and (role <> 'doctor' or $3) returning name", [id, active, by.role === "doctor"]);
    if (!row) throw new Refused("حساب پزشک را فقط پزشک تغییر می‌دهد.");
    // A closed account loses its devices too, so opening it again does not let a lost phone back in.
    if (!active) for (const t of ["sessions", "passkeys", "devices", "codes"]) await c.query(`delete from clinic.${t} where staff_id = $1`, [id]);
    await log(c, by.id, active ? "staff.on" : "staff.off", { detail: { who: row.name } });
  });
}
export const members = (q: Q) => many<Member>(q, "select id, name, role, offices, mobile, email, email_ok is not null as verified, active, password is not null as joined, coalesce(invite_until > now(), false) as invited from clinic.staff order by active desc, role <> 'doctor', name");

/* the log */
export async function log(q: Q, staffId: string | null, action: string, more: { patient?: string; detail?: object } = {}) {
  await q.query("insert into clinic.audit (staff_id, action, patient_id, detail) values ($1, $2, $3, $4)", [staffId, action, more.patient ?? null, JSON.stringify(more.detail ?? {})]);
}

/** Notes that a record was opened, once for each sitting. */
export async function logOpen(q: Q, staffId: string, patient: string) {
  await q.query("insert into clinic.audit (staff_id, action, patient_id) select $1, 'patient.open', $2 where not exists (select 1 from clinic.audit where staff_id = $1 and patient_id = $2 and action = 'patient.open' and at > now() - interval '30 minutes')", [staffId, patient]);
}

/** A stable, unreadable stand-in for a visitor's address, for counting tries. */
export const visitorKey = (headers: Headers) =>
  sha(`${process.env.DATABASE_URL ?? ""}|${headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown"}`).slice(0, 32);

/** True while this key has been used no more than `max` times in the last `minutes`. */
export async function allow(q: Q, key: string, max: number, minutes: number) {
  await q.query("delete from clinic.attempts where at < now() - interval '1 day'");
  await q.query("insert into clinic.attempts (key) values ($1)", [key]);
  return (await one<{ n: number }>(q, "select count(*)::int as n from clinic.attempts where key = $1 and at > now() - make_interval(mins => $2)", [key, minutes]))!.n <= max;
}
