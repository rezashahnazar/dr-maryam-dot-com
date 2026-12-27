/** Signing in with a face or a fingerprint. The device keeps the secret half; here is only what checks it. */
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse, type AuthenticationResponseJSON, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { many, one, type Db, type Q } from "./db";
import { Refused } from "./refused";
import { log, openSession, sha, type Staff } from "./staff";

export type Passkey = { id: string; label: string; created_at: Date; used_at: Date | null };
export const passkeysOf = (q: Q, staff: string) => many<Passkey>(q, "select id, label, created_at, used_at from clinic.passkeys where staff_id = $1 order by created_at", [staff]);

/** The site a key belongs to. With or without www, it is the same site. */
const place = (origin: string) => { const u = new URL(origin); return { origin: u.origin, id: u.hostname.replace(/^www\./, "") }; };
const MINUTES = 5;
/** A question is answered once, and only for a few minutes. */
async function remember(q: Q, challenge: string, staff: string | null) {
  await q.query("delete from clinic.challenges where until < now()");
  await q.query("insert into clinic.challenges (hash, staff_id, until) values ($1, $2, now() + make_interval(mins => $3))", [sha(challenge), staff, MINUTES]);
}
const spend = async (q: Q, challenge: string, staff: string | null) => Boolean(await one(q, "delete from clinic.challenges where hash = $1 and until > now() and staff_id is not distinct from $2 returning hash", [sha(challenge), staff]));

export async function askNew(db: Db, s: Staff, origin: string) {
  const { id } = place(origin), mine = await passkeysOf(db, s.id);
  if (mine.length >= 10) throw new Refused("اول یکی از دستگاه‌های قبلی را بردارید.");
  const o = await generateRegistrationOptions({ rpName: "مطب دکتر مریم", rpID: id, userID: new TextEncoder().encode(s.id), userName: s.name, userDisplayName: s.name, excludeCredentials: mine.map((k) => ({ id: k.id })), authenticatorSelection: { residentKey: "required", userVerification: "required" } });
  await remember(db, o.challenge, s.id);
  return o;
}
export async function addKey(db: Db, s: Staff, origin: string, response: RegistrationResponseJSON, label: string) {
  const p = place(origin);
  const v = await verifyRegistrationResponse({ response, expectedChallenge: (c) => spend(db, c, s.id), expectedOrigin: p.origin, expectedRPID: p.id, requireUserVerification: true }).catch(() => null);
  if (!v?.verified) throw new Refused("ثبت نشد. دوباره امتحان کنید.");
  const { credential: c } = v.registrationInfo;
  await db.query("insert into clinic.passkeys (id, staff_id, public_key, counter, transports, label) values ($1, $2, $3, $4, $5, $6) on conflict (id) do nothing", [c.id, s.id, Buffer.from(c.publicKey), c.counter, c.transports ?? [], label.trim().slice(0, 60) || "دستگاه"]);
  await log(db, s.id, "passkey.add", { detail: { label: label.trim().slice(0, 60) } });
}
export async function dropKey(db: Db, s: Staff, id: string) {
  await db.query("delete from clinic.passkeys where id = $1 and staff_id = $2", [id, s.id]);
  await log(db, s.id, "passkey.drop");
}

/** Names nobody: the device itself offers the accounts it knows. */
export async function askSignIn(db: Db, origin: string) {
  const o = await generateAuthenticationOptions({ rpID: place(origin).id, userVerification: "required" });
  await remember(db, o.challenge, null);
  return o;
}
/** A session for whoever holds the key, or null. */
export async function signInWithKey(db: Db, origin: string, response: AuthenticationResponseJSON): Promise<string | null> {
  const p = place(origin);
  const k = typeof response?.id === "string" ? await one<{ id: string; staff_id: string; public_key: Buffer | Uint8Array; counter: number; transports: string[] }>(db, "select k.id, k.staff_id, k.public_key, k.counter, k.transports from clinic.passkeys k join clinic.staff s on s.id = k.staff_id where k.id = $1 and s.active and s.password is not null", [response.id]) : undefined;
  if (!k) return null;
  const v = await verifyAuthenticationResponse({ response, expectedChallenge: (c) => spend(db, c, null), expectedOrigin: p.origin, expectedRPID: p.id, requireUserVerification: true, credential: { id: k.id, publicKey: new Uint8Array(k.public_key), counter: k.counter, transports: k.transports as never } }).catch(() => null);
  if (!v?.verified) return null;
  await db.query("update clinic.passkeys set counter = $2, used_at = now() where id = $1", [k.id, v.authenticationInfo.newCounter]);
  const token = await openSession(db, k.staff_id);
  await log(db, k.staff_id, "signin", { detail: { passkey: true } });
  return token;
}
