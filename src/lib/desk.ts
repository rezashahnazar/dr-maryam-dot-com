/** Sign-in for the reception desk. One password for both offices, and one for each reception, set as environment variables. */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type pg from "pg";
import { officeIds, type OfficeId } from "@/content/practice";

export type Scope = "all" | OfficeId;
export const MIN_PASSWORD = 10;
export const HOURS = 12;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const set = (): readonly [Scope, string | undefined][] => [
  ["all", process.env.DESK_PASSWORD],
  ["karaj", process.env.DESK_PASSWORD_KARAJ],
  ["tehran", process.env.DESK_PASSWORD_TEHRAN],
];
const passwordOf = (scope: Scope) => set().find(([s, p]) => s === scope && p && p.length >= MIN_PASSWORD)?.[1];
export const deskReady = () => set().some(([s]) => passwordOf(s));
/** True when every office has someone who can read its requests. */
export const everyOfficeHasDesk = () => Boolean(passwordOf("all")) || officeIds.every((id) => passwordOf(id));
export const officesOf = (scope: Scope): readonly OfficeId[] => (scope === "all" ? officeIds : [scope]);

export function scopeFor(password: string): Scope | null {
  const given = Buffer.from(sha(password));
  let found: Scope | null = null;
  // Every password is compared, so the time taken says nothing.
  for (const [scope] of set()) {
    const real = passwordOf(scope);
    if (real && timingSafeEqual(given, Buffer.from(sha(real)))) found ??= scope;
  }
  return found;
}

/** Changing a password ends the sessions that used it. */
const mark = (scope: Scope) => sha(`mark:${passwordOf(scope) ?? ""}`).slice(0, 24);

export async function signIn(p: pg.Pool, password: string) {
  const scope = scopeFor(password);
  if (!scope) return null;
  const token = randomBytes(32).toString("base64url");
  await p.query("delete from clinic.sessions where expires_at < now()");
  await p.query("insert into clinic.sessions (token_hash, scope, password_mark, expires_at) values ($1, $2, $3, now() + make_interval(hours => $4))", [sha(token), scope, mark(scope), HOURS]);
  return token;
}

export async function sessionScope(p: pg.Pool, token: string): Promise<Scope | null> {
  const { rows } = await p.query<{ scope: Scope; password_mark: string }>("select scope, password_mark from clinic.sessions where token_hash = $1 and expires_at > now()", [sha(token)]);
  const s = rows[0];
  return s && passwordOf(s.scope) && mark(s.scope) === s.password_mark ? s.scope : null;
}

export const signOut = (p: pg.Pool, token: string) => p.query("delete from clinic.sessions where token_hash = $1", [sha(token)]);

/** A stable, unreadable stand-in for a visitor's address, for counting tries. */
export const visitorKey = (headers: Headers) =>
  sha(`${process.env.DATABASE_URL ?? ""}|${headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown"}`).slice(0, 32);
