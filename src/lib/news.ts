/** Whether someone wants to hear from the clinic about anything beyond their own visits. A yes is theirs to give and to take back. */
import { mayOpen } from "./access";
import { one, transaction, type Db, type Q } from "./db";
import { readEmail } from "./input";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

/** One address can stand on several records of a family, and a no holds for the address. Saving a record without changing it says nothing. */
export async function setNews(q: Q, patient: string, on: boolean) {
  const was = await one<{ email: string | null }>(q, "update clinic.patients set news = $2, news_at = now(), updated_at = now() where id = $1 and news is distinct from $2 returning email", [patient, on]);
  if (on || !was?.email) return;
  await q.query("update clinic.patients set news = false, news_at = now(), updated_at = now() where email = $1 and news", [was.email]);
  await q.query("update clinic.outbox set status = 'dropped' where email = $1 and kind in ('campaign', 'club') and (status = 'waiting' or (status = 'handed' and send_at > now()))", [was.email]);
}
/** What someone said when they were asked at the desk. A no is kept too, so that nobody asks them again. */
export async function answerNews(db: Db, s: Staff, patient: string, yes: boolean, email = "") {
  await mayOpen(db, s, patient);
  const p = (await one<{ email: string | null }>(db, "select email from clinic.patients where id = $1", [patient]))!, given = email.trim() ? readEmail(email) : p.email;
  if (email.trim() && !given) throw new Refused("نشانی ایمیل درست نیست.");
  if (yes && !given) throw new Refused("ایمیلش را هم بنویسید؛ خبرها با ایمیل می‌رود.");
  await transaction(db, async (q) => {
    await q.query("update clinic.patients set email = coalesce(email, $2), news_at = now(), updated_at = now() where id = $1", [patient, given]);
    await setNews(q, patient, yes);
    await log(q, s.id, "patient.news", { patient, detail: { yes } });
  });
}
