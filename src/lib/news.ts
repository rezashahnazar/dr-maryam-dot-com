/** Whether someone wants to hear from the clinic about anything beyond their own visits. A yes is theirs to give and to take back. */
import { one, type Q } from "./db";

/** One address can stand on several records of a family, and a no holds for the address. Saving a record without changing it says nothing. */
export async function setNews(q: Q, patient: string, on: boolean) {
  const was = await one<{ email: string | null }>(q, "update clinic.patients set news = $2, news_at = now(), updated_at = now() where id = $1 and news is distinct from $2 returning email", [patient, on]);
  if (on || !was?.email) return;
  await q.query("update clinic.patients set news = false, news_at = now(), updated_at = now() where email = $1 and news", [was.email]);
  await q.query("update clinic.outbox set status = 'dropped' where email = $1 and kind in ('campaign', 'club') and (status = 'waiting' or (status = 'handed' and send_at > now()))", [was.email]);
}
