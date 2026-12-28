/**
 * Notifications of the browser itself, with the page closed. The key pair that proves they come from this clinic is made
 * once, on the server, and lies in the settings beside the other secrets it makes for itself. What travels is sealed for
 * one browser; the companies that carry it cannot read it, and even so it holds no name, no day and no treatment.
 */
import { createHash } from "node:crypto";
import { generateRequestDetails, generateVAPIDKeys } from "web-push";
import type { Lang } from "@/content/lang";
import { isId, many, one, type Q } from "./db";
import { call, LineDown, askedToWait } from "./line";
import { demo } from "./mode";
import { ORIGIN } from "./origin";
import { Refused } from "./refused";

/** Only the copy on the internet rings phones, and never the demo. */
export const pushOn = () => !demo() && process.env.CLINIC_HUB !== "1";

type Keys = { publicKey: string; privateKey: string };
const kept = async (q: Q) => (await one<{ value: Keys }>(q, "select value from clinic.settings where key = 'push.keys'"))?.value;
/** Two first visitors at the same moment get the same pair: whichever was written first stands. */
export async function keysOf(q: Q): Promise<Keys> {
  const have = await kept(q);
  if (have) return have;
  const { publicKey, privateKey } = generateVAPIDKeys();
  await q.query("insert into clinic.settings (key, value) values ('push.keys', $1) on conflict (key) do nothing", [JSON.stringify({ publicKey, privateKey })]);
  return (await kept(q))!;
}

/* who agreed */
export type Sub = { endpoint: string; keys: { p256dh: string; auth: string } };
/**
 * Someone who booked is known only by that visit until they stand at the desk: anyone can type another person's name and
 * number. So a phone that agreed after booking hears about that visit, and about the person once they have come.
 */
export type Holder = { staff?: string | null; patient?: string | null; visit?: string | null };
/** Whose device it is, as a condition on `u`. The three values go to places n, n+1 and n+2. */
export const theirs = (n: number) => `(u.staff_id = $${n}::uuid or u.patient_id = $${n + 1}::uuid or u.visit_id = $${n + 2}::uuid)`;
const ids = (w: Holder) => [w.staff ?? null, w.patient ?? null, w.visit ?? null];
/** The browser hands us an address to call. Only the push services of the browsers themselves are ever called. */
const SERVICES = /^https:\/\/(?:fcm\.googleapis\.com|jmt17\.google\.com|(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)\/\S+$/;
export function readSub(x: unknown): Sub | null {
  const s = x as Partial<Sub> | null, k = s?.keys;
  if (typeof s?.endpoint !== "string" || s.endpoint.length > 1000 || !SERVICES.test(s.endpoint) || typeof k?.p256dh !== "string" || typeof k?.auth !== "string") return null;
  const point = Buffer.from(k.p256dh, "base64url"), auth = Buffer.from(k.auth, "base64url");
  return point.length === 65 && point[0] === 4 && auth.length === 16 ? { endpoint: s.endpoint, keys: { p256dh: k.p256dh, auth: k.auth } } : null;
}
const DEVICES = 8;
/** One browser belongs to one person at a time: whoever turns it on last. */
export async function keepPush(q: Q, who: Holder, sub: Sub, x: { label?: string; lang?: Lang; /** For a computer several people use: only while this session lasts. */ session?: string | null } = {}) {
  const { publicKey } = await keysOf(q);
  const row = await one<{ id: string }>(q, `insert into clinic.pushes (staff_id, patient_id, visit_id, endpoint, p256dh, auth, made_with, label, lang, session_hash) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    on conflict (endpoint) do update set staff_id = excluded.staff_id, patient_id = excluded.patient_id, visit_id = excluded.visit_id, p256dh = excluded.p256dh, auth = excluded.auth, made_with = excluded.made_with, label = excluded.label, lang = excluded.lang, session_hash = excluded.session_hash, created_at = now(), ended_at = null, why = null returning id`,
  [...ids(who), sub.endpoint, sub.keys.p256dh, sub.keys.auth, publicKey, (x.label ?? "").replace(/[^\p{L}\p{N}\p{M}\u200c .،()-]/gu, "").slice(0, 60), x.lang ?? "fa", x.session ?? null]);
  await q.query(`update clinic.pushes set ended_at = now(), why = 'many' where id in (select u.id from clinic.pushes u where u.ended_at is null and ${theirs(1)} order by u.created_at desc offset ${DEVICES})`, ids(who));
  return row!.id;
}
export const endPush = (q: Q, id: string, why = "off") => (isId(id) ? q.query("update clinic.pushes set ended_at = now(), why = $2 where id = $1 and ended_at is null", [id, why]) : Promise.resolve());
/** The browser changed its own address, and says so with the old one, which nobody else knows. */
export async function renewPush(q: Q, old: string, sub: Sub) {
  if (old === sub.endpoint) return true;
  // The new one may have been told to us already by a page that was open.
  await q.query("delete from clinic.pushes where endpoint = $1 and exists (select 1 from clinic.pushes where endpoint = $2 and ended_at is null)", [sub.endpoint, old]);
  return Boolean(await one(q, "update clinic.pushes set endpoint = $2, p256dh = $3, auth = $4 where endpoint = $1 and ended_at is null returning 1", [old, sub.endpoint, sub.keys.p256dh, sub.keys.auth]));
}
/** A shared computer counts only while the person who turned it on is still signed in there. */
export const alive = (x = "u") => `${x}.ended_at is null and (${x}.session_hash is null or exists (select 1 from clinic.sessions y where y.token_hash = ${x}.session_hash and y.expires_at > now()))`;
export type Device = { id: string; label: string; created_at: Date; used_at: Date | null; shared: boolean };
export const devicesOf = (q: Q, who: Holder) => many<Device>(q, `select u.id, u.label, u.created_at, u.used_at, u.session_hash is not null as shared from clinic.pushes u where ${theirs(1)} and ${alive()} order by u.created_at desc`, ids(who));
export async function dropDevice(q: Q, who: Holder, id: string) {
  if (!isId(id) || !(await one(q, `update clinic.pushes u set ended_at = now(), why = 'off' where u.id = $4 and ${theirs(1)} returning 1`, [...ids(who), id]))) throw new Refused("این دستگاه دیگر در فهرست نیست.");
}

/* ringing */
/** `u` is where a touch leads, `g` what it replaces on the screen, `k` the row it came from, by which the browser says it arrived. */
export type Bell = { t: string; b: string; u: string; g: string; k: string; l: Lang };
export type Ring = { ok: number; gone: number; wait: number | null };
/** To every device of one person. One that answers "gone" is never called again. */
export async function ring(q: Q, who: Holder, bell: Bell, o: { until: Date | null; urgent: "low" | "normal" | "high" }, now = new Date()): Promise<Ring> {
  const rows = await many<{ id: string; endpoint: string; p256dh: string; auth: string; made_with: string; lang: Lang }>(q, `select u.id, u.endpoint, u.p256dh, u.auth, u.made_with, u.lang from clinic.pushes u where ${theirs(1)} and ${alive()}`, ids(who)), out: Ring = { ok: 0, gone: 0, wait: null };
  if (!rows.length) return out;
  const keys = await keysOf(q), ttl = Math.round(Math.min(28 * 86400, Math.max(60, o.until ? (o.until.getTime() - now.getTime()) / 1000 : 86400)));
  // The service keeps only the newest of the same topic for a phone that is switched off.
  const topic = createHash("sha256").update(`${ids(who).join(" ")} ${bell.g}`).digest("base64url").slice(0, 32);
  await Promise.all(rows.map(async (d) => {
    const end = async (why: string) => { out.gone++; await q.query("update clinic.pushes set ended_at = now(), why = $2 where id = $1", [d.id, why]); };
    // Made with a key we no longer have, as after a database was put back from an old copy.
    if (d.made_with !== keys.publicKey) return end("key");
    try {
      const r = generateRequestDetails({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, JSON.stringify(bell), { vapidDetails: { subject: ORIGIN, publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: ttl, urgency: o.urgent, topic });
      // fetch counts the length itself.
      const { "Content-Length": _, ...headers } = r.headers;
      const res = await call(`push ${new URL(d.endpoint).hostname}`, d.endpoint, { method: "POST", headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, String(v)])), body: new Uint8Array(r.body), redirect: "error" }, { wait: 6_000, total: 9_000, tries: 2 });
      const wait = askedToWait(res.headers, now.getTime());
      await res.body?.cancel().catch(() => {});
      if (res.ok) { out.ok++; await q.query("update clinic.pushes set used_at = now() where id = $1", [d.id]); }
      else if (res.status === 404 || res.status === 410) await end("gone");
      // The browser's service does not accept our key for this address. Only turning it on again helps.
      else if (res.status === 401 || res.status === 403) await end("key");
      else { out.wait = Math.max(out.wait ?? 0, wait ?? 0); console.error("A push was not taken", res.status); }
    } catch (e) {
      out.wait ??= 0;
      if (!(e instanceof LineDown)) { console.error("A push could not be made", e instanceof Error ? e.name : e); await end("broken"); }
    }
  }));
  return out;
}
/** After three months nobody needs to know that a device once existed. */
export const forgetPushes = (q: Q) => q.query("delete from clinic.pushes where ended_at < now() - interval '90 days'");
