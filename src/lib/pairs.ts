/**
 * Two people who come together. One asks for a time and the one beside it is held; the other gets a link of their own, says
 * yes with their own name and number, or no. Each has a visit and a record of their own, and neither sees the other's:
 * the first learns only whether the second is coming, and the second is told so before answering.
 */
import type { Lang } from "@/content/lang";
import { isOfficeId, type OfficeId } from "@/content/practice";
import { isKey, newKey } from "./community";
import { today } from "./days";
import { isId, one, transaction, type Db, type Q } from "./db";
import { normalMobile, readEmail, tidyName, validName } from "./input";
import { moment, tellOffice } from "./mail";
import { notify } from "./notify";
import { Refused } from "./refused";
import { requestIn } from "./visits";

/** How long a time is held for someone who has not answered, and how long before the visit it is given up in any case. */
export const HOLD = { hours: 24, before: 2 };
export async function holdBeside(c: Q, x: { visit: string; office: OfficeId; day: string; clock: string; minutes: number; as: string; of: string }, now: Date): Promise<string> {
  const key = newKey(), last = moment(x.day, x.clock < x.of ? x.clock : x.of).getTime() - HOLD.before * 36e5, until = new Date(Math.max(now.getTime() + 30 * 60_000, Math.min(now.getTime() + HOLD.hours * 36e5, last)));
  const as = x.as.replace(/[<>\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  await c.query("insert into clinic.pairs (key, first_visit, office, day, clock, minutes, said_as, until) values ($1, $2, $3, $4, $5, $6, $7, $8)", [key, x.visit, x.office, x.day, x.clock, x.minutes, /^[\p{L}\p{M}\u200c .'-]+$/u.test(as) ? as : null, until]);
  return key;
}
export type Pair = { id: string; office: OfficeId; day: string; clock: string; as: string | null; state: "open" | "yes" | "no" | "ended"; until: Date; lang: Lang; second_visit: string | null; first_visit: string };
const cols = "p.id, p.office, p.day, p.clock, p.said_as as as, case when p.state = 'open' and p.until <= now() then 'ended' else p.state end as state, p.until, v.lang, p.second_visit, p.first_visit";
/** What the invited one sees: a day, an hour, a place, and the name the other chose to be called by. */
export const pairBy = async (q: Q, key: string) => (isKey(key) ? one<Pair>(q, `select ${cols} from clinic.pairs p join clinic.visits v on v.id = p.first_visit where p.key = $1`, [key]) : undefined);
/** For the one who asked, on the page of their own visit: the link while it is open, and then only yes or no. */
export const pairOf = async (q: Q, visit: string) => (isId(visit) ? one<Pick<Pair, "state" | "clock" | "until"> & { key: string }>(q, "select case when state = 'open' and until <= now() then 'ended' else state end as state, clock, until, key from clinic.pairs where first_visit = $1 order by created_at desc limit 1", [visit]) : undefined);

export type Coming = { name: string; mobile: string; email: string; news: boolean };
export async function acceptPair(db: Db, key: string, x: Coming, now = new Date()): Promise<{ visit: string; office: OfficeId; day: string; lang: Lang }> {
  const name = tidyName(x.name), mobile = normalMobile(x.mobile), email = x.email.trim() ? readEmail(x.email) : null;
  if (!validName(name)) throw new Refused("name");
  if (!mobile) throw new Refused("mobile");
  if (x.email.trim() && !email) throw new Refused("email");
  return transaction(db, async (c) => {
    const p = isKey(key) ? await one<Pair & { name: string; mobile: string; status: string }>(c, `select ${cols}, v.name, v.mobile, v.status from clinic.pairs p join clinic.visits v on v.id = p.first_visit where p.key = $1 for update of p`, [key]) : undefined;
    if (!p || p.state !== "open" || !["new", "confirmed", "arrived"].includes(p.status) || p.day < today(now) || !isOfficeId(p.office)) throw new Refused("over");
    // The first one's own name again: that is not a second person.
    if (p.name === name && p.mobile === mobile) throw new Refused("same");
    // No longer held by the invitation, and not yet by anyone else: the day is locked until this is written.
    await c.query("select pg_advisory_xact_lock(hashtext($1))", [`${p.office} ${p.day}`]);
    await c.query("update clinic.pairs set state = 'yes', updated_at = now() where id = $1", [p.id]);
    const made = await requestIn(c, { office: p.office, day: p.day, clock: p.clock, name, mobile, lang: p.lang, ...(email && { email, news: x.news }) }, "web", now, { found: "friend" });
    if (!made.ok || made.repeat) throw new Refused(!made.ok ? made.why : "same");
    await c.query("update clinic.pairs set second_visit = $2 where id = $1", [p.id, made.id]);
    await tellOffice(c, p.office, p.day, p.lang, made.id);
    await answered(c, p, true);
    return { visit: made.id, office: p.office, day: p.day, lang: p.lang };
  });
}
/** No is an answer too, and needs no reason and no name. The time is free at once. */
export async function declinePair(db: Db, key: string) {
  await transaction(db, async (c) => {
    const p = isKey(key) ? await one<Pair>(c, `select ${cols} from clinic.pairs p join clinic.visits v on v.id = p.first_visit where p.key = $1 for update of p`, [key]) : undefined;
    if (p?.state !== "open") throw new Refused("over");
    await c.query("update clinic.pairs set state = 'no', updated_at = now() where id = $1", [p.id]);
    await answered(c, p, false);
  });
}
async function answered(c: Q, p: Pair, yes: boolean) {
  const v = await one<{ patient_id: string | null }>(c, "select patient_id from clinic.visits where id = $1", [p.first_visit]), fa = p.lang === "fa";
  await notify(c, "pair.answered", { to: { patient: v?.patient_id, visit: p.first_visit, lang: p.lang }, about: `pair:${p.id}`, href: fa ? `/visit/${p.first_visit}` : `/en/visit/${p.first_visit}`, facts: { what: yes ? (fa ? "با شما می‌آید." : "They are coming with you.") : fa ? "این بار نمی‌آید. نوبت خودتان سر جایش است." : "Not this time. Your own visit stays as it is." } });
}
/** The first one changed their mind about coming with someone, before the other answered. */
export const takeBackPair = (q: Q, visit: string) => q.query("update clinic.pairs set state = 'ended', updated_at = now() where first_visit = $1 and state = 'open'", [visit]);
