/**
 * One mobile that looks after the visits of a mother or a child. The other person agrees on their own page; for a child
 * someone at the desk does, and it ends by itself at eighteen. Whoever looks after them sees days, hours and offices,
 * and can ask for a visit or give one up: never the record, a treatment, a payment or a plan.
 */
import type { OfficeId } from "@/content/practice";
import { mayOpen, patientScope } from "./access";
import { isOpen, mustBeOpen } from "./community";
import { persianParts, today } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { normalMobile, tidyName } from "./input";
import { notify } from "./notify";
import { ORIGIN } from "./origin";
import { patientOf } from "./patients";
import { Refused } from "./refused";
import { allow, log, type Staff } from "./staff";

export const GROWN = 18;
const year = (day = today()) => persianParts(day)[0];
/** Holds now: agreed, not ended, and a child still is one. $n is the Persian year. */
const holds = (n: number) => `f.state = 'on' and (f.kind = 'adult' or coalesce(m.birth_year, 0) > $${n}::int - ${GROWN})`;
/** Always the same sentence, so that nobody learns who is a patient here. */
export const ASKED = "اگر کسی با همین نام و شماره پیش ما باشد، درخواست به دستش می‌رسد. تا خودش موافقت نکند چیزی نمی‌بینید.";
export async function askFamily(db: Db, keeper: { id: string; name: string }, x: { name: string; mobile: string }) {
  await mustBeOpen(db, "family");
  const name = tidyName(x.name), mobile = normalMobile(x.mobile);
  if (name.length < 3) throw new Refused("نام و نام خانوادگی او را بنویسید.");
  if (!mobile) throw new Refused("شماره‌ی موبایل او را کامل بنویسید.");
  if (!(await allow(db, `family:${keeper.id}`, 5, 1440))) throw new Refused("امروز چند درخواست فرستاده‌اید. فردا دوباره امتحان کنید.");
  await transaction(db, async (c) => {
    const p = await one<{ id: string }>(c, "select id from clinic.patients where mobile = $1 and name = $2 and id <> $3 order by created_at limit 1", [mobile, name, keeper.id]);
    if (!p) return;
    const f = await one<{ id: string }>(c, "insert into clinic.families (keeper_id, member_id, kind) values ($1, $2, 'adult') on conflict (keeper_id, member_id) where state in ('asked', 'on') do nothing returning id", [keeper.id, p.id]);
    if (f) await notify(c, "family.ask", { to: { patient: p.id }, about: `family:${f.id}`, facts: { from: keeper.name, link: `${ORIGIN}/me#family` } });
  });
}
/** Only the person themself, on their own page. */
export async function answerFamily(db: Db, me: string, id: string, yes: boolean) {
  await transaction(db, async (c) => {
    const f = isId(id) ? await one<{ keeper_id: string; name: string }>(c, "update clinic.families f set state = $3, agreed_at = case when $3 = 'on' then now() end, ended_at = case when $3 = 'no' then now() end, updated_at = now() from clinic.patients p where f.id = $1 and f.member_id = $2 and f.state = 'asked' and p.id = f.member_id returning f.keeper_id, p.name", [id, me, yes ? "on" : "no"]) : undefined;
    if (!f) throw new Refused("این درخواست دیگر باز نیست.");
    // A no is told to nobody.
    if (yes) await notify(c, "family.agreed", { to: { patient: f.keeper_id }, about: `family:${id}`, facts: { from: f.name } });
  });
}
/** Either of the two, at any moment, without a reason. */
export async function endFamily(db: Db, me: string, id: string) {
  if (!isId(id) || !(await one(db, "update clinic.families set state = 'ended', ended_at = now(), updated_at = now() where id = $1 and (keeper_id = $2 or member_id = $2) and state in ('asked', 'on') returning 1", [id, me]))) throw new Refused("پیدا نشد.");
}

export type Ward = { id: string; link: string; name: string; kind: "child" | "adult"; office: OfficeId; visits: { id: string; office: OfficeId; day: string; clock: string | null; status: "new" | "confirmed" }[] };
/** Those whose visits this person looks after, with nothing but the visits that are still to come. */
export async function wardsOf(q: Q, keeper: string): Promise<Ward[]> {
  if (!(await isOpen(q, "family"))) return [];
  const rows = await many<Omit<Ward, "visits">>(q, `select m.id, f.id as link, m.name, f.kind, m.office from clinic.families f join clinic.patients m on m.id = f.member_id where f.keeper_id = $1 and ${holds(2)} order by f.agreed_at`, [keeper, year()]);
  const visits = rows.length ? await many<Ward["visits"][number] & { patient_id: string }>(q, "select id, patient_id, office, day, clock, status from clinic.visits where patient_id = any($1) and status in ('new', 'confirmed') and day >= $2 order by day, clock nulls last", [rows.map((r) => r.id), today()]) : [];
  return rows.map((r) => ({ ...r, visits: visits.filter((v) => v.patient_id === r.id).slice(0, 3).map(({ patient_id: _, ...v }) => v) }));
}
export type Keeper = { link: string; name: string; asked: boolean; kind: "child" | "adult" };
/** Those who look after this person's visits, and those who ask to. */
export const keepersOf = async (q: Q, member: string): Promise<Keeper[]> => ((await isOpen(q, "family")) ? many<Keeper>(q, `select f.id as link, k.name, f.state = 'asked' as asked, f.kind from clinic.families f join clinic.patients k on k.id = f.keeper_id join clinic.patients m on m.id = f.member_id where f.member_id = $1 and ((f.state = 'asked' and f.asked_at > now() - interval '30 days') or (${holds(2)})) order by f.asked_at`, [member, year()]) : []);
/** Asked again at every step, because a yes can be taken back at any moment. */
export async function wardOf(q: Q, keeper: string, member: string) {
  return isId(member) && (await isOpen(q, "family")) ? one<{ id: string; name: string; mobile: string; email: string | null; office: OfficeId }>(q, `select m.id, m.name, m.mobile, m.email, m.office from clinic.families f join clinic.patients m on m.id = f.member_id where f.keeper_id = $1 and f.member_id = $3 and ${holds(2)}`, [keeper, year(), member]) : undefined;
}

/* the desk */
export type Tie = { link: string; name: string; id: string; kind: "child" | "adult"; as: "keeper" | "member"; asked: boolean };
/** Someone who belongs to the other office alone stays without a name for whoever works at this one. */
export const tiesOf = (q: Q, s: Staff, patient: string) => many<Tie>(q, `select f.id as link, case when ${patientScope(s, 3)} then p.name else 'بیمار مطب دیگر' end as name, p.id, f.kind, case when f.keeper_id = $1 then 'member' else 'keeper' end as as, f.state = 'asked' as asked from clinic.families f join clinic.patients m on m.id = f.member_id join clinic.patients p on p.id = case when f.keeper_id = $1 then f.member_id else f.keeper_id end where (f.keeper_id = $1 or f.member_id = $1) and $3::text[] is not null and (f.state = 'asked' or ${holds(2)}) order by f.asked_at`, [patient, year(), s.offices]);
/** A child cannot agree for themself, so someone who works here does, with the parent in front of them. Never for an adult. */
export async function deskFamily(db: Db, s: Staff, child: string, keeperMobile: string, keeperName = "") {
  await mustBeOpen(db, "family", "نوبت‌های خانواده خاموش است.");
  await mayOpen(db, s, child);
  const c = (await patientOf(db, child))!, mobile = normalMobile(keeperMobile), name = tidyName(keeperName);
  if (!c.birth_year) throw new Refused("اول سال تولد کودک را در مشخصاتش بنویسید.");
  if (c.birth_year <= year() - GROWN) throw new Refused("او بزرگسال است و باید خودش در صفحه‌ی خودش موافقت کند.");
  if (!mobile) throw new Refused("موبایل پدر یا مادر را کامل بنویسید.");
  const found = (await many<{ id: string; name: string }>(db, "select id, name from clinic.patients where mobile = $1 and id <> $2 and (birth_year is null or birth_year <= $3) order by created_at", [mobile, child, year() - GROWN])).filter((p) => !name || p.name === name);
  if (!found.length) throw new Refused("بزرگسالی با این شماره پرونده ندارد. اول برایش پرونده باز کنید.");
  if (found.length > 1) throw new Refused(`با این شماره چند نفر هست: ${found.map((p) => p.name).join("، ")}. نام را هم بنویسید.`);
  await transaction(db, async (q) => {
    const made = await one(q, "insert into clinic.families (keeper_id, member_id, kind, state, agreed_at, agreed_by) values ($1, $2, 'child', 'on', now(), $3) on conflict (keeper_id, member_id) where state in ('asked', 'on') do nothing returning 1", [found[0]!.id, child, s.id]);
    if (!made) throw new Refused("همین حالا هم با اوست.");
    await log(q, s.id, "family.on", { patient: child });
  });
}
export async function deskEndFamily(db: Db, s: Staff, link: string) {
  const f = isId(link) ? await one<{ member_id: string }>(db, "select member_id from clinic.families where id = $1 and state in ('asked', 'on')", [link]) : undefined;
  if (!f) throw new Refused("پیدا نشد.");
  await mayOpen(db, s, f.member_id);
  await db.query("update clinic.families set state = 'ended', ended_at = now(), updated_at = now() where id = $1", [link]);
  await log(db, s.id, "family.off", { patient: f.member_id });
}
