/** The few facts about the practice that only the doctor knows. The site says only what is written here. */
import { cache } from "react";
import type { OfficeId } from "@/content/practice";
import { latinDigits } from "./days";
import { hasDb, one, pool, type Db, type Q } from "./db";
import { Refused } from "./refused";
import { orElse } from "./soon";
import { log, type Staff } from "./staff";

export type Facts = { unit: Partial<Record<OfficeId, string>>; visit: number | null; council: string | null; english: boolean };
const none: Facts = { unit: {}, visit: null, council: null, english: false };
/** What a visit costs, written out, or nothing while she has not said. */
export const visitFee = (f: Facts, lang: "fa" | "en") => (f.visit ? (lang === "fa" ? `${f.visit.toLocaleString("fa-IR")} تومان` : `${f.visit.toLocaleString("en-US")} tomans`) : null);
export const factsOf = async (q: Q): Promise<Facts> => ({ ...none, ...(await one<{ value: Partial<Facts> }>(q, "select value from clinic.settings where key = 'facts'"))?.value });
/** Read once for each page built, and never in the way of one. */
export const publicFacts = cache(async (): Promise<Facts> => (hasDb() ? orElse("Could not read the facts", factsOf(pool()), none) : none));

export async function saveFacts(db: Db, s: Staff, x: { karaj: string; tehran: string; visit: string; council: string; english: boolean }) {
  if (s.role === "assistant") throw new Refused("این کار با شما نیست.");
  const plain = (v: string) => latinDigits(v).trim(), unit = (v: string) => { const n = plain(v); if (n && !/^\d{1,5}$/.test(n)) throw new Refused("واحد را فقط با عدد بنویسید."); return n || undefined; };
  const council = plain(x.council), visit = plain(x.visit).replace(/[,،٬\s]/g, "");
  if (council && !/^\d{3,8}$/.test(council)) throw new Refused("شماره‌ی نظام پزشکی را فقط با عدد بنویسید.");
  if (visit && (!/^\d{4,8}$/.test(visit) || Number(visit) < 10_000)) throw new Refused("هزینه‌ی ویزیت را کامل و به تومان بنویسید.");
  const v: Facts = { unit: { karaj: unit(x.karaj), tehran: unit(x.tehran) }, visit: visit ? Number(visit) : null, council: council || null, english: x.english };
  await db.query("insert into clinic.settings (key, value) values ('facts', $1) on conflict (key) do update set value = excluded.value, at = now()", [JSON.stringify(v)]);
  await log(db, s.id, "facts.save");
}
