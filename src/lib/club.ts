/**
 * The club: credit that comes back from what was paid, small thanks for coming back on time, and cards.
 * Credit is spent soonest-ending first. Whoever is not a member earns nothing, and nothing happens until it is switched on.
 */
import { randomBytes, randomInt } from "node:crypto";
import { creditKinds, OTHER, rateGroups, START, designs, type ClubRules, type CreditKind, type Level } from "@/content/club";
import { isOfficeId, week } from "@/content/practice";
import { mayOpen, mayWorkAt } from "./access";
import { check, codeIn, readNumber } from "./cardno";
import { addDays, addPersianMonths, faDigits, latinDigits, longDay, persianMonth, persianParts, today, weekdayOf } from "./days";
import { isId, many, one, transaction, type Client, type Db, type Q } from "./db";
import { setNews } from "./news";
import { notify } from "./notify";
import { ORIGIN } from "./origin";
import { groupOf, itemName } from "./pricebook";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

/* the rules */
export async function clubRules(q: Q): Promise<ClubRules> {
  const saved = (await one<{ value: Partial<ClubRules> }>(q, "select value from clinic.settings where key = 'club'"))?.value;
  return { ...START, ...saved, rates: { ...START.rates, ...saved?.rates } };
}
const between = (n: number, a: number, b: number, what: string) => { if (!Number.isFinite(n) || n < a || n > b) throw new Refused(what); return n; };
export function readRules(next: ClubRules): ClubRules {
  const pct = (n: number, top: number) => between(n, 0, top, `درصد باید بین صفر و ${faDigits(top)} باشد.`), toman = (n: number) => between(Math.round(n), 0, 50_000_000, "مبلغ درست نیست.");
  const levels = next.levels.filter((l) => l.name.trim()).map((l) => ({ name: l.name.trim().slice(0, 30), visits: between(Math.round(l.visits), 0, 60, "تعداد ویزیت درست نیست."), plus: pct(l.plus, 10) })).sort((a, b) => a.visits - b.visits).slice(0, 4);
  if (!levels.length || levels[0]!.visits !== 0) throw new Refused("سطح اول باید از صفر ویزیت شروع شود.");
  const hours = next.quiet.hours.filter((h) => isOfficeId(h.office) && week.some((w) => w.day === h.weekday) && /^\d\d:\d\d$/.test(h.from) && /^\d\d:\d\d$/.test(h.to) && h.from < h.to).slice(0, 10);
  return {
    on: next.on, rates: Object.fromEntries(rateGroups.map((g) => [g.id, pct(next.rates[g.id] ?? 0, 20)])), quiet: { plus: pct(next.quiet.plus, 20), hours },
    opens: between(Math.round(next.opens), 0, 60, "روز شروع درست نیست."), months: between(Math.round(next.months), 1, 36, "مهلت باید بین ۱ و ۳۶ ماه باشد."), share: between(next.share, 5, 100, "سهم پرداخت با اعتبار باید بین ۵ و ۱۰۰ درصد باشد."), cap: toman(next.cap),
    welcome: toman(next.welcome), birthday: toman(next.birthday), back: toman(next.back), friend: { giver: toman(next.friend.giver), guest: toman(next.friend.guest) }, levels,
  };
}
export async function saveRules(db: Db, s: Staff, next: ClubRules) {
  if (s.role === "assistant") throw new Refused("قانون‌های باشگاه با پزشک است.");
  const v = readRules(next);
  await db.query("insert into clinic.settings (key, value) values ('club', $1) on conflict (key) do update set value = excluded.value, at = now()", [JSON.stringify(v)]);
  await log(db, s.id, "club.rules", { detail: { on: v.on } });
}

/* a member */
const YEAR = 365, LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
const letters = (n: number) => Array.from(randomBytes(n), (b) => LETTERS[b % LETTERS.length]).join("");
export const levelFor = (rules: ClubRules, visits: number): Level & { next?: Level } => { const i = rules.levels.findLastIndex((l) => visits >= l.visits); return { ...rules.levels[Math.max(0, i)]!, next: rules.levels[i + 1] }; };

/** Credit that can still be used or is on its way, soonest ending first. */
const LOTS = `select c.id, c.kind, c.toman, c.opens, c.ends, c.why, c.at, (c.toman - coalesce((select sum(u.toman) from clinic.credit_uses u where u.credit_id = c.id and u.void_at is null), 0))::bigint as rest
  from clinic.credits c where c.patient_id = $1 and c.void_at is null and c.ends >= $2`;
export type Lot = { id: string; kind: CreditKind; toman: number; opens: string; ends: string; why: string | null; at: Date; rest: number };
export const lots = async (q: Q, patient: string, day = today()) => (await many<Lot>(q, `${LOTS} order by c.ends, c.at`, [patient, day])).filter((x) => x.rest > 0);
export type Card = { id: string; kind: "digital" | "member" | "gift"; code: string; number: string; design: string; state: string; given_at: Date | null };
export type Member = {
  joined: Date; news: boolean; born: [number, number] | null; invite: string; friend: string | null; visits: number; level: Level & { next?: Level };
  ready: number; coming: number; ending: { toman: number; day: string } | null; cards: Card[];
};
export async function memberOf(q: Q, patient: string, rules?: ClubRules, day = today()): Promise<Member | null> {
  const row = isId(patient) ? await one<{ joined_at: Date; news: boolean; born_month: number | null; born_day: number | null; invite: string; friend: string | null; visits: number }>(q, `select m.joined_at, p.news, m.born_month, m.born_day, m.invite, f.name as friend,
    (select count(*)::int from clinic.visits v where v.patient_id = m.patient_id and v.status = 'done' and v.day > $2::date - ${YEAR}) as visits from clinic.members m join clinic.patients p on p.id = m.patient_id left join clinic.patients f on f.id = m.friend_of where m.patient_id = $1 and m.left_at is null`, [patient, day]) : undefined;
  if (!row) return null;
  const [r, all, cards] = await Promise.all([rules ?? clubRules(q), lots(q, patient, day), many<Card>(q, "select id, kind, code, number, design, state, given_at from clinic.cards where patient_id = $1 and state = 'active' order by kind = 'digital', given_at desc", [patient])]);
  const open = all.filter((x) => x.opens <= day), soon = open.filter((x) => x.ends <= addDays(day, 45));
  return {
    joined: row.joined_at, news: row.news, born: row.born_month ? [row.born_month, row.born_day!] : null, invite: row.invite, friend: row.friend, visits: row.visits, level: levelFor(r, row.visits),
    ready: open.reduce((n, x) => n + x.rest, 0), coming: all.filter((x) => x.opens > day).reduce((n, x) => n + x.rest, 0), ending: soon.length ? { toman: soon.reduce((n, x) => n + x.rest, 0), day: soon[0]!.ends } : null, cards,
  };
}

/** Writes credit down. With a tag, the same reason counts once. */
async function give(c: Q, r: ClubRules, x: { patient: string; kind: CreditKind; toman: number; tag?: string; why?: string; payment?: string; staff?: string | null; opens?: string; ends?: string }, day = today()) {
  if (x.toman <= 0) return 0;
  const opens = x.opens ?? addDays(day, x.kind === "visit" ? r.opens : 0), ends = x.ends ?? addPersianMonths(opens, r.months);
  const made = await one(c, "insert into clinic.credits (patient_id, kind, toman, opens, ends, payment_id, tag, why, staff_id) values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (patient_id, tag) where tag is not null and void_at is null do nothing returning 1", [x.patient, x.kind, x.toman, opens, ends, x.payment ?? null, x.tag ?? null, x.why ?? null, x.staff ?? null]);
  return made ? x.toman : 0;
}
/** Credit that comes with a campaign's letter. */
export const giveFor = (c: Q, r: ClubRules, x: { patient: string; toman: number; tag: string; why: string; ends: string }, day = today()) => give(c, r, { ...x, kind: "campaign" }, day);
async function newNumber(q: Q) {
  for (;;) {
    const seven = String(randomInt(1_000_000, 10_000_000)), n = seven + check(seven);
    if (!(await one(q, "select 1 from clinic.cards where number = $1", [n]))) return n;
  }
}
export type Joining = { news: boolean; born?: string; friend?: string };
/** Someone joins at the desk, or by themselves. They get a card on their phone at once. */
export async function join(db: Db, s: Staff | null, patient: string, x: Joining, day = today()) {
  if (s) await mayOpen(db, s, patient);
  const r = await clubRules(db);
  if (!r.on) throw new Refused("باشگاه هنوز باز نشده است.");
  const born = readBorn(x.born ?? "");
  return transaction(db, async (c) => {
    // Whoever came by an invitation has their own thanks either way. Who invited them is written down only if they said that this one may know.
    const came = x.friend?.trim() ? undefined : await one<{ friend: string; ok: boolean }>(c, "select friend, friend_ok is distinct from false as ok from clinic.visits where patient_id = $1 and friend is not null order by created_at limit 1", [patient]), friend = x.friend?.trim() ? await friendBy(c, x.friend) : came?.friend ?? null;
    // Only the desk is told that a number is not known here: for anyone else that would answer who is a patient.
    if (s && x.friend?.trim() && !friend) throw new Refused("معرف پیدا نشد. شماره‌ی کارت یا موبایل او را بنویسید.");
    if (friend === patient) throw new Refused("کسی نمی‌تواند خودش را معرفی کند.");
    const fresh = await one(c, `insert into clinic.members (patient_id, invite, friend_of, born_month, born_day, joined_by) values ($1, $2, $3, $4, $5, $6)
      on conflict (patient_id) do update set left_at = null, born_month = coalesce(excluded.born_month, clinic.members.born_month), born_day = coalesce(excluded.born_day, clinic.members.born_day), updated_at = now() where clinic.members.left_at is not null returning 1`, [patient, letters(6), came && !came.ok ? null : friend, born?.[0] ?? null, born?.[1] ?? null, s?.id ?? null]);
    if (!fresh) throw new Refused("از قبل عضو است.");
    if (x.news) await setNews(c, patient, true);
    if (!(await one(c, "select 1 from clinic.cards where patient_id = $1 and kind = 'digital' and state = 'active'", [patient]))) await c.query("insert into clinic.cards (kind, code, number, state, patient_id, given_at, given_by) values ('digital', $1, $2, 'active', $3, now(), $4)", [letters(12), await newNumber(c), patient, s?.id ?? null]);
    await give(c, r, { patient, kind: "welcome", toman: r.welcome, tag: "welcome", staff: s?.id }, day);
    // Someone a member sent has their own thanks waiting, if they are new here.
    if (friend && !(await one(c, "select 1 from clinic.visits where patient_id = $1 and status = 'done'", [patient]))) await give(c, r, { patient, kind: "friend", toman: r.friend.guest, tag: "guest", staff: s?.id }, day);
    await log(c, s?.id ?? null, "club.join", { patient });
  });
}
export function readBorn(raw: string): [number, number] | null {
  const m = /^\s*(\d{1,2})\s*[/\-.\s]\s*(\d{1,2})\s*$/.exec(latinDigits(raw));
  if (!raw.trim()) return null;
  const [a, b] = m ? [Number(m[1]), Number(m[2])] : [0, 0];
  // Month and day in the order people write them; a number over twelve can only be the day.
  const [mo, d] = a > 12 ? [b, a] : [a, b];
  if (mo < 1 || mo > 12 || d < 1 || d > (mo <= 6 ? 31 : 30)) throw new Refused("تولد را به ماه و روز بنویسید، مثل ۷/۲۳.");
  return [mo, d];
}
async function friendBy(q: Q, raw: string) {
  const n = readNumber(raw), digits = latinDigits(raw).replace(/\D/g, ""), word = raw.trim().toLowerCase();
  const row = n ? await one<{ id: string }>(q, "select patient_id as id from clinic.cards where number = $1 and state = 'active'", [n])
    : /^09\d{9}$/.test(digits) ? await one<{ id: string }>(q, "select m.patient_id as id from clinic.members m join clinic.patients p on p.id = m.patient_id where p.mobile = $1 and m.left_at is null order by m.joined_at limit 1", [digits])
      : /^[a-z0-9]{6}$/.test(word) ? await one<{ id: string }>(q, "select patient_id as id from clinic.members where invite = $1 and left_at is null", [word]) : undefined;
  return row?.id ?? null;
}
export const inviter = (q: Q, invite: string) => friendBy(q, invite);
export async function editMember(db: Db, s: Staff | null, patient: string, x: { news: boolean; born: string }) {
  if (s) await mayOpen(db, s, patient);
  const born = readBorn(x.born);
  await setNews(db, patient, x.news);
  await db.query("update clinic.members set born_month = $2, born_day = $3, updated_at = now() where patient_id = $1 and left_at is null", [patient, born?.[0] ?? null, born?.[1] ?? null]);
}
/** Leaves the club. The cards stop working; what was earned is kept in the books and can no longer be used. */
export async function leave(db: Db, s: Staff, patient: string) {
  await mayOpen(db, s, patient);
  await transaction(db, async (c) => {
    await c.query("update clinic.members set left_at = now(), updated_at = now() where patient_id = $1 and left_at is null", [patient]);
    await c.query("update clinic.cards set state = 'ended', ended_at = now(), updated_at = now() where patient_id = $1 and state = 'active'", [patient]);
    await c.query("delete from clinic.patient_sessions where patient_id = $1 and scope = 'club'", [patient]);
    await log(c, s.id, "club.leave", { patient });
  });
}
/** A gift from the clinic, with a reason that stays in the log. */
export async function giveCredit(db: Db, s: Staff, patient: string, toman: number | null, why: string, day = today()) {
  if (s.role === "assistant") throw new Refused("هدیه دادن با پزشک است.");
  await mayOpen(db, s, patient);
  if (!toman || toman < 1000 || toman > 50_000_000) throw new Refused("مبلغ درست نیست.");
  if (why.trim().length < 3) throw new Refused("دلیل را بنویسید.");
  const r = await clubRules(db);
  if (!r.on || !(await memberOf(db, patient, r))) throw new Refused("اول باید عضو باشگاه باشد.");
  await transaction(db, async (c) => { await give(c, r, { patient, kind: "gift", toman, why: why.trim().slice(0, 200), staff: s.id }, day); await log(c, s.id, "club.gift", { patient, detail: { toman, why: why.trim().slice(0, 200) } }); });
}

/* what a payment earns, and what credit pays */
export const ROUND = 1000;
const down = (n: number) => Math.floor(n / ROUND) * ROUND;
const minutes = (c: string) => Number(c.slice(0, 2)) * 60 + Number(c.slice(3, 5));
/** The percent for one visit's payment: each part of its bill by its own rate, plus the member's level, plus a quiet hour. */
export async function rateOf(q: Q, r: ClubRules, x: { patient: string; visit: string | null; office: string; day: string }) {
  const bill = await many<{ item: string | null; label: string; toman: number }>(q, `select t.item, c.label, c.toman from clinic.charges c left join clinic.treatments t on t.id = c.treatment_id where c.patient_id = $1 and c.void_at is null and ${isId(x.visit) ? "c.visit_id = $2" : "c.visit_id is not distinct from $2 and c.day = $3"}`, isId(x.visit) ? [x.patient, x.visit] : [x.patient, null, x.day]);
  const all = bill.reduce((n, b) => n + b.toman, 0);
  const base = all ? bill.reduce((n, b) => n + b.toman * (r.rates[(b.item && groupOf(b.item)) || OTHER] ?? 0), 0) / all : r.rates[OTHER] ?? 0;
  if (!base) return 0;
  const { n } = (await one<{ n: number }>(q, `select count(*)::int as n from clinic.visits where patient_id = $1 and status = 'done' and day > $2::date - ${YEAR}`, [x.patient, x.day]))!;
  const clock = isId(x.visit) ? (await one<{ clock: string | null }>(q, "select clock from clinic.visits where id = $1", [x.visit]))?.clock : null;
  const calm = clock && r.quiet.hours.some((h) => h.office === x.office && h.weekday === weekdayOf(x.day) && minutes(clock) >= minutes(h.from) && minutes(clock) < minutes(h.to));
  return base + levelFor(r, n).plus + (calm ? r.quiet.plus : 0);
}
const isMember = async (q: Q, patient: string, lock = false) => Boolean(await one(q, `select 1 from clinic.members where patient_id = $1 and left_at is null${lock ? " for update" : ""}`, [patient]));
type Paid = { id: string; patient: string; visit: string | null; office: string; day: string; toman: number };
/** Called inside the payment's own transaction. */
export async function earn(c: Q, p: Paid, staff: string | null) {
  const r = await clubRules(c);
  if (!r.on || !(await isMember(c, p.patient, true))) return 0;
  let n = down((p.toman * (await rateOf(c, r, p))) / 100);
  if (r.cap && isId(p.visit)) n = Math.min(n, r.cap - (await one<{ n: number }>(c, "select coalesce(sum(x.toman), 0)::bigint as n from clinic.credits x join clinic.payments m on m.id = x.payment_id where x.kind = 'visit' and x.void_at is null and m.visit_id = $1", [p.visit]))!.n);
  else if (r.cap) n = Math.min(n, r.cap);
  return give(c, r, { patient: p.patient, kind: "visit", toman: Math.max(0, n), payment: p.id, staff }, p.day);
}
/** The largest part of what is owed that this member may pay with credit now. */
export async function spendable(q: Q, patient: string, owed: number, day = today(), except: string | null = null) {
  const r = await clubRules(q);
  if (!r.on || owed <= 0) return 0;
  const m = await memberOf(q, patient, r, day);
  if (!m) return 0;
  const { gifts, room } = await roomFor(q, r, patient, owed, day, except);
  return Math.max(0, down(Math.min(m.ready, owed, gifts + room)));
}
/** What a gift card holds was paid for, so it may pay all of a bill. Everything else stays inside the share, however many times it is pressed. */
async function roomFor(q: Q, r: ClubRules, patient: string, owed: number, day: string, except: string | null) {
  const [open, used] = await Promise.all([lots(q, patient, day), one<{ n: number; lent: number }>(q, `select coalesce(sum(m.toman), 0)::bigint as n, coalesce(sum((select sum(u.toman) from clinic.credit_uses u join clinic.credits x on x.id = u.credit_id where u.payment_id = m.id and u.void_at is null and x.kind <> 'card')), 0)::bigint as lent
    from clinic.payments m where m.patient_id = $1 and m.day <= $2 and m.day > coalesce((select max(d.day) from (select day from clinic.charges where patient_id = $1 union select day from clinic.payments where patient_id = $1) d where d.day < $2
      and (select coalesce(sum(toman), 0) from clinic.charges where patient_id = $1 and void_at is null and day <= d.day) <= (select coalesce(sum(toman), 0) from clinic.payments where patient_id = $1 and void_at is null and day <= d.day)), '2000-01-01') and m.method = 'credit' and m.void_at is null and m.id is distinct from $3::uuid`, [patient, day, except])]);
  return { gifts: open.filter((x) => x.kind === "card" && x.opens <= day).reduce((n, x) => n + x.rest, 0), room: Math.max(0, ((owed + used!.n) * r.share) / 100 - used!.lent) };
}
export async function spend(c: Q, p: Paid, owed: number) {
  if (!(await isMember(c, p.patient, true))) throw new Refused("عضو باشگاه نیست.");
  const most = await spendable(c, p.patient, owed, p.day, p.id);
  if (p.toman <= 0 || p.toman > most) throw new Refused(most ? `حداکثر ${most.toLocaleString("fa-IR")} تومان از این حساب با اعتبار پرداخت می‌شود.` : "اعتباری برای این پرداخت نیست.");
  const { room } = await roomFor(c, await clubRules(c), p.patient, owed, p.day, p.id);
  await use(c, p.patient, p.id, p.toman, p.day, room);
}
/** Soonest ending first. `room` is how much of it may come from credit that nobody paid for. */
async function use(c: Q, patient: string, payment: string, toman: number, day: string, room: number) {
  let left = toman, lent = 0;
  for (const x of await lots(c, patient, day)) {
    if (x.opens > day) continue;
    const n = Math.min(left, x.rest, x.kind === "card" ? Infinity : Math.max(0, room - lent));
    if (x.kind !== "card") lent += n;
    if (n > 0) await c.query("insert into clinic.credit_uses (credit_id, payment_id, toman) values ($1, $2, $3)", [x.id, payment, n]);
    if (!(left -= n)) break;
  }
  return toman - left;
}
/** Money went back to the patient, so the credit it had earned goes back too, as far as it is still there. */
export async function takeBack(c: Q, p: Paid) {
  if (!(await isMember(c, p.patient, true))) return 0;
  const from = await many<{ toman: number; credit: string | null; earned: number; rest: number }>(c, `select m.toman, x.id as credit, coalesce(x.toman, 0)::bigint as earned, coalesce(x.toman - (select coalesce(sum(u.toman), 0) from clinic.credit_uses u where u.credit_id = x.id and u.void_at is null), 0)::bigint as rest
    from clinic.payments m left join clinic.credits x on x.payment_id = m.id and x.void_at is null where m.patient_id = $1 and coalesce(m.note, '') not like 'card:%' and m.toman > 0 and m.method <> 'credit' and m.void_at is null and ($2::uuid is null or m.visit_id = $2) order by m.at desc`, [p.patient, p.visit]);
  const paid = from.reduce((n, x) => n + x.toman, 0), earned = from.reduce((n, x) => n + x.earned, 0), want = paid ? down((earned * Math.min(paid, Math.abs(p.toman))) / paid) : 0;
  let left = want;
  for (const x of from) { const n = Math.min(left, x.rest); if (x.credit && n > 0) { await c.query("insert into clinic.credit_uses (credit_id, payment_id, toman) values ($1, $2, $3)", [x.credit, p.id, n]); left -= n; } }
  return want - left;
}
/** A payment was crossed out: what it earned is crossed out, and what it spent comes back. */
export async function undo(c: Q, payment: string, staff: string, why: string) {
  await c.query("update clinic.credits set void_at = now(), void_by = $2, void_why = $3 where payment_id = $1 and void_at is null", [payment, staff, why]);
  await c.query("update clinic.credit_uses set void_at = now(), void_by = $2, void_why = $3 where payment_id = $1 and void_at is null", [payment, staff, why]);
}

/** A visit is over: thanks for coming back near the day, and to whoever sent a new patient. */
export async function afterVisit(c: Q, v: { id: string; patient: string; day: string; friend: string | null; /** What the friend said about telling whoever invited them. Nothing at all, from before anyone was asked, is no yes. */ allowed?: boolean | null }, staff: string | null) {
  const r = await clubRules(c);
  if (!r.on) return;
  if (r.back && (await isMember(c, v.patient))) {
    const due = await one<{ id: string }>(c, "select id from clinic.returns where patient_id = $1 and kind in ('review', 'repeat') and status <> 'dropped' and created_at::date < $2::date and due between $2::date - 14 and $2::date + 14 order by abs(due - $2::date) limit 1", [v.patient, v.day]);
    if (due) await give(c, r, { patient: v.patient, kind: "return", toman: r.back, tag: `return:${due.id}`, staff }, v.day);
  }
  // Credit from a friend tells that the friend came. Without their yes there is neither the credit nor a word.
  if (v.friend && v.allowed === false) return;
  const sent = v.friend ?? (await one<{ f: string | null }>(c, "select friend_of as f from clinic.members where patient_id = $1", [v.patient]))?.f ?? null;
  if (!sent || sent === v.patient || !(await isMember(c, sent)) || (await one(c, "select 1 from clinic.visits where patient_id = $1 and status = 'done' and id <> $2", [v.patient, v.id]))) return;
  const got = r.friend.giver ? await give(c, r, { patient: sent, kind: "friend", toman: r.friend.giver, tag: `friend:${v.patient}`, staff }, v.day) : 0;
  if (v.friend && v.allowed) await notify(c, "friend.came", { to: { patient: sent }, key: `friend ${v.id}`, facts: { note: got ? `${got.toLocaleString("fa-IR")} تومان به اعتبارتان اضافه شد.` : "" } });
}

/* cards */
export async function makeCards(db: Db, s: Staff, x: { kind: string; design: string; n: number | null; note: string }) {
  if (s.role === "assistant") throw new Refused("سفارش کارت با پزشک است.");
  if (x.kind !== "member" && x.kind !== "gift") throw new Refused("نوع کارت را انتخاب کنید.");
  if (!designs.some((d) => d.id === x.design)) throw new Refused("طرح را انتخاب کنید.");
  const n = x.n ?? 0;
  if (n < 1 || n > 1000) throw new Refused("تعداد باید بین ۱ و ۱۰۰۰ باشد.");
  return transaction(db, async (c) => {
    const { id } = (await one<{ id: string }>(c, "insert into clinic.card_batches (kind, design, n, note, staff_id) values ($1, $2, $3, $4, $5) returning id", [x.kind, x.design, n, x.note.trim().slice(0, 120) || null, s.id]))!;
    const seen = new Set<string>();
    for (let i = 0; i < n; i++) { let no = await newNumber(c); while (seen.has(no)) no = await newNumber(c); seen.add(no); await c.query("insert into clinic.cards (kind, code, number, batch_id, design) values ($1, $2, $3, $4, $5)", [x.kind, letters(12), no, id, x.design]); }
    await log(c, s.id, "club.cards", { detail: { n, design: x.design, kind: x.kind } });
    return id;
  });
}
export type Batch = { id: string; kind: "member" | "gift"; design: string; n: number; note: string | null; at: Date; given: number };
export const cardBatches = (q: Q) => many<Batch>(q, "select b.id, b.kind, b.design, b.n, b.note, b.at, (select count(*)::int from clinic.cards c where c.batch_id = b.id and c.state <> 'blank') as given from clinic.card_batches b order by b.at desc limit 50");
export const cardsIn = (q: Q, batch: string) => (isId(batch) ? many<{ code: string; number: string; kind: "member" | "gift"; design: string }>(q, "select code, number, kind, design from clinic.cards where batch_id = $1 order by number", [batch]) : Promise.resolve([]));
export type Found = { id: string; kind: Card["kind"]; code: string; number: string; design: string; state: "blank" | "active" | "lost" | "ended"; patient_id: string | null; name: string | null; mobile: string | null; toman: number | null };
/** A card by the code in its QR or chip, or by the number printed on it. */
export async function cardBy(q: Q, raw: string): Promise<Found | undefined> {
  const code = codeIn(raw), number = code ? null : readNumber(raw);
  return code || number ? one<Found>(q, `select c.id, c.kind, c.code, c.number, c.design, c.state, c.patient_id, p.name, p.mobile, c.toman from clinic.cards c left join clinic.patients p on p.id = c.patient_id where ${code ? "c.code" : "c.number"} = $1`, [code ?? number]) : undefined;
}
/** Puts a printed card in someone's hand. An earlier printed one stops working. */
export async function handCard(db: Db, s: Staff, raw: string, patient: string) {
  await mayOpen(db, s, patient);
  await transaction(db, async (c) => {
    const card = await cardBy(c, raw);
    if (!card || card.kind !== "member") throw new Refused("این کارت پیدا نشد. شماره‌ی روی کارت را بنویسید یا آن را بخوانید.");
    if (card.state !== "blank") throw new Refused(card.patient_id === patient ? "همین کارت دست خودش است." : "این کارت قبلاً به کسی داده شده است.");
    if (!(await isMember(c, patient))) throw new Refused("اول باید عضو باشگاه باشد.");
    await c.query("update clinic.cards set state = 'ended', ended_at = now(), updated_at = now() where patient_id = $1 and kind = 'member' and state = 'active'", [patient]);
    const done = await one(c, "update clinic.cards set state = 'active', patient_id = $2, given_at = now(), given_by = $3, updated_at = now() where id = $1 and state = 'blank' returning 1", [card.id, patient, s.id]);
    if (!done) throw new Refused("این کارت همین حالا به کس دیگری داده شد.");
    await log(c, s.id, "club.card", { patient, detail: { number: card.number } });
  });
}
export async function loseCard(db: Db, s: Staff, id: string) {
  const card = isId(id) ? await one<{ patient_id: string | null }>(db, "select patient_id from clinic.cards where id = $1 and state = 'active' and kind = 'member'", [id]) : undefined;
  if (!card?.patient_id) throw new Refused("کارت پیدا نشد.");
  await mayOpen(db, s, card.patient_id);
  await db.query("update clinic.cards set state = 'lost', ended_at = now(), updated_at = now() where id = $1", [id]);
  await db.query("delete from clinic.patient_sessions where patient_id = $1 and scope = 'club'", [card.patient_id]);
  await log(db, s.id, "club.lost", { patient: card.patient_id });
}
/** A gift card without plastic: it exists from the moment it is paid for. Inside that transaction. */
export async function newGiftCard(c: Q, staff: string, design: string, toman: number) {
  const number = await newNumber(c);
  return (await one<{ id: string; code: string; number: string }>(c, "insert into clinic.cards (kind, code, number, design, state, toman, given_at, given_by) values ('gift', $1, $2, $3, 'active', $4, now(), $5) returning id, code, number", [letters(12), number, designs.some((d) => d.id === design) ? design : designs[0].id, toman, staff]))!;
}
/** What a gift card costs stands on the buyer's bill and among the day's payments, whatever it is made of. */
export async function billGift(c: Q, s: Staff, x: { buyer: string; office: string; method: string; toman: number; card: string }) {
  await c.query("insert into clinic.charges (patient_id, office, day, label, toman, staff_id) values ($1, $2, $3, 'کارت هدیه', $4, $5)", [x.buyer, x.office, today(), x.toman, s.id]);
  await c.query("insert into clinic.payments (patient_id, office, day, method, toman, staff_id, note) values ($1, $2, $3, $4, $5, $6, $7)", [x.buyer, x.office, today(), x.method, x.toman, s.id, `card:${x.card}`]);
}
/** The name its owner wants on their invitation, or none. */
export async function nameInvite(db: Db, patient: string, as: string) {
  const name = as.replace(/[<>\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  if (name && !/^[\p{L}\p{M}\u200c .'-]+$/u.test(name)) throw new Refused("فقط نام بنویسید، بدون شماره و علامت.");
  if (!(await one(db, "update clinic.members set invite_as = $2, updated_at = now() where patient_id = $1 and left_at is null returning 1", [patient, name || null]))) throw new Refused("اول باید عضو باشگاه باشید.");
}
/** The old address leads nowhere from now on. */
export async function newInvite(db: Db, patient: string) {
  if (!(await one(db, "update clinic.members set invite = $2, updated_at = now() where patient_id = $1 and left_at is null returning 1", [patient, letters(6)]))) throw new Refused("اول باید عضو باشگاه باشید.");
}
/** What a friend sees on an invitation: only the name its owner put there, and what the club's rules say of guests. */
export async function invitation(q: Q, invite: string): Promise<{ as: string | null; guest: number } | null> {
  const row = /^[a-z0-9]{6}$/.test(invite) ? await one<{ as: string | null }>(q, "select invite_as as as from clinic.members where invite = $1 and left_at is null", [invite]) : undefined;
  if (!row) return null;
  const r = await clubRules(q);
  return { as: row.as, guest: r.on ? r.friend.guest : 0 };
}
export const inviteAs = async (q: Q, patient: string) => (await one<{ as: string | null }>(q, "select invite_as as as from clinic.members where patient_id = $1 and left_at is null", [patient]))?.as ?? null;
/** A gift card is sold: it is billed and paid by whoever buys it, and carries that amount until someone uses it. */
export async function sellGift(db: Db, s: Staff, x: { raw: string; buyer: string; toman: number | null; method: string; office: string }) {
  await mayOpen(db, s, x.buyer);
  mayWorkAt(s, x.office);
  if (!x.toman || x.toman < 100_000 || x.toman > 200_000_000) throw new Refused("مبلغ کارت هدیه را وارد کنید.");
  if (!["pos", "card", "cash"].includes(x.method)) throw new Refused("روش پرداخت را انتخاب کنید.");
  const toman = x.toman;
  await transaction(db, async (c) => {
    if (s.role === "assistant" && (await one(c, "select 1 from clinic.closes where office = $1 and day = $2", [x.office, today()]))) throw new Refused("حساب امروز بسته شده است.");
    const card = await cardBy(c, x.raw);
    if (!card || card.kind !== "gift" || card.state !== "blank") throw new Refused("این کارت هدیه‌ی تازه نیست.");
    await billGift(c, s, { buyer: x.buyer, office: x.office, method: x.method, toman, card: card.id });
    if (!(await one(c, "update clinic.cards set state = 'active', toman = $2, given_at = now(), given_by = $3, updated_at = now() where id = $1 and state = 'blank' returning 1", [card.id, x.toman, s.id]))) throw new Refused("این کارت همین حالا فروخته شد.");
    await log(c, s.id, "club.giftcard", { patient: x.buyer, detail: { toman: x.toman, number: card.number } });
  });
}
/** What a gift card holds goes to whoever brings it, whole, and is theirs for two years. */
export async function useGift(db: Db, s: Staff | null, raw: string, patient: string, day = today()) {
  if (s) await mayOpen(db, s, patient);
  return transaction(db, async (c) => {
    const card = await cardBy(c, raw), r = await clubRules(c);
    if (!card || card.kind !== "gift" || card.state !== "active" || !card.toman) throw new Refused("این کارت هدیه پیدا نشد یا قبلاً استفاده شده است.");
    if (!(await isMember(c, patient))) throw new Refused("اول باید عضو باشگاه باشد.");
    if (!(await one(c, "update clinic.cards set state = 'ended', patient_id = $2, ended_at = now(), updated_at = now() where id = $1 and state = 'active' returning 1", [card.id, patient]))) throw new Refused("این کارت همین حالا استفاده شد.");
    await give(c, r, { patient, kind: "card", toman: card.toman, tag: `card:${card.id}`, staff: s?.id, ends: addDays(day, 730) }, day);
    await log(c, s?.id ?? null, "club.giftused", { patient, detail: { toman: card.toman } });
    return card.toman;
  });
}

/* each morning */
export async function morning(db: Db, day = today()) {
  const r = await clubRules(db);
  if (!r.on) return { birthdays: 0, ending: 0 };
  const [year, month, d] = persianParts(day), link = `${ORIGIN}/me`, amount = (n: number) => `${n.toLocaleString("fa-IR")} تومان`;
  let birthdays = 0, ending = 0;
  if (r.birthday) for (const p of await many<{ id: string; news: boolean }>(db, "select p.id, p.news from clinic.members m join clinic.patients p on p.id = m.patient_id where m.left_at is null and m.born_month = $1 and (m.born_day = $2 or ($3 and m.born_day > $2))", [month, d, persianMonth(day)[1] === day]))
    birthdays += await transaction(db, async (c) => {
      if (!(await give(c, r, { patient: p.id, kind: "birthday", toman: r.birthday, tag: `birthday:${year}`, ends: addDays(day, 60) }, day))) return 0;
      if (p.news) await notify(c, "club.birthday", { to: { patient: p.id }, key: `birthday ${year}`, facts: { toman: amount(r.birthday), day: longDay(addDays(day, 60)), link } });
      return 1;
    });
  // One note a month before credit ends, never a second.
  for (const p of await many<{ id: string; toman: number; ends: string }>(db, `select p.id, sum(x.rest)::bigint as toman, min(x.ends) as ends from clinic.members m join clinic.patients p on p.id = m.patient_id
    join lateral (select c.ends, c.toman - coalesce((select sum(u.toman) from clinic.credit_uses u where u.credit_id = c.id and u.void_at is null), 0) as rest from clinic.credits c where c.patient_id = p.id and c.void_at is null and c.ends = $1::date + 30) x on x.rest > 0
    where m.left_at is null and p.news group by 1`, [day])) if ((await notify(db, "club.ending", { to: { patient: p.id }, key: `ending ${p.ends}`, facts: { toman: amount(p.toman), day: longDay(p.ends), link } })).went) ending++;
  return { birthdays, ending };
}

/* how it is doing */
export type ClubNumbers = { members: number; fresh: number; owed: number; ending: number; given: number; used: number; paid: number; back: [number, number]; backRest: [number, number] };
export async function clubNumbers(q: Q, day = today()): Promise<ClubNumbers> {
  const from = addDays(day, -90);
  const a = (await one<Omit<ClubNumbers, "back" | "backRest">>(q, `select
    (select count(*)::int from clinic.members where left_at is null) as members, (select count(*)::int from clinic.members where left_at is null and joined_at >= $1::date - 30) as fresh,
    (select coalesce(sum(greatest(0, c.toman - coalesce((select sum(u.toman) from clinic.credit_uses u where u.credit_id = c.id and u.void_at is null), 0))), 0)::bigint from clinic.credits c join clinic.members m on m.patient_id = c.patient_id and m.left_at is null where c.void_at is null and c.ends >= $1) as owed,
    (select coalesce(sum(greatest(0, c.toman - coalesce((select sum(u.toman) from clinic.credit_uses u where u.credit_id = c.id and u.void_at is null), 0))), 0)::bigint from clinic.credits c join clinic.members m on m.patient_id = c.patient_id and m.left_at is null where c.void_at is null and c.ends between $1 and $1::date + 45) as ending,
    (select coalesce(sum(toman), 0)::bigint from clinic.credits where void_at is null and at >= $2) as given,
    (select coalesce(sum(toman), 0)::bigint from clinic.payments where void_at is null and method = 'credit' and day >= $2) as used,
    (select coalesce(sum(toman), 0)::bigint from clinic.payments where void_at is null and method <> 'credit' and day >= $2) as paid`, [day, from]))!;
  // Of the checks and repeats that fell due, how many came, for members and for the rest.
  const due = await many<{ member: boolean; n: number; came: number }>(q, `select exists (select 1 from clinic.members m where m.patient_id = r.patient_id and m.joined_at::date <= r.due) as member, count(*)::int as n,
    count(*) filter (where exists (select 1 from clinic.visits v where v.patient_id = r.patient_id and v.status in ('arrived', 'done') and v.day between r.due - 14 and r.due + 30))::int as came
    from clinic.returns r where r.kind in ('review', 'repeat') and r.due between $1::date - 210 and $1::date - 30 group by 1`, [day]);
  const pair = (m: boolean): [number, number] => { const x = due.find((y) => y.member === m); return [x?.came ?? 0, x?.n ?? 0]; };
  return { ...a, back: pair(true), backRest: pair(false) };
}
/** What these rules would have cost over the last ninety days, if everyone who paid had been a member. */
export async function whatIf(q: Q, r: ClubRules, day = today()) {
  const from = addDays(day, -90);
  const rows = await many<{ item: string | null; paid: number; patient: string; visit: string | null }>(q, `select t.item, m.patient_id as patient, m.visit_id as visit, sum(c.toman * least(1, m.n::numeric / b.n))::bigint as paid from (select patient_id, visit_id, sum(toman) as n from clinic.payments where void_at is null and method <> 'credit' and day >= $1 and visit_id is not null group by 1, 2 having sum(toman) > 0) m
    join (select visit_id, sum(toman) as n from clinic.charges where void_at is null group by 1) b on b.visit_id = m.visit_id join clinic.charges c on c.visit_id = m.visit_id and c.void_at is null left join clinic.treatments t on t.id = c.treatment_id group by 1, 2, 3`, [from]);
  const paid = rows.reduce((n, x) => n + x.paid, 0), per = new Map<string, number>();
  for (const x of rows) per.set(x.visit!, (per.get(x.visit!) ?? 0) + (x.paid * (r.rates[(x.item && groupOf(x.item)) || OTHER] ?? 0)) / 100);
  const back = [...per.values()].reduce((n, x) => n + down(r.cap ? Math.min(x, r.cap) : x), 0);
  return { paid, back, share: paid ? (back / paid) * 100 : 0, people: new Set(rows.map((x) => x.patient)).size };
}
export type MemberRow = { id: string; name: string; mobile: string; ready: number; visits: number; last: string | null; plastic: boolean };
export const membersList = (q: Q, s: Staff, words = "", day = today()) => many<MemberRow>(q, `select p.id, p.name, p.mobile, (select max(v.day) from clinic.visits v where v.patient_id = p.id and v.status = 'done') as last,
    (select count(*)::int from clinic.visits v where v.patient_id = p.id and v.status = 'done' and v.day > $1::date - ${YEAR}) as visits, exists (select 1 from clinic.cards k where k.patient_id = p.id and k.kind = 'member' and k.state = 'active') as plastic,
    (select coalesce(sum(greatest(0, c.toman - coalesce((select sum(u.toman) from clinic.credit_uses u where u.credit_id = c.id and u.void_at is null), 0))), 0)::bigint from clinic.credits c where c.patient_id = p.id and c.void_at is null and $1::date between c.opens and c.ends) as ready
  from clinic.members m join clinic.patients p on p.id = m.patient_id where m.left_at is null and ($3 = 'doctor' or p.office = any($2) or exists (select 1 from clinic.visits v where v.patient_id = p.id and v.office = any($2))) and ($4 = '' or p.name ilike '%' || $4 || '%' or p.mobile like '%' || $4) order by ready desc, last desc nulls last limit 100`, [day, s.offices, s.role, latinDigits(words.trim()).replace(/[%_\\]/g, "").slice(0, 60)]);
export type Move = { at: Date; label: string; toman: number; ends: string | null; void: boolean };
/** Everything that went in and out, newest first. */
export async function moves(q: Q, patient: string): Promise<Move[]> {
  const rows = await many<{ at: Date; kind: string; why: string | null; toman: number; ends: string | null; void: boolean }>(q, `select * from (select at, kind, why, toman, ends, void_at is not null as void from clinic.credits where patient_id = $1
    union all select min(u.at), case when m.toman < 0 then 'back' else 'spent' end, null, -sum(u.toman)::bigint, null, bool_and(u.void_at is not null) from clinic.credit_uses u join clinic.credits c on c.id = u.credit_id join clinic.payments m on m.id = u.payment_id where c.patient_id = $1 group by m.id, m.toman) x order by at desc limit 60`, [patient]);
  return rows.map((r) => ({ at: r.at, toman: r.toman, ends: r.ends, void: r.void, label: r.kind === "spent" ? "پرداخت با اعتبار" : r.kind === "back" ? "برگشت پول" : `${creditKinds[r.kind as CreditKind]}${r.why ? `، ${r.why}` : ""}` }));
}
export type { Client };
export { cardUrl, check, codeIn, isNumber, readNumber } from "./cardno";
