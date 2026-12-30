/**
 * The books beside the bank. A statement is read, each of its lines looks for the entry it belongs to, and only what finds
 * none is left for a person. Reading the same file twice adds nothing. A guess is shown as a guess and waits for a yes.
 */
import { methodName, type Method } from "@/content/money";
import type { OfficeId } from "@/content/practice";
import { accountOf, dayTills, type Account, type Parts } from "./accounts";
import { idOf, isShut, tell } from "./books";
import { addDays, clockNow, daysBetween, faDigits, latinDigits, today } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { changeWay, closeOf } from "./money";
import { Refused } from "./refused";
import { readSum, type Grid } from "./sheets";
import { log, type Staff } from "./staff";
import { again, guess, orderOf, readClock, readDay, toToman, type Mapping, type Role } from "./tables";

export const bankRoles: readonly Role[] = [
  { id: "day", name: "تاریخ", need: true, heads: /تاریخ|date|روز/ }, { id: "clock", name: "ساعت", heads: /ساعت|زمان|time/ },
  { id: "in", name: "واریز", heads: /بستانکار|واریز|credit|deposit|گردش بس/ }, { id: "out", name: "برداشت", heads: /بدهکار|برداشت|debit|withdraw/ },
  { id: "toman", name: "مبلغ", heads: /مبلغ|amount|گردش/ }, { id: "ref", name: "شماره‌ی پیگیری", heads: /پیگیری|ارجاع|مرجع|rrn|رهگیری|سریال|شماره سند|reference|trace/ },
  { id: "about", name: "شرح", heads: /شرح|توضیح|بابت|description|نوع تراکنش/ }, { id: "fee", name: "کارمزد", heads: /کارمزد|fee/ }, { id: "state", name: "وضعیت", heads: /وضعیت|نتیجه|status/ },
];
export type Found = { day: string; clock: string | null; toman: number; odd: number; ref: string | null; about: string | null; fee: number };
export type Trouble = { row: number; why: string };
/** The lines of a statement. A row that says neither a day nor an amount is paper; one that says only half is named. */
export function readBank(grid: Grid, m: Mapping): { lines: Found[]; bad: Trouble[] } {
  const at = (r: string[], k: string) => (m.cols[k] === undefined ? "" : r[m.cols[k]!] ?? ""), body = grid.slice(m.from), order = orderOf(body.map((r) => at(r, "day"))), lines: Found[] = [], bad: Trouble[] = [];
  body.forEach((r, i) => {
    const row = m.from + i + 1, d = at(r, "day"), day = readDay(d, order), sums = ["in", "out", "toman"].map((k) => at(r, k)), said = sums.some((x) => x && x !== "0");
    if (!d && (!said || /جمع|مانده|total/i.test(r.join(" ")))) return;
    if (/جمع کل|^جمع|مانده از قبل|نقل از|total/i.test(r.join(" ").trim()) && !day) return;
    if (/ناموفق|لغو|اصلاحیه شده|failed|declined|reversed/i.test(at(r, "state"))) return;
    const [into, out, plain] = sums.map((x) => readSum(x)), n = into ? Math.abs(into) : out ? -Math.abs(out) : plain ?? 0;
    if (!day) { if (said) bad.push({ row, why: d ? `تاریخ «${d.slice(0, 20)}» خوانده نشد` : "تاریخ ندارد" }); return; }
    if (sums.some((x, k) => x && [into, out, plain][k] === null)) return void bad.push({ row, why: `مبلغ «${sums.find((x, k) => x && [into, out, plain][k] === null)!.slice(0, 20)}» خوانده نشد` });
    if (!n) return;
    if (day > addDays(today(), 1)) return void bad.push({ row, why: "تاریخش هنوز نرسیده است" });
    const about = at(r, "about").slice(0, 200) || null, sign = !into && !out && n > 0 && /^\s*(?:برداشت|بدهکار)/.test(at(r, "about")) ? -1 : 1, fee = readSum(at(r, "fee"));
    lines.push({ day, clock: readClock(at(r, "clock")) ?? readClock(d), ...toToman(n * sign, m.unit), ref: latinDigits(at(r, "ref")).replace(/\s/g, "").slice(0, 40) || null, about, fee: fee ? Math.abs(toToman(fee, m.unit).toman) : 0 });
  });
  return { lines, bad };
}
/** How the file of this account is read: as last time, or as it seems the first time. `sure` says nobody has to look. */
export function planBank(grid: Grid, a: Account): { map: Mapping; sure: boolean } {
  const known = again(grid, a.map, bankRoles);
  if (known) return { map: known, sure: true };
  return { map: guess(grid, bankRoles, (c) => { const n = readSum(c); return n !== null && Math.abs(n) >= 1000; }, "rial"), sure: false };
}
/** One line is one row for ever: the same words on it make the same id. Two equal ones on one day are told apart by their turn. */
export function withIds(account: string, lines: readonly Found[]) {
  const seen = new Map<string, number>();
  return lines.map((l) => { const k = [l.day, l.clock, l.toman, l.odd, l.ref].join("|"), n = seen.get(k) ?? 0; seen.set(k, n + 1); return { ...l, id: idOf("bank", account, k, n) }; });
}
export const mayMatch = (s: Staff) => { if (s.role === "assistant") throw new Refused("تطبیق با بانک با پزشک است."); };

export type Imported = { made: number; same: number; matched: number; left: number; fees: number };
export async function importBank(db: Db, s: Staff, x: { account: string; grid: Grid; map: Mapping; name: string; hash: string }): Promise<Imported> {
  mayMatch(s);
  if (x.map.cols.day === undefined || ["toman", "in", "out"].every((k) => x.map.cols[k] === undefined)) throw new Refused("ستون تاریخ و مبلغ را انتخاب کنید.");
  return transaction(db, async (c) => {
    const a = await accountOf(c, x.account);
    if (!a || a.kind === "cash" || a.kind === "box") throw new Refused("حساب را انتخاب کنید.");
    await c.query("select pg_advisory_xact_lock(hashtext($1))", [`import ${a.id}`]);
    const { lines } = readBank(x.grid, x.map), all = withIds(a.id, lines);
    if (!all.length) throw new Refused("هیچ ردیفی خوانده نشد. ستون‌ها را دوباره نگاه کنید.");
    await c.query("update clinic.accounts set map = $2, updated_at = now() where id = $1 and map is distinct from $2::jsonb", [a.id, JSON.stringify(x.map)]);
    const have = new Set((await many<{ id: string }>(c, "select id from clinic.bank_lines where id = any($1::uuid[]) and state <> 'undone'", [all.map((l) => l.id)])).map((r) => r.id)), fresh = all.filter((l) => !have.has(l.id));
    if (!fresh.length) return { made: 0, same: all.length, matched: 0, left: (await leftOf(c, a.id)).length, fees: 0 };
    const { id } = (await one<{ id: string }>(c, "insert into clinic.imports (kind, account_id, name, hash, made, staff_id) values ('bank', $1, $2, $3, $4, $5) returning id", [a.id, x.name.slice(0, 120), x.hash, fresh.length, s.id]))!;
    for (let i = 0; i < fresh.length; i += 200) await c.query(`insert into clinic.bank_lines (id, account_id, import_id, day, clock, toman, odd, ref, about)
      select r.id, $1, $2, r.day, r.clock, r.toman, r.odd, r.ref, r.about from jsonb_to_recordset($3::jsonb) as r(id uuid, day date, clock text, toman bigint, odd smallint, ref text, about text)
      on conflict (id) do update set state = 'open', why = null, import_id = excluded.import_id, about = excluded.about where clinic.bank_lines.state = 'undone'`, [a.id, id, JSON.stringify(fresh.slice(i, i + 200))]);
    // What the bank took for itself, as spending of the day it was taken.
    const perDay = new Map<string, number>(); for (const l of fresh) if (l.fee) perDay.set(l.day, (perDay.get(l.day) ?? 0) + l.fee);
    for (const [day, n] of perDay) if (!(await isShut(c, day))) await c.query("insert into clinic.expenses (office, day, kind, label, toman, staff_id, account_id, import_id) values ($1, $2, 'bank', $3, $4, $5, $6, $7)", [a.office, day, `کارمزد ${a.name}`, n, s.id, a.id, id]);
    const matched = await autoMatch(c, s, a, id), left = await leftOf(c, a.id), missing = await notInBank(c, a);
    if (missing.length) await tell(c, { kind: "bank", about: `${a.id} ${id}`, office: a.office, toman: missing.reduce((n, m) => n + m.toman, 0), link: `/clinic/money?view=bank&account=${a.id}`, detail: { n: missing.length, account: a.name } });
    await log(c, s.id, "bank.import", { detail: { account: a.name, rows: fresh.length } });
    const fees = (await one<{ n: number }>(c, "select coalesce(sum(toman), 0)::bigint as n from clinic.expenses where import_id = $1 and kind = 'bank' and void_at is null", [id]))!.n;
    return { made: fresh.length, same: all.length - fresh.length, matched, left: left.length, fees };
  });
}

/* finding which belongs to which */
type L = { id: string; day: string; clock: string | null; toman: number; ref: string | null; about: string | null };
type E = { id: string; what: "payment_id" | "expense_id" | "transfer_id"; day: string; at: Date; toman: number; ref: string | null };
const bare = (r: string | null) => latinDigits(r ?? "").replace(/\D/g, "").replace(/^0+/, "");
const sameRef = (a: string | null, b: string | null) => { const [x, y] = [bare(a), bare(b)]; return x.length >= 4 && y.length >= 4 && (x === y || (Math.min(x.length, y.length) >= 6 && (x.endsWith(y) || y.endsWith(x)))); };
const FEE = /کارمزد|آبونمان|ابونمان|هزینه پیامک|service charge|\bfee\b/i;
/** The entries of an account that no line of the bank stands beside yet. */
const entries = (q: Q, a: Account, from: string, to: string) => many<E>(q, `select m.id, 'payment_id' as what, m.day, m.at, m.toman, m.ref from clinic.payments m where coalesce(m.account_id, clinic.till(m.office, m.method)) = $1 and m.void_at is null and m.method <> 'credit' and m.day between $2 and $3 and not exists (select 1 from clinic.matches x where x.payment_id = m.id and x.void_at is null)
  union all select t.id, 'transfer_id', t.day, t.at, case when t.to_id = $1 then t.toman else -t.toman end, t.ref from clinic.transfers t where (t.to_id = $1 or t.from_id = $1) and t.void_at is null and t.day between $2 and $3 and not exists (select 1 from clinic.matches x where x.transfer_id = t.id and x.void_at is null)
  union all select e.id, 'expense_id', e.day, e.at, -e.toman, e.ref from clinic.expenses e where e.account_id = $1 and e.void_at is null and e.day between $2 and $3 and e.import_id is null and not exists (select 1 from clinic.matches x where x.expense_id = e.id and x.void_at is null)`, [a.id, from, to]);
async function join(c: Q, line: string, list: readonly Pick<E, "id" | "what">[], how: "auto" | "hand", staff: string) {
  for (const e of list) await c.query(`insert into clinic.matches (id, line_id, ${e.what}, how, staff_id) values (case when exists (select 1 from clinic.matches where id = $1) then gen_random_uuid() else $1::uuid end, $2, $3, $4, $5)`, [idOf("match", line, e.id), line, e.id, how, staff]);
  await c.query("update clinic.bank_lines set state = 'done', why = null where id = $1", [line]);
}
/** From the surest sign to the weakest, and never past a doubt: the tracking number, then the amount and the day, then the days after, then the sum of a day. */
export async function autoMatch(c: Q, s: Staff, a: Account, from: string | null = null): Promise<number> {
  let lines = await many<L>(c, "select id, day, clock, toman, ref, about from clinic.bank_lines where account_id = $1 and state = 'open' order by day, clock nulls last, id", [a.id]);
  if (!lines.length) return 0;
  let done = 0, list = await entries(c, a, addDays(lines[0]!.day, -4), addDays(lines.at(-1)!.day, 3));
  const pair = async (l: L, es: E[]) => { await join(c, l.id, es, "auto", s.id); const gone = new Set(es.map((e) => e.id)); list = list.filter((e) => !gone.has(e.id)); lines = lines.filter((x) => x !== l); done++; };
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)), far = (l: L, e: E) => (l.clock && e.what === "payment_id" ? Math.abs(mins(l.clock) - mins(clockNow(e.at))) : 0);
  for (const l of [...lines]) { const es = list.filter((e) => e.toman === l.toman && sameRef(e.ref, l.ref) && Math.abs(daysBetween(e.day, l.day)) <= 4); if (es.length === 1) await pair(l, es); }
  // The same amount on the same day. When the bank has fewer than we wrote, someone has to say which one is missing.
  const byKey = new Map<string, L[]>(); for (const l of lines) byKey.set(`${l.day} ${l.toman}`, [...(byKey.get(`${l.day} ${l.toman}`) ?? []), l]);
  for (const ls of byKey.values()) { const es = list.filter((e) => e.day === ls[0]!.day && e.toman === ls[0]!.toman); if (!es.length || ls.length < es.length) continue; let free = [...ls]; for (const e of es) { const l = free.sort((x, y) => far(x, e) - far(y, e))[0]!; free = free.filter((x) => x !== l); await pair(l, [e]); } }
  // Money that reached the bank a little later, when only one can be meant.
  for (const l of [...lines]) { const near = (e: E, x: L) => e.toman === x.toman && daysBetween(e.day, x.day) >= -1 && daysBetween(e.day, x.day) <= 3, es = list.filter((e) => near(e, l)); if (es.length === 1 && lines.filter((x) => near(es[0]!, x)).length === 1) await pair(l, es); }
  // One line for a whole day of a card reader.
  for (const l of [...lines].filter((x) => x.toman > 0)) for (const back of [0, 1, 2]) { const es = list.filter((e) => e.what === "payment_id" && e.day === addDays(l.day, -back)); if (es.length > 1 && es.reduce((n, e) => n + e.toman, 0) === l.toman) { await pair(l, es); break; } }
  for (const l of [...lines].filter((x) => x.toman < 0 && FEE.test(x.about ?? ""))) {
    if (await isShut(c, l.day)) continue;
    const { id } = (await one<{ id: string }>(c, "insert into clinic.expenses (office, day, kind, label, toman, staff_id, account_id, ref, import_id) select $1, day, 'bank', $2, $3, $4, account_id, ref, coalesce($6::uuid, import_id) from clinic.bank_lines where id = $5 returning id", [a.office, `کارمزد ${a.name}`, -l.toman, s.id, l.id, from]))!;
    await pair(l, [{ id, what: "expense_id", day: l.day, at: new Date(), toman: l.toman, ref: null }]);
  }
  return done;
}

export type Left = L & { odd: number; hints: Hint[] };
/** A guess, in the parts a sentence is made of. `other` is the way it was written down, when that is what seems wrong. */
export type Hint = { payment: string; patient: string; name: string; toman: number; day: string; clock: string; other: string | null };
const leftOf = (q: Q, account: string) => many<L & { odd: number }>(q, "select id, day, clock, toman, odd, ref, about from clinic.bank_lines where account_id = $1 and state = 'open' order by day desc, clock desc nulls last limit 200", [account]);
/** What the bank has and the books do not, with what it may be. */
export async function left(q: Q, a: Account): Promise<Left[]> {
  const lines = await leftOf(q, a.id);
  if (!lines.length) return [];
  const near = await many<{ id: string; patient_id: string; name: string; toman: number; day: string; at: Date; method: Method; mine: boolean }>(q, `select m.id, m.patient_id, p.name, m.toman, m.day, m.at, m.method, coalesce(m.account_id, clinic.till(m.office, m.method)) = $1 as mine from clinic.payments m join clinic.patients p on p.id = m.patient_id
    where m.void_at is null and m.method <> 'credit' and m.toman = any($2::bigint[]) and m.day between $3::date - 3 and $4::date + 1 and ($5::text is null or m.office = $5) and not exists (select 1 from clinic.matches x where x.payment_id = m.id and x.void_at is null) order by m.at`, [a.id, [...new Set(lines.map((l) => l.toman))], lines.at(-1)!.day, lines[0]!.day, a.office]);
  return lines.map((l) => ({ ...l, hints: near.filter((m) => m.toman === l.toman && daysBetween(m.day, l.day) >= -1 && daysBetween(m.day, l.day) <= 3 && (m.mine || m.day === l.day)).slice(0, 4).map((m) => ({ payment: m.id, patient: m.patient_id, name: m.name, toman: m.toman, day: m.day, clock: clockNow(m.at), other: m.mine ? null : methodName[m.method] })) }));
}
export type Missing = { id: string; patient_id: string; name: string; toman: number; day: string; ref: string | null };
/** What the books have and the bank does not, in the days its statements cover. The last two days may still be on their way. */
export const notInBank = (q: Q, a: Account) => many<Missing>(q, `select m.id, m.patient_id, p.name, m.toman, m.day, m.ref from clinic.payments m join clinic.patients p on p.id = m.patient_id, (select min(day) as first, max(day) as last from clinic.bank_lines where account_id = $1 and state <> 'undone') b
  where coalesce(m.account_id, clinic.till(m.office, m.method)) = $1 and m.void_at is null and m.method <> 'credit' and m.day between b.first and b.last - 2 and not exists (select 1 from clinic.matches x where x.payment_id = m.id and x.void_at is null) order by m.day desc limit 100`, [a.id]);

/** A person says which payment a line is. When it was written down another way, that is put right with the same press. */
export async function matchByHand(db: Db, s: Staff, line: string, payment: string) {
  mayMatch(s);
  const l = isId(line) ? await one<{ account_id: string; toman: number; ref: string | null }>(db, "select account_id, toman, ref from clinic.bank_lines where id = $1 and state = 'open'", [line]) : undefined, m = isId(payment) ? await one<{ toman: number; account: string }>(db, "select toman, coalesce(account_id, clinic.till(office, method)) as account from clinic.payments where id = $1 and void_at is null", [payment]) : undefined;
  if (!l || !m) throw new Refused("این ردیف قبلاً بررسی شده است.");
  if (l.toman !== m.toman) throw new Refused("مبلغ این دو یکی نیست.");
  const id = m.account === l.account_id ? payment : await changeWay(db, s, payment, l.account_id, l.ref);
  await transaction(db, async (c) => {
    if (!(await one(c, "select 1 from clinic.bank_lines where id = $1 and state = 'open' for update", [line]))) throw new Refused("این ردیف همین حالا بررسی شد.");
    await join(c, line, [{ id, what: "payment_id" }], "hand", s.id);
  });
}
/** A line that is spending of the clinic, or has nothing to do with it. */
export async function settleLine(db: Db, s: Staff, line: string, x: { expense: { kind: string; label: string; office: OfficeId | null } } | { aside: string }) {
  mayMatch(s);
  await transaction(db, async (c) => {
    const l = isId(line) ? await one<L & { account_id: string }>(c, "select id, account_id, day, clock, toman, ref, about from clinic.bank_lines where id = $1 and state = 'open' for update", [line]) : undefined;
    if (!l) throw new Refused("این ردیف قبلاً بررسی شده است.");
    if ("aside" in x) return void (await c.query("update clinic.bank_lines set state = 'aside', why = $2 where id = $1", [line, x.aside.trim().slice(0, 200) || "به مطب ربطی ندارد"]));
    if (l.toman >= 0) throw new Refused("این ردیف واریز است و هزینه نیست.");
    if (await isShut(c, l.day)) throw new Refused("این ماه بسته شده است.");
    if (!x.expense.label.trim()) throw new Refused("شرح هزینه را بنویسید.");
    const { id } = (await one<{ id: string }>(c, "insert into clinic.expenses (office, day, kind, label, toman, staff_id, account_id, ref) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id", [x.expense.office, l.day, x.expense.kind, x.expense.label.trim().slice(0, 120), -l.toman, s.id, l.account_id, l.ref]))!;
    await join(c, line, [{ id, what: "expense_id" }], "hand", s.id);
    await log(c, s.id, "expense.add", { detail: { toman: -l.toman, kind: x.expense.kind } });
  });
}
/** Everything that is left of an account and has no guess beside it is the owner's own business. */
export async function restAside(db: Db, s: Staff, account: string) {
  mayMatch(s);
  const a = await accountOf(db, account);
  if (!a) throw new Refused("پیدا نشد.");
  const ids = (await left(db, a)).filter((l) => !l.hints.length).map((l) => l.id);
  await db.query("update clinic.bank_lines set state = 'aside', why = 'به مطب ربطی ندارد' where id = any($1::uuid[]) and state = 'open'", [ids]);
  await log(db, s.id, "bank.aside", { detail: { n: ids.length } });
  return ids.length;
}

/* a difference at the end of a day, and what it may be */
export type Reason = { kind: "way"; payment: string; name: string; toman: number; clock: string; from: string; to: string; account: string } | { kind: "twice"; payment: string; name: string; toman: number; clock: string; in: string } | { kind: "unwritten"; patient: string; name: string; toman: number; in: string };
/** Worked out from the entries, not guessed by a model: each reason is an entry of exactly the amount that is missing. */
export async function explain(q: Q, office: OfficeId, day: string): Promise<Reason[]> {
  const close = await closeOf(q, office, day);
  if (!close) return [];
  const now = await dayTills(q, office, day), off = now.flatMap((t) => { const c = (close.parts as Parts)[t.id]; return c && c.counted !== t.expected ? [{ ...t, by: c.counted - t.expected }] : []; });
  if (!off.length) return [];
  const paid = await many<{ id: string; patient: string; name: string; toman: number; at: Date; account: string }>(q, "select m.id, m.patient_id as patient, p.name, m.toman, m.at, coalesce(m.account_id, clinic.till(m.office, m.method)) as account from clinic.payments m join clinic.patients p on p.id = m.patient_id where m.office = $1 and m.day = $2 and m.void_at is null and m.method <> 'credit' and m.toman > 0 order by m.at", [office, day]), out: Reason[] = [], used = new Set<string>();
  // Too much in one place and too little in another: an entry of that amount was written in the wrong one.
  for (const more of off.filter((t) => t.by > 0)) for (const less of off.filter((t) => t.by < 0)) for (const m of paid.filter((p) => p.account === less.id && p.toman <= more.by && p.toman <= -less.by && (p.toman === more.by || p.toman === -less.by))) if (!used.has(m.id)) { used.add(m.id); out.push({ kind: "way", payment: m.id, name: m.name, toman: m.toman, clock: clockNow(m.at), from: less.name, to: more.name, account: more.id }); }
  for (const less of off.filter((t) => t.by < 0)) for (const m of paid.filter((p) => p.account === less.id && p.toman === -less.by)) if (!used.has(m.id) && paid.some((p) => p.id !== m.id && p.patient === m.patient && p.toman === m.toman && p.at < m.at)) { used.add(m.id); out.push({ kind: "twice", payment: m.id, name: m.name, toman: m.toman, clock: clockNow(m.at), in: less.name }); }
  for (const more of off.filter((t) => t.by > 0)) if (!out.some((r) => r.kind === "way" && r.account === more.id)) for (const p of await many<{ id: string; name: string }>(q, `select p.id, p.name from clinic.patients p where exists (select 1 from clinic.visits v where v.patient_id = p.id and v.office = $1 and v.day = $2 and v.status in ('arrived', 'done'))
      and (select coalesce(sum(toman), 0) from clinic.charges c where c.patient_id = p.id and c.void_at is null) - (select coalesce(sum(toman), 0) from clinic.payments m where m.patient_id = p.id and m.void_at is null) = $3 limit 3`, [office, day, more.by])) out.push({ kind: "unwritten", patient: p.id, name: p.name, toman: more.by, in: more.name });
  return out.slice(0, 4);
}
export const reasonText = (r: Reason) => { const n = `${r.toman.toLocaleString("fa-IR")} تومان`; return r.kind === "way" ? `احتمالاً پرداخت ${n} ${r.name}، ساعت ${faDigits(r.clock)}، در «${r.from}» ثبت شده ولی با «${r.to}» گرفته شده است.` : r.kind === "twice" ? `احتمالاً پرداخت ${n} ${r.name}، ساعت ${faDigits(r.clock)}، دو بار ثبت شده است.` : `احتمالاً ${r.name} ${n} پرداخت کرده و ثبت نشده است. مانده‌اش همین مبلغ است.`; };
