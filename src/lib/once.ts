/** The same press of a button, sent twice, is done once. */
import { isId, one, type Q } from "./db";
import { Refused } from "./refused";

const WAIT = 12, STEP = 250;
export async function once<T>(q: Q, staff: string, key: unknown, work: () => Promise<T>): Promise<T> {
  if (!isId(key)) return work();
  const mine = await one(q, "insert into clinic.once (key, staff_id) values ($1, $2) on conflict do nothing returning 1", [key, staff]);
  if (!mine) {
    // The first one may still be at work.
    for (let i = 0; i < WAIT; i++) {
      const row = await one<{ answer: T | null }>(q, "select answer from clinic.once where key = $1 and staff_id = $2", [key, staff]);
      if (row?.answer) return row.answer;
      if (!row) break;
      await new Promise((r) => setTimeout(r, STEP));
    }
    throw new Refused("این کار در حال ثبت است. چند لحظه بعد نگاه کنید.");
  }
  try {
    const out = await work();
    // A copy of someone's record, or a secret link, is not kept here.
    const { text: _t, data: _d, link: _l, ...plain } = (out ?? {}) as Record<string, unknown>;
    await q.query("update clinic.once set answer = $2::jsonb where key = $1", [key, JSON.stringify(plain)]);
    return out;
  } catch (e) {
    // Nothing was done, so the same key may try again.
    await q.query("delete from clinic.once where key = $1", [key]).catch(() => {});
    throw e;
  }
}
export const forgetOnce = (q: Q) => q.query("delete from clinic.once where at < now() - interval '2 days'");
