/** Whether someone wants to hear from the clinic about anything beyond their own visits. A yes is theirs to give and to take back. */
import type { Q } from "./db";

export async function setNews(q: Q, patient: string, on: boolean) {
  await q.query("update clinic.patients set news = $2, news_at = now(), updated_at = now() where id = $1 and news is distinct from $2", [patient, on]);
  if (!on) await q.query("update clinic.outbox o set status = 'dropped' from clinic.patients p where p.id = $1 and o.email = p.email and o.kind in ('campaign', 'club') and (o.status = 'waiting' or (o.status = 'handed' and o.send_at > now()))", [patient]);
}
