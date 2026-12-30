/** Who works here, what each person may do, and the log of what they did. */
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { officeIds, type OfficeId } from "@/content/practice";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { sameId } from "./ids";
import { Refused } from "./refused";
import { through } from "./through";

export type Role = "doctor" | "assistant" | "admin";
export type Staff = { id: string; name: string; role: Role; offices: OfficeId[]; email?: string | null; verified?: boolean };
export type Member = Staff & { mobile: string; active: boolean; alerts: Alert[] };

export const roleName: Record<Role, string> = { doctor: "پزشک", assistant: "دستیار", admin: "مدیر سیستم" };
export const MIN_PASSWORD = 10;
export const HOURS = 12;
/** An invitation waits a week for its answer. A link that opens an account that already exists waits two days. */
const INVITE_HOURS = 7 * 24, AGAIN_HOURS = 48;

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
  if (password.length < MIN_PASSWORD) throw new Refused("رمز باید دست‌کم ۱۰ حرف یا عدد داشته باشد.");
  if (password.length > 200) throw new Refused("رمز خیلی طولانی است. کوتاه‌ترش کنید.");
};

/** Everything that lets this person in from somewhere else. */
export async function shutOut(q: Q, id: string) {
  for (const t of ["sessions", "passkeys", "devices", "codes", "agent_codes"]) await q.query(`delete from clinic.${t} where staff_id = $1`, [id]);
  await q.query("update clinic.pushes set ended_at = now(), why = 'off' where staff_id = $1 and ended_at is null", [id]);
  await q.query("update clinic.agents set ended_at = now(), access_hash = null, refresh_hash = null where staff_id = $1 and ended_at is null", [id]);
}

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
    const { id } = (await one<{ id: string }>(c, "insert into clinic.staff (name, mobile, role, offices, password, id, email, alerts) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id", [m.name, m.mobile, m.role, m.role === "assistant" ? m.offices : officeIds, hash, sameId("staff", m.mobile), m.email ?? null, hears(m.role, m.offices)]))!;
    await log(c, id, "staff.first", { detail: { role: m.role } });
    return openSession(c, id);
  });
}

export const canManageStaff = (s: Staff) => s.role !== "assistant";
/** What someone is told by email from their first day. Changed later in Settings. */
const hears = (role: Role, where: OfficeId[]): Alert[] => (role === "assistant" ? where : role === "doctor" ? ["doctor"] : []);
export type Alert = OfficeId | "doctor";

export type Invite = { id: string; email: string | null; role: Role; offices: OfficeId[]; until: Date; by: string | null };
export const invites = (q: Q) => many<Invite>(q, "select i.id, i.email, i.role, i.offices, i.until, s.name as by from clinic.invites i left join clinic.staff s on s.id = i.created_by order by i.created_at desc");
/** Asks someone to make an account. Several people can be asked for one office, and one person for both. */
export async function invite(db: Db, by: Staff, m: { email?: string | null; role: Role; offices: OfficeId[] }) {
  if (!canManageStaff(by)) throw new Refused("این کار با شما نیست.");
  if (m.role === "assistant" && !m.offices.length) throw new Refused("دست‌کم یک مطب را انتخاب کنید.");
  const token = secret();
  return transaction(db, async (c) => {
    if (m.role === "doctor" && by.role !== "doctor" && (await one(c, "select 1 from clinic.staff where role = 'doctor' and password is not null and active"))) throw new Refused("حساب پزشک را فقط پزشک می‌سازد.");
    if (m.email && (await one(c, "select 1 from clinic.staff where email = $1 and active", [m.email]))) throw new Refused("این ایمیل قبلاً حساب دارد.");
    const { id } = (await one<{ id: string }>(c, `insert into clinic.invites (email, role, offices, token_hash, until, created_by) values ($1, $2, $3, $4, now() + make_interval(hours => $5), $6)
      on conflict (email) do update set role = excluded.role, offices = excluded.offices, token_hash = excluded.token_hash, until = excluded.until, created_by = excluded.created_by returning id`, [m.email ?? null, m.role, m.role === "assistant" ? m.offices : officeIds, sha(token), INVITE_HOURS, by.id]))!;
    await log(c, by.id, "staff.invite", { detail: { who: m.email ?? "", role: m.role } });
    return { id, token };
  });
}
/** The same invitation with a new link. The old link stops working. */
export async function inviteAgain(db: Db, by: Staff, id: string) {
  const old = canManageStaff(by) && isId(id) ? await one<{ email: string | null; role: Role; offices: OfficeId[] }>(db, "select email, role, offices from clinic.invites where id = $1", [id]) : undefined;
  if (!old) throw new Refused("این دعوت دیگر برقرار نیست. دوباره دعوت کنید.");
  if (!old.email) await db.query("delete from clinic.invites where id = $1", [id]);
  return { ...old, ...(await invite(db, by, old)) };
}
export async function endInvite(db: Db, by: Staff, id: string) {
  if (!canManageStaff(by) || !isId(id)) throw new Refused("این کار با شما نیست.");
  await db.query("delete from clinic.invites where id = $1", [id]);
}
/** A new link for someone who forgot the password. Their old one stops working when they use it. */
export async function reinvite(db: Db, by: Staff, id: string) {
  if (!canManageStaff(by) || !isId(id)) throw new Refused("این کار با شما نیست.");
  const token = secret();
  const row = await one<{ name: string; role: Role; email: string | null }>(db, "update clinic.staff set invite_hash = $2, invite_until = now() + make_interval(hours => $3) where id = $1 and active and (role <> 'doctor' or $4) returning name, role, email", [id, sha(token), AGAIN_HOURS, by.role === "doctor"]);
  if (!row) throw new Refused("این کار انجام نشد.");
  await log(db, by.id, "staff.invite", { detail: { who: row.name, role: row.role } });
  return { token, name: row.name, role: row.role, email: row.email };
}
export type Asked = { kind: "new"; email: string | null; role: Role; offices: OfficeId[] } | { kind: "again"; name: string; role: Role };
/** What a link is for: a new account, or a new password for an old one. */
export async function invited(q: Q, token: string): Promise<Asked | undefined> {
  const fresh = await one<{ email: string | null; role: Role; offices: OfficeId[] }>(q, "select email, role, offices from clinic.invites where token_hash = $1 and until > now()", [sha(token)]);
  if (fresh) return { kind: "new", ...fresh };
  const old = await one<{ name: string; role: Role }>(q, "select name, role from clinic.staff where invite_hash = $1 and invite_until > now() and active", [sha(token)]);
  return old && { kind: "again", ...old };
}
/** The invitation behind a link whose week has passed, for the person who still holds it. */
export const lapsed = async (q: Q, token: string) => one<{ id: string; email: string; role: Role; offices: OfficeId[] }>(q, "select id, email, role, offices from clinic.invites where token_hash = $1 and until <= now() and email is not null", [sha(token)]);
/** Gives a lapsed invitation a new link. It is only ever sent to the address that was invited. */
export async function renew(db: Db, token: string) {
  const next = secret();
  const row = await one<{ email: string; role: Role; offices: OfficeId[] }>(db, "update clinic.invites set token_hash = $2, until = now() + make_interval(hours => $3) where token_hash = $1 and until <= now() and until > now() - interval '30 days' and email is not null returning email, role, offices", [sha(token), sha(next), INVITE_HOURS]);
  return row && { ...row, token: next };
}
/** Uses a link once. Whoever holds it may have been handed it, so the address is proved afterwards. */
export async function join(db: Db, token: string, password: string, about?: { name: string; mobile: string }) {
  checkPassword(password);
  const hash = await hashPassword(password), gone = () => new Refused("این لینک دیگر معتبر نیست. یک لینک تازه بخواهید.");
  return transaction(db, async (c) => {
    const i = await one<{ email: string | null; role: Role; offices: OfficeId[] }>(c, "delete from clinic.invites where token_hash = $1 and until > now() returning email, role, offices", [sha(token)]);
    let id: string;
    if (i) {
      if (!about) throw new Refused("نام و موبایل خود را وارد کنید.");
      if (await one(c, "select 1 from clinic.staff where mobile = $1 and active and password is not null", [about.mobile])) throw new Refused("این شماره قبلاً حساب دارد. با همان حساب وارد شوید.");
      // Someone who left and came back keeps their old entries, and the address goes with the new account.
      if (i.email) await c.query("update clinic.staff set email = null, email_ok = null where email = $1 and mobile <> $2 and not active", [i.email, about.mobile]);
      id = (await one<{ id: string }>(c, `insert into clinic.staff (name, mobile, role, offices, password, id, email, alerts) values ($1, $2, $3, $4, $5, $6, $7, $8)
        on conflict (mobile) do update set name = excluded.name, role = excluded.role, offices = excluded.offices, password = excluded.password, email = excluded.email, email_ok = null, alerts = excluded.alerts, active = true returning id`,
        [about.name, about.mobile, i.role, i.offices, hash, sameId("staff", about.mobile), i.email, hears(i.role, i.offices)]))!.id;
    } else {
      const old = await one<{ id: string }>(c, "update clinic.staff set password = $2, email_ok = null, invite_hash = null, invite_until = null where invite_hash = $1 and invite_until > now() and active returning id", [sha(token), hash]);
      if (!old) throw gone();
      id = old.id;
    }
    await shutOut(c, id);
    await log(c, id, "staff.join");
    return openSession(c, id);
  });
}
/** Where an assistant works. It counts from the next page they open. */
export async function setOffices(db: Db, by: Staff, id: string, where: OfficeId[]) {
  if (!canManageStaff(by) || !isId(id)) throw new Refused("این کار با شما نیست.");
  if (!where.length) throw new Refused("دست‌کم یک مطب را انتخاب کنید.");
  await transaction(db, async (c) => {
    const old = await one<{ name: string; offices: OfficeId[]; alerts: Alert[] }>(c, "select name, offices, alerts from clinic.staff where id = $1 and role = 'assistant' for update", [id]);
    if (!old) throw new Refused("این کار انجام نشد.");
    // News of a new office starts, news of one they left stops, and what they had switched off stays off.
    const alerts = [...old.alerts.filter((a) => a === "doctor" || where.includes(a)), ...where.filter((o) => !old.offices.includes(o))];
    await c.query("update clinic.staff set offices = $2, alerts = $3 where id = $1", [id, where, [...new Set(alerts)]]);
    await log(c, by.id, "staff.offices", { detail: { who: old.name } });
  });
}
export async function setAlerts(db: Db, by: Staff, next: Record<string, string[]>) {
  if (!canManageStaff(by)) throw new Refused("این کار با شما نیست.");
  for (const [id, list] of Object.entries(next)) if (isId(id)) await db.query("update clinic.staff set alerts = array(select x from unnest($2::text[]) x where x = 'doctor' or x = any(offices)) where id = $1", [id, list.filter((x) => x === "doctor" || (officeIds as readonly string[]).includes(x))]);
}
export async function setActive(db: Db, by: Staff, id: string, active: boolean) {
  if (!canManageStaff(by) || !isId(id) || id === by.id) throw new Refused("این کار انجام نشد.");
  await transaction(db, async (c) => {
    const row = await one<{ name: string }>(c, "update clinic.staff set active = $2 where id = $1 and (role <> 'doctor' or $3) returning name", [id, active, by.role === "doctor"]);
    if (!row) throw new Refused("حساب پزشک را فقط پزشک تغییر می‌دهد.");
    // A closed account loses its devices too, so opening it again does not let a lost phone back in.
    if (!active) { await shutOut(c, id); await c.query("delete from clinic.invites where created_by = $1", [id]); }
    await log(c, by.id, active ? "staff.on" : "staff.off", { detail: { who: row.name } });
  });
}
export const members = (q: Q) => many<Member>(q, "select id, name, role, offices, mobile, email, email_ok is not null as verified, active, alerts from clinic.staff where password is not null order by active desc, role <> 'doctor', name");

/* the log */
export async function log(q: Q, staffId: string | null, action: string, more: { patient?: string; detail?: object } = {}) {
  await q.query("insert into clinic.audit (staff_id, action, patient_id, detail) values ($1, $2, $3, $4)", [staffId, action, more.patient ?? null, JSON.stringify({ ...more.detail, ...(through.getStore() && { through: through.getStore()!.agent }) })]);
}

/** Notes that a record was opened, once for each sitting. */
export async function logOpen(q: Q, staffId: string, patient: string) {
  await q.query("insert into clinic.audit (staff_id, action, patient_id) select $1, 'patient.open', $2 where not exists (select 1 from clinic.audit where staff_id = $1 and patient_id = $2 and action = 'patient.open' and at > now() - interval '30 minutes')", [staffId, patient]);
}

/**
 * Where a visitor calls from. Behind one address of an Iranian mobile carrier there are thousands of people, so an address
 * alone never says who someone is, and never stands in one person's way for what another did right. In the new kind of
 * address the first half belongs to one line and the rest changes at will, so only the first half counts.
 */
export function addressOf(headers: Headers) {
  const ip = (headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0] ?? "").trim().toLowerCase() || "unknown", v4 = /(?:^|:)(\d+\.\d+\.\d+\.\d+)$/.exec(ip)?.[1];
  if (v4 || !ip.includes(":")) return v4 ?? ip;
  const [head = "", tail] = ip.split("::"), left = head ? head.split(":") : [], right = tail ? tail.split(":") : [];
  return [...left, ...(tail === undefined ? [] : Array.from({ length: Math.max(0, 8 - left.length - right.length) }, () => "0")), ...right].slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":");
}
/** A stable, unreadable stand-in for that address, for counting tries. */
export const visitorKey = (headers: Headers) => sha(`${process.env.DATABASE_URL ?? ""}|${addressOf(headers)}`).slice(0, 32);

/** True while this key has been used no more than `max` times in the last `minutes`. Counted before it is judged, so that many at once are still only so many. */
export async function allow(q: Q, key: string, max: number, minutes: number) {
  await q.query("delete from clinic.attempts where at < now() - interval '1 day'");
  // Far past the limit there is nothing more to write down.
  await q.query("insert into clinic.attempts (key) select $1 where (select count(*) from clinic.attempts where key = $1 and at > now() - make_interval(mins => $2)) <= $3::int * 3", [key, minutes, max]);
  return (await one<{ n: number }>(q, "select count(*)::int as n from clinic.attempts where key = $1 and at > now() - make_interval(mins => $2)", [key, minutes]))!.n <= max;
}
/** That try was right, so it does not count. What is limited is guessing, and nobody who shares an address pays for those who got in. */
export const giveBack = (q: Q, ...keys: string[]) => q.query("delete from clinic.attempts a using (select distinct on (key) ctid from clinic.attempts where key = any($1) order by key, at desc) x where a.ctid = x.ctid", [keys]).then(() => {}, () => {});
