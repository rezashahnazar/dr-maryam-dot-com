/** Before and after, on the public site. Each picture is a cropped copy the doctor chose, with written consent. */
import { cache } from "react";
import { bySlug } from "@/content/treatments";
import { doctorOnly } from "./access";
import { hasDb, isId, many, one, pool, transaction, type Db, type Q } from "./db";
import { demo } from "./mode";
import { Refused } from "./refused";
import { orElse } from "./soon";
import { log, type Staff } from "./staff";

export type Pair = { id: string; treatment: string; caption: string | null; apart: string; width: number; height: number };
export type Kept = Pair & { patient_id: string | null; patient: string | null; published_at: Date; withdrawn_at: Date | null };
export const SHAPE = { width: 960, height: 1200 } as const;
export const PAIR_MAX = 700_000;

const cols = "g.id, g.treatment, g.caption, g.apart, g.width, g.height";
/** What visitors see. A pair whose patient has since taken back consent is never among them. */
const open = "g.withdrawn_at is null and (g.patient_id is null or (select c.given from clinic.consents c where c.patient_id = g.patient_id and c.kind = 'publication' order by c.at desc limit 1) is not false)";
export const published = (q: Q, treatment?: string) => many<Pair>(q, `select ${cols} from clinic.gallery g where ${open} and ($1::text is null or g.treatment = $1) order by g.published_at desc limit 60`, [treatment ?? null]);
export const everyPair = (q: Q) => many<Kept>(q, `select ${cols}, g.patient_id, p.name as patient, g.published_at, g.withdrawn_at from clinic.gallery g left join clinic.patients p on p.id = g.patient_id order by g.withdrawn_at is not null, g.published_at desc limit 200`);
export async function pairBytes(q: Q, id: string, side: string, s?: Staff) {
  if (!isId(id) || (side !== "before" && side !== "after")) return null;
  const row = await one<{ bytes: Uint8Array }>(q, `select g.${side} as bytes from clinic.gallery g where g.id = $1 and ${s?.role === "doctor" ? "true" : open}`, [id]);
  return row ? new Uint8Array(row.bytes) : null;
}

/** The line under the pictures. The demo says what its own pictures are. */
export const pairNote = () => (demo() ? "این عکس‌ها ساختگی‌اند و فقط برای نمایش برنامه‌اند." : "با رضایت کتبی بیمار و بدون ویرایش. نتیجه در هر فرد فرق می‌کند.");

const allPairs = cache(async (): Promise<Pair[]> => (hasDb() ? orElse("Could not read the pictures", published(pool()), []) : []));
/** For the pages of the site, read once for each page built. Empty when there is no database, or when it cannot be read. */
export const sitePairs = async (treatment?: string) => (await allPairs()).filter((p) => !treatment || p.treatment === treatment);

const isJpeg = (b: Buffer) => b.length > 1000 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
/** Phones write the place and time into a picture. The page redraws each one, so nothing of that should be left. */
const carriesTags = (b: Buffer) => b.subarray(0, 4000).includes("Exif\0") || b.subarray(0, 4000).includes("http://ns.adobe.com/xap");
export async function publish(db: Db, s: Staff, d: { id?: string; patient: string | null; treatment: string; apart: string; caption: string; before: Buffer; after: Buffer; consent: boolean; nameless: boolean; untouched: boolean }) {
  doctorOnly(s);
  if (!bySlug(d.treatment)) throw new Refused("درمان را انتخاب کنید.");
  if (d.apart.trim().length < 2) throw new Refused("بنویسید بین دو عکس چقدر فاصله است.");
  if (!d.consent || !d.nameless || !d.untouched) throw new Refused("هر سه مورد را تأیید کنید.");
  for (const b of [d.before, d.after]) if (!isJpeg(b) || b.length > PAIR_MAX || carriesTags(b)) throw new Refused("عکس خوانده نشد. دوباره انتخاب کنید.");
  return transaction(db, async (c) => {
    if (d.patient) {
      const ok = isId(d.patient) ? await one<{ given: boolean }>(c, "select given from clinic.consents where patient_id = $1 and kind = 'publication' order by at desc limit 1", [d.patient]) : undefined;
      if (!ok?.given) throw new Refused("اول رضایت «انتشار» را در پرونده‌ی بیمار ثبت کنید.");
    }
    // The same pair sent again, because the answer to the first time was lost.
    if (isId(d.id) && (await one(c, "select 1 from clinic.gallery where id = $1", [d.id]))) return d.id;
    const { id } = (await one<{ id: string }>(c, "insert into clinic.gallery (id, patient_id, treatment, caption, apart, width, height, before, after, consent, staff_id) values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id",
      [isId(d.id) ? d.id : null, d.patient, d.treatment, d.caption.trim().slice(0, 160) || null, d.apart.trim().slice(0, 40), SHAPE.width, SHAPE.height, d.before, d.after, d.patient ? "record" : "paper", s.id]))!;
    await log(c, s.id, "gallery.add", { patient: d.patient ?? undefined, detail: { treatment: d.treatment } });
    return id;
  });
}
/** Takes a pair off the site and deletes both pictures. */
export async function withdraw(db: Db, s: Staff, id: string) {
  doctorOnly(s);
  const row = isId(id) ? await one<{ patient_id: string | null }>(db, "update clinic.gallery set withdrawn_at = now(), before = '', after = '' where id = $1 and withdrawn_at is null returning patient_id", [id]) : undefined;
  if (!row) throw new Refused("این مورد قبلاً برداشته شده است.");
  await log(db, s.id, "gallery.withdraw", { patient: row.patient_id ?? undefined });
}
/** Runs when a patient takes back consent to publish. */
export async function withdrawAll(q: Q, patient: string) {
  const { rows } = await q.query<{ id: string }>("update clinic.gallery set withdrawn_at = now(), before = '', after = '' where patient_id = $1 and withdrawn_at is null returning id", [patient]);
  return rows.length;
}
