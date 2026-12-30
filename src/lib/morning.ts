/**
 * The morning's work, piece by piece. Each piece stands alone: one that fails, or takes too long, does not take the others
 * with it. What was done is written down, so a second call that day does only what is left, and two calls at the same
 * moment do not do the same piece twice.
 */
import { today } from "./days";
import { many, one, type Db, type Q } from "./db";
import { note } from "./note";

export type Step = { /** Letters only. */ name: string; work: (db: Db) => Promise<unknown>; /** In milliseconds. */ wait?: number };
const TRIES = 6;

/** True when this piece is ours to do now. One left running by a machine that stopped is taken up again after a while. */
const claim = async (q: Q, day: string, step: string) => Boolean(await one(q, `insert into clinic.mornings (day, step) values ($1, $2) on conflict (day, step) do update set state = 'running', tries = clinic.mornings.tries + 1, at = now()
  where clinic.mornings.tries < ${TRIES} and (clinic.mornings.state = 'failed' or (clinic.mornings.state = 'running' and clinic.mornings.at < now() - interval '10 minutes')) returning 1`, [day, step]));

async function run(db: Db, day: string, s: Step): Promise<boolean> {
  let clock: ReturnType<typeof setTimeout> | undefined;
  try {
    if (!(await claim(db, day, s.name))) return true;
    await Promise.race([s.work(db), new Promise((_, no) => { clock = setTimeout(() => no(new Error("too slow")), s.wait ?? 60_000); })]);
    await db.query("update clinic.mornings set state = 'done', at = now() where day = $1 and step = $2", [day, s.name]);
    return true;
  } catch (e) {
    note(`The morning's work: ${s.name} failed`, e);
    await db.query("update clinic.mornings set state = 'failed', at = now() where day = $1 and step = $2", [day, s.name]).catch(() => {});
    return false;
  } finally { clearTimeout(clock); }
}
/** Every piece once, then the ones that failed once more. Gives back how many are left. */
export async function mornings(db: Db, steps: readonly Step[], { day = today(), pause = 5_000 } = {}): Promise<number> {
  const left: Step[] = [];
  for (const s of steps) if (!(await run(db, day, s))) left.push(s);
  if (!left.length) return 0;
  await new Promise((r) => setTimeout(r, pause));
  let n = 0;
  for (const s of left) if (!(await run(db, day, s))) n++;
  return n;
}
export const forgetMornings = (q: Q) => q.query("delete from clinic.mornings where day < $1::date - 60", [today()]);

/** Pieces that write to people. When one of them stays undone, someone here has to know. */
const TO_PEOPLE = ["followups", "reviews", "club", "campaigns", "topics", "digest"];
export type Late = "letters" | "instagram" | "silent";
/** The one thing about the morning that is worth telling, if there is any. Most failures mend themselves by the next call and are not. */
export async function morningTrouble(q: Q, day = today()): Promise<Late | null> {
  const rows = await many<{ day: string; step: string; state: string; tries: number }>(q, "select day, step, state, tries from clinic.mornings where day > $1::date - 14 and day <= $1 order by day desc", [day]);
  if (rows.some((r) => r.day === day && r.state === "failed" && r.tries >= 3 && TO_PEOPLE.includes(r.step))) return "letters";
  // The key to Instagram lasts sixty days and is renewed a week after the last time. There is time, but not without end.
  const ig = rows.filter((r) => r.step === "instagram");
  if (ig.length >= 7 && ig.slice(0, 7).every((r) => r.state === "failed")) return "instagram";
  // It ran every day, and now has not for two.
  const last = rows[0]?.day ?? (await one<{ day: string | null }>(q, "select max(day) as day from clinic.mornings"))?.day;
  return last && (new Date(day).getTime() - new Date(last).getTime()) / 864e5 > 2 ? "silent" : null;
}
