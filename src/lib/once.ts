/** The same press of a button, sent twice, is done once. */
import { isId, isUnsure, one, type Q } from "./db";
import { note } from "./note";
import { Refused } from "./refused";

const WAIT = 12, STEP = 250;
export async function once<T>(q: Q, staff: string, key: unknown, work: () => Promise<T>): Promise<T> {
  if (!isId(key)) return work();
  const mine = await one(q, "insert into clinic.once (key, staff_id) values ($1, $2) on conflict do nothing returning 1", [key, staff]);
  if (!mine) {
    // The first one may still be at work.
    let old = false;
    for (let i = 0; i < WAIT; i++) {
      const row = await one<{ answer: T | null; old: boolean }>(q, "select answer, at < now() - interval '2 minutes' as old from clinic.once where key = $1 and staff_id = $2", [key, staff]);
      if (row?.answer) return row.answer;
      if (!row || (old = row.old)) break;
      await new Promise((r) => setTimeout(r, STEP));
    }
    // Whoever began it stopped in the middle, and only the page can tell how far it came.
    throw new Refused(old ? "معلوم نیست بار قبل ثبت شده باشد. صفحه را تازه کنید و اگر نبود، دوباره ثبت کنید." : "این کار در حال ثبت است. چند لحظه بعد نگاه کنید.");
  }
  let out: T;
  try { out = await work(); } catch (e) {
    // Nothing was done, so the same key may try again. Where nobody knows, the key stays, and a second press looks first.
    if (!isUnsure(e)) await q.query("delete from clinic.once where key = $1", [key]).catch(() => {});
    throw e;
  }
  // A copy of someone's record, or a secret link, is not kept here. The work is done whether or not this can be written.
  const { text: _t, data: _d, link: _l, ...plain } = (out ?? {}) as Record<string, unknown>;
  await q.query("update clinic.once set answer = $2::jsonb where key = $1", [key, JSON.stringify(plain)]).catch((e) => note("An answer was not kept", e));
  return out;
}
export const forgetOnce = (q: Q) => q.query("delete from clinic.once where at < now() - interval '2 days'");
