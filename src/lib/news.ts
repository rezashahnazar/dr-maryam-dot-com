/** Whether someone wants to hear from the clinic about anything beyond their own visits. A yes is theirs to give and to take back. */
import type { Q } from "./db";

export const setNews = (q: Q, patient: string, on: boolean) => q.query("update clinic.patients set news = $2, news_at = case when news is distinct from $2 then now() else news_at end, updated_at = now() where id = $1 and news is distinct from $2", [patient, on]);
