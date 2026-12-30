/** One letter after a visit, the same words to everyone, whether they were pleased or not. Nothing is offered for writing. */
import type { Lang } from "@/content/lang";
import { officeIds, type OfficeId } from "@/content/practice";
import { officeIn } from "@/content/said";
import { doctorOnly } from "./access";
import { addDays, today } from "./days";
import { many, one, transaction, type Db, type Q } from "./db";
import { reviewLetter, mailOn } from "./mail";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

export type Ask = { days: number } & Partial<Record<OfficeId, string>>;
export const reviewRules = async (q: Q): Promise<Ask> => ({ days: 3, ...(await one<{ value: Partial<Ask> }>(q, "select value from clinic.settings where key = 'reviews'"))?.value });
export async function saveReviews(db: Db, s: Staff, next: { days: number | null } & Record<OfficeId, string>) {
  if (s.role === "assistant") doctorOnly(s);
  const out: Ask = { days: next.days ?? 3 };
  if (out.days < 1 || out.days > 60) throw new Refused("تعداد روز باید بین ۱ و ۶۰ باشد.");
  for (const o of officeIds) {
    const u = next[o].trim();
    if (!u) continue;
    if (!/^https:\/\/(?:[a-z0-9-]+\.)*(?:google\.com|goo\.gl|g\.page|maps\.app\.goo\.gl|neshan\.org|balad\.ir|doctoreto\.com|paziresh24\.com)\/\S*$/i.test(u) || u.length > 400) throw new Refused("لینک صفحه‌ی مطب در گوگل، نشان، بلد، دکترتو یا پذیرش۲۴ را کامل بگذارید.");
    out[o] = u;
  }
  await db.query("insert into clinic.settings (key, value) values ('reviews', $1) on conflict (key) do update set value = excluded.value, at = now()", [JSON.stringify(out)]);
  await log(db, s.id, "reviews.save");
}
/** Once a year at most. Someone who has just reported a warning sign is asked after it is dealt with, not before. */
export async function askReviews(db: Db, day = today()) {
  if (!mailOn()) return 0;
  const r = await reviewRules(db), open = officeIds.filter((o) => r[o]);
  if (!open.length) return 0;
  const due = await many<{ id: string; name: string; email: string; office: OfficeId; lang: Lang }>(db, `select distinct on (p.id) p.id, p.name, coalesce(p.email, v.email) as email, v.office, v.lang from clinic.visits v join clinic.patients p on p.id = v.patient_id
    where v.status = 'done' and v.office = any($1) and v.day between $2 and $3 and coalesce(p.email, v.email) is not null and (p.review_asked_at is null or p.review_asked_at < now() - interval '1 year')
      and not exists (select 1 from clinic.checkins c where c.patient_id = p.id and c.feeling = 'warning' and c.seen_at is null) order by p.id, v.day desc limit 200`, [open, addDays(day, -r.days - 4), addDays(day, -r.days)]);
  let n = 0;
  for (const p of due) n += await transaction(db, async (c) => {
    if (!(await one(c, "update clinic.patients set review_asked_at = now() where id = $1 and (review_asked_at is null or review_asked_at < now() - interval '1 year') returning id", [p.id]))) return 0;
    return (await reviewLetter(c, p, officeIn(p.lang, p.office).phone, r[p.office]!)) ? 1 : 0;
  });
  return n;
}
