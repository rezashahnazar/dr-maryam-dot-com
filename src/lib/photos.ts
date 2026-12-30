/** Patient photos. Each is encrypted with its patient's own key, then kept in private storage. */
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { doctorOnly, mayOpen, needClinical } from "./access";
import { isId, many, one, type Db, type Q } from "./db";
import { demo } from "./mode";
import { note } from "./note";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

export const angles = { front: "روبه‌رو", right45: "سه‌رخ راست", left45: "سه‌رخ چپ", right: "نیم‌رخ راست", left: "نیم‌رخ چپ", detail: "نمای نزدیک" } as const;
export type Angle = keyof typeof angles;
export type Photo = { id: string; angle: Angle; width: number; height: number; at: Date; by: string | null; visit_id: string | null };
export const MAX_BYTES = 3_500_000;

const inStore = () => !demo() && Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const tag = (id: string, what: string) => Buffer.from(`${what}:${id}`);
export function seal(key: Buffer, id: string, plain: Buffer, what = "photo") {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(tag(id, what));
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}
export function unseal(key: Buffer, id: string, sealed: Buffer, what = "photo") {
  const d = createDecipheriv("aes-256-gcm", key, sealed.subarray(0, 12));
  d.setAAD(tag(id, what));
  d.setAuthTag(sealed.subarray(12, 28));
  return Buffer.concat([d.update(sealed.subarray(28)), d.final()]);
}
async function keyOf(q: Q, patient: string) {
  await q.query("insert into clinic.photo_keys (patient_id, key) values ($1, $2) on conflict do nothing", [patient, randomBytes(32)]);
  return Buffer.from((await one<{ key: Uint8Array }>(q, "select key from clinic.photo_keys where patient_id = $1", [patient]))!.key);
}

export const photosOf = (q: Q, patient: string) =>
  many<Photo>(q, "select f.id, f.angle, f.width, f.height, f.at, s.name as by, f.visit_id from clinic.photos f left join clinic.staff s on s.id = f.staff_id where f.patient_id = $1 and f.removed_at is null order by f.at desc", [patient]);

export const isJpeg = (b: Buffer) => b.length > 1000 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
export async function addPhoto(db: Db, s: Staff, d: { /** Given by the device that took it, so sending it twice keeps one. */ id?: string; patient: string; visit: string | null; angle: string; width: number; height: number; bytes: Buffer }) {
  needClinical();
  await mayOpen(db, s, d.patient);
  if (s.role === "admin") throw new Refused("این کار با شما نیست.");
  if (!(d.angle in angles) || !isJpeg(d.bytes) || d.bytes.length > MAX_BYTES) throw new Refused("عکس خوانده نشد. دوباره بگیرید.");
  const care = await one<{ given: boolean }>(db, "select given from clinic.consents where patient_id = $1 and kind = 'care' order by at desc limit 1", [d.patient]);
  if (!care?.given) throw new Refused("اول رضایت بیمار برای عکس پرونده را ثبت کنید.");
  const id = isId(d.id) ? d.id : randomUUID(), before = await one<{ patient_id: string }>(db, "select patient_id from clinic.photos where id = $1", [id]);
  if (before) { if (before.patient_id !== d.patient) throw new Refused("عکس خوانده نشد. دوباره بگیرید."); return id; }
  const sealed = seal(await keyOf(db, d.patient), id, d.bytes), path = await store(id, sealed);
  const made = await one(db, "insert into clinic.photos (id, patient_id, visit_id, angle, width, height, path, bytes, staff_id) values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (id) do nothing returning 1", [id, d.patient, isId(d.visit) ? d.visit : null, d.angle, d.width, d.height, path, path ? null : sealed, s.id]);
  if (made) await log(db, s.id, "photo.add", { patient: d.patient, detail: { angle: d.angle } });
  return id;
}

export async function store(id: string, sealed: Buffer, folder = "photos") {
  if (inStore()) {
    const { put } = await import("@vercel/blob");
    return (await put(`${folder}/${id}`, sealed, { access: "private", contentType: "application/octet-stream", addRandomSuffix: false, allowOverwrite: true, abortSignal: AbortSignal.timeout(40_000) })).pathname;
  }
  if (process.env.VERCEL && !demo()) throw new Refused("محل نگهداری عکس وصل نیست.");
  return null;
}
export async function sealedOf(f: { path: string | null; bytes: Uint8Array | null }) {
  if (f.bytes) return Buffer.from(f.bytes);
  if (!f.path) return null;
  const { get } = await import("@vercel/blob");
  const res = await get(f.path, { access: "private", abortSignal: AbortSignal.timeout(25_000) });
  return res?.stream ? Buffer.from(await new Response(res.stream).arrayBuffer()) : null;
}

/* Between the two copies of the clinic a photo travels as it is stored: encrypted. Photos of paper bills travel with them. */
export const missingPhotos = async (q: Q, patients = true) => (await many<{ id: string }>(q, "select id from (select id, at from clinic.photos where $1 and path is null and bytes is null and removed_at is null union all select id, at from clinic.papers where path is null and bytes is null and removed_at is null) x order by at desc limit 40", [patients])).map((r) => r.id);
const ofPaper = async (q: Q, id: string) => Boolean(isId(id) && (await one(q, "select 1 from clinic.papers where id = $1", [id])));
/** Without `patients`, only papers: the other side may not hold health records yet. */
export async function sealedPhoto(q: Q, id: string, patients = true) {
  const table = (await ofPaper(q, id)) ? "papers" : "photos";
  if (table === "photos" && !patients) return null;
  const f = isId(id) ? await one<{ path: string | null; bytes: Uint8Array | null }>(q, `select path, bytes from clinic.${table} where id = $1 and removed_at is null`, [id]) : undefined;
  return f ? sealedOf(f) : null;
}
export async function keepSealed(q: Q, id: string, sealed: Buffer, patients = true) {
  const table = (await ofPaper(q, id)) ? "papers" : "photos";
  if (table === "photos" && !patients) return false;
  if (!isId(id) || sealed.length < 1000 || sealed.length > MAX_BYTES + 100 || !(await one(q, `select 1 from clinic.${table} where id = $1 and path is null and bytes is null and removed_at is null`, [id]))) return false;
  const path = await store(id, sealed, table);
  await q.query(`update clinic.${table} set path = $2, bytes = $3 where id = $1`, [id, path, path ? null : sealed]);
  return true;
}
/** Photos removed on the other side are deleted here too. */
export async function dropRemoved(q: Q) {
  for (const table of ["photos", "papers"] as const) for (const f of await many<{ id: string; path: string | null }>(q, `select id, path from clinic.${table} where removed_at is not null and (path is not null or bytes is not null) limit 100`)) {
    if (f.path) await drop(q, f.id, f.path, table); else await q.query(`update clinic.${table} set bytes = null where id = $1`, [f.id]);
  }
}
async function drop(q: Q, id: string, path: string, table: "photos" | "papers" = "photos") {
  await (await import("@vercel/blob")).del(path, { abortSignal: AbortSignal.timeout(15_000) });
  await q.query(`update clinic.${table} set path = null, bytes = null where id = $1`, [id]);
}

/** The doctor opens any photo. An assistant sees one only on the day it was taken, to check that it is sharp. */
export async function readPhoto(db: Db, s: Staff, id: string) {
  needClinical();
  const f = isId(id) ? await one<{ patient_id: string; path: string | null; bytes: Uint8Array | null; fresh: boolean }>(db, "select patient_id, path, bytes, at > now() - interval '12 hours' as fresh from clinic.photos where id = $1 and removed_at is null", [id]) : undefined;
  if (!f) throw new Refused("عکس پیدا نشد.");
  await mayOpen(db, s, f.patient_id);
  if (s.role !== "doctor" && !(s.role === "assistant" && f.fresh)) throw new Refused("این عکس را فقط پزشک می‌بیند.");
  const sealed = await sealedOf(f);
  if (!sealed) throw new Refused("این عکس هنوز از مطب نرسیده است.");
  return { patient: f.patient_id, bytes: unseal(await keyOf(db, f.patient_id), id, sealed) };
}
export async function removePhoto(db: Db, s: Staff, id: string) {
  needClinical();
  doctorOnly(s);
  const f = isId(id) ? await one<{ patient_id: string; path: string | null }>(db, "select patient_id, path from clinic.photos where id = $1 and removed_at is null", [id]) : undefined;
  if (!f) throw new Refused("عکس پیدا نشد.");
  // Out of the record first. If the store does not answer now, the morning's work deletes the picture itself.
  await db.query("update clinic.photos set removed_at = now(), bytes = null where id = $1", [id]);
  if (f.path) await drop(db, id, f.path).catch((e) => note("A removed photo is still in the store", e));
  await log(db, s.id, "photo.remove", { patient: f.patient_id });
}
