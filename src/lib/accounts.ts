/**
 * Where the money is. A card reader and the bank card are checked against what was taken that day; a drawer and a small-cash
 * box against everything that should be in them since someone last counted. What was counted is the truth, and the next
 * count starts from it.
 */
import type { AccountKind, Method } from "@/content/money";
import type { OfficeId } from "@/content/practice";
import { mayWorkAt } from "./access";
import { hold, isDay, LIMIT, mustBeOpen, tell, whole } from "./books";
import { addDays, today } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { crossOut } from "./patients";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

export type Account = { id: string; office: OfficeId | null; kind: AccountKind; name: string; opening: number; opened_on: string | null; active: boolean; map: unknown };
const order = "order by array_position(array['pos', 'card', 'cash', 'box'], a.kind), a.created_at, a.id";
/** The accounts of these offices, and those that serve both. */
export const accounts = (q: Q, offices: readonly OfficeId[], all = false) => many<Account>(q, `select a.id, a.office, a.kind, a.name, a.opening, a.opened_on, a.active, a.map from clinic.accounts a where (a.office is null or a.office = any($1)) ${all ? "" : "and a.active"} ${order}`, [offices]);
export const accountOf = (q: Q, id: unknown) => (isId(id) ? one<Account>(q, "select id, office, kind, name, opening, opened_on, active, map from clinic.accounts where id = $1", [id]) : Promise.resolve(undefined));
const FIRST = (n: number) => `00000021-0000-4000-a000-00000000000${n}`;
/** The one money goes to when nobody says which. The same as clinic.till() in the database. */
export const tillOf = (office: string, method: string) => (method === "card" ? FIRST(3) : method === "pos" ? FIRST(office === "karaj" ? 1 : 2) : method === "cash" ? FIRST(office === "karaj" ? 4 : 5) : null);
export const boxOf = (office: string) => FIRST(office === "karaj" ? 6 : 7);
/** The account a payment goes to. One that was closed gives way to another of its kind. */
export async function accountFor(q: Q, office: string, method: Method, id?: string | null): Promise<string> {
  const a = await accountOf(q, id || tillOf(office, method)), fits = (x?: Account) => x && x.kind === method && (!x.office || x.office === office);
  if (id && !fits(a)) throw new Refused("این حساب برای این پرداخت نیست.");
  if (a?.active && fits(a)) return a.id;
  if (id) throw new Refused("این حساب بسته شده است. حساب دیگری را انتخاب کنید.");
  const other = (await accounts(q, [office as OfficeId])).find((x) => fits(x));
  return other?.id ?? a!.id;
}

export async function saveAccount(db: Db, s: Staff, x: { id?: string | null; office: string | null; kind: string; name: string; opening: number | null; opened: string | null; active: boolean }) {
  if (s.role === "assistant") throw new Refused("حساب‌ها را پزشک تعریف می‌کند.");
  const name = x.name.trim().slice(0, 60);
  if (name.length < 2) throw new Refused("نام حساب را بنویسید.");
  if (/\d{12,}/.test(name.replace(/[\s-]/g, ""))) throw new Refused("شماره‌ی کامل کارت را ننویسید. چهار رقم آخر کافی است.");
  if (x.office) mayWorkAt(s, x.office);
  const opening = x.opening === null ? 0 : whole(x.opening);
  await transaction(db, async (c) => {
    const old = x.id ? await accountOf(c, x.id) : undefined;
    if (x.id && !old) throw new Refused("پیدا نشد.");
    if (!old && !["pos", "card", "cash", "box"].includes(x.kind)) throw new Refused("نوع حساب را انتخاب کنید.");
    const kind = old?.kind ?? x.kind;
    if (kind !== "card" && !(old?.office ?? x.office)) throw new Refused("مطب این حساب را انتخاب کنید.");
    if (old && !x.active && !(await one(c, "select 1 from clinic.accounts where kind = $1 and active and id <> $2 and (office is not distinct from $3 or office is null)", [kind, old.id, old.office]))) throw new Refused("هر مطب دست‌کم به یک حساب از این نوع نیاز دارد.");
    if (old) await c.query("update clinic.accounts set name = $2, opening = $3, opened_on = $4, active = $5, updated_at = now() where id = $1", [old.id, name, opening, x.opened, x.active]);
    else await c.query("insert into clinic.accounts (office, kind, name, opening, opened_on) values ($1, $2, $3, $4, $5)", [kind === "card" ? x.office || null : x.office, kind, name, opening, x.opened]);
    await log(c, s.id, "account.save", { detail: { name } });
  });
}

/* what should be in it */
const MOVES = `(select m.id, coalesce(m.account_id, clinic.till(m.office, m.method)) as account, m.day, m.at, m.toman, 'in' as way, m.office from clinic.payments m where m.void_at is null and m.method <> 'credit'
  union all select e.id, e.account_id, e.day, e.at, -e.toman, 'spent', e.office from clinic.expenses e where e.void_at is null and e.account_id is not null
  union all select t.id, t.to_id, t.day, t.at, t.toman, 'moved', null from clinic.transfers t where t.void_at is null and t.to_id is not null
  union all select t.id, t.from_id, t.day, t.at, -t.toman, 'moved', null from clinic.transfers t where t.void_at is null and t.from_id is not null)`;
export type Till = { id: string; kind: AccountKind; name: string; opening: number; taken: number; spent: number; moved: number; expected: number };
/** Each account of an office on a day: what it began with, what came and went, and what should be there at the end. */
export async function dayTills(q: Q, office: OfficeId, day: string): Promise<Till[]> {
  const rows = await many<Till & { quiet: boolean }>(q, `with a as (select id, kind, name, opening, opened_on, active, created_at, office from clinic.accounts where office = $1 or office is null),
      base as (select a.id, b.day, b.at, b.counted from a join lateral (select x.day, x.at, (x.parts -> a.id::text ->> 'counted')::bigint as counted from clinic.closes x where x.office = $1 and x.day < $2::date and x.parts ? a.id::text order by x.day desc limit 1) b on a.kind in ('cash', 'box')),
      mv as (select v.account, v.day, v.way, v.toman, case when a.kind in ('pos', 'card') then v.office = $1 and v.day = $2::date and v.way = 'in'
          when b.id is not null then v.day > b.day or v.at > b.at when a.opened_on is not null then v.day >= a.opened_on else a.kind = 'box' or v.day = $2::date end as counts
        from ${MOVES} v join a on a.id = v.account left join base b on b.id = a.id where v.day <= $2::date)
    select a.id, a.kind, a.name, (case when a.kind in ('pos', 'card') then 0 else coalesce(b.counted, case when a.opened_on <= $2::date then a.opening else 0 end) end + coalesce(sum(m.toman) filter (where m.counts and m.day < $2::date), 0))::bigint as opening,
      coalesce(sum(m.toman) filter (where m.counts and m.day = $2::date and m.way = 'in'), 0)::bigint as taken, coalesce(-sum(m.toman) filter (where m.counts and m.day = $2::date and m.way = 'spent'), 0)::bigint as spent,
      coalesce(sum(m.toman) filter (where m.counts and m.day = $2::date and m.way = 'moved'), 0)::bigint as moved, 0::bigint as expected, (not a.active or a.kind = 'box') and count(m.*) filter (where m.counts) = 0 and b.id is null and a.opening = 0 as quiet
    from a left join base b on b.id = a.id left join mv m on m.account = a.id group by a.id, a.kind, a.name, a.opening, a.opened_on, a.active, a.created_at, b.id, b.counted ${order}`, [office, day]);
  return rows.filter((r) => !r.quiet).map(({ quiet: _, ...r }) => ({ ...r, expected: r.opening + r.taken - r.spent + r.moved }));
}
/** What should be in each drawer and box now. */
export async function inHand(q: Q, offices: readonly OfficeId[], day = today()) {
  const out: (Till & { office: OfficeId })[] = [];
  for (const o of offices) {
    const shut = await one<{ parts: Record<string, { counted: number }>; at: Date }>(q, "select parts, at from clinic.closes where office = $1 and day = $2", [o, day]);
    for (const t of await dayTills(q, o, day)) if (t.kind === "cash" || t.kind === "box") {
      // Counted today already: that is what is there, and only what moved afterwards is added.
      const counted = shut?.parts[t.id]?.counted, since = counted === undefined ? 0 : (await one<{ n: number }>(q, `select coalesce(sum(v.toman), 0)::bigint as n from ${MOVES} v where v.account = $1 and v.at > $2 and v.day <= $3`, [t.id, shut!.at, day]))!.n;
      out.push({ ...t, office: o, expected: counted === undefined ? t.expected : counted + since });
    }
  }
  return out;
}

/* moving it */
export type Transfer = { id: string; day: string; toman: number; ref: string | null; note: string | null; from: string | null; to: string | null; by: string | null; at: Date; void_at: Date | null };
export const transfers = (q: Q, offices: readonly OfficeId[], from: string, to: string) => many<Transfer>(q, `select t.id, t.day, t.toman, t.ref, t.note, a.name as from, b.name as to, s.name as by, t.at, t.void_at from clinic.transfers t left join clinic.accounts a on a.id = t.from_id left join clinic.accounts b on b.id = t.to_id left join clinic.staff s on s.id = t.staff_id
  where t.day between $2 and $3 and (a.office = any($1) or b.office = any($1) or (a.office is null and b.office is null and cardinality($1::text[]) > 1)) order by t.day desc, t.at desc`, [offices, from, to]);
/** Cash to the bank, a top-up for the small-cash box, or what the doctor took with her: then `to` is empty. */
export async function transfer(db: Db, s: Staff, x: { from: string | null; to: string | null; toman: number | null; day?: string; ref?: string; note?: string }) {
  const n = whole(x.toman), day = x.day ?? today();
  if (n <= 0) throw new Refused("مبلغ را وارد کنید.");
  if (!isDay(day) || day > today()) throw new Refused("روز درست نیست.");
  await transaction(db, async (c) => {
    const [from, to] = [x.from ? await accountOf(c, x.from) : null, x.to ? await accountOf(c, x.to) : null];
    if (from === undefined || to === undefined || (!from && !to) || from?.id === to?.id) throw new Refused("مبدأ و مقصد را انتخاب کنید.");
    for (const a of [from, to]) if (a?.office) mayWorkAt(s, a.office);
    if (s.role === "assistant" && from?.kind !== "cash" && from?.kind !== "box") throw new Refused("از حساب بانکی فقط پزشک پول جابه‌جا می‌کند.");
    for (const o of [...new Set([from?.office, to?.office])].filter(Boolean).sort()) await hold.day(c, o!, day);
    await mustBeOpen(c, day);
    if (from?.office && (from.kind === "cash" || from.kind === "box")) {
      const there = (await dayTills(c, from.office, day)).find((t) => t.id === from.id)?.expected ?? 0;
      if (n > there) throw new Refused(`در ${from.name} ${there.toLocaleString("fa-IR")} تومان هست.`);
    }
    await c.query("insert into clinic.transfers (from_id, to_id, day, toman, ref, note, staff_id) values ($1, $2, $3, $4, $5, $6, $7)", [from?.id ?? null, to?.id ?? null, day, n, x.ref?.trim().slice(0, 40) || null, x.note?.trim().slice(0, 200) || null, s.id]);
    await log(c, s.id, "money.move", { detail: { toman: n, from: from?.name ?? "", to: to?.name ?? "" } });
  });
}
export async function voidTransfer(db: Db, s: Staff, id: string, why: string) {
  if (s.role === "assistant") throw new Refused("این کار با پزشک است.");
  if (why.trim().length < 3) throw new Refused("دلیل را بنویسید.");
  await transaction(db, async (c) => {
    const t = isId(id) ? await one<{ day: string }>(c, "select day from clinic.transfers where id = $1 for update", [id]) : undefined;
    if (t) await mustBeOpen(c, t.day);
    await crossOut(c, "transfers", s, id, why);
  });
}

/* the end of the day */
export type Count = { account: string; counted: number; why?: string };
export type Parts = Record<string, { name: string; kind: AccountKind; expected: number; counted: number; why?: string }>;
const none = () => ({ pos: 0, card: 0, cash: 0 });
/** What was counted, in each account. Money that someone is entering at this moment is either in it or waits until it is done. */
export async function closeTills(db: Db, s: Staff, office: string, day: string, counts: (tills: Till[]) => Count[], note: string, strict = true) {
  mayWorkAt(s, office);
  if (!isDay(day) || day > today()) throw new Refused("روز درست نیست.");
  await transaction(db, async (c) => {
    await hold.day(c, office, day, true);
    if (s.role === "assistant" && (await one(c, "select 1 from clinic.closes where office = $1 and day = $2", [office, day]))) throw new Refused("حساب این روز قبلاً بسته شده است.");
    const tills = await dayTills(c, office as OfficeId, day), said = counts(tills), parts: Parts = {}, expected = none(), counted = none();
    for (const t of tills) {
      const x = said.find((y) => y.account === t.id);
      if (!x) { if (t.kind === "box") continue; throw new Refused(`${t.name} را وارد کنید. اگر چیزی نبوده، صفر بنویسید.`); }
      if (!Number.isSafeInteger(x.counted) || Math.abs(x.counted) > LIMIT) throw new Refused("مبلغ‌ها را وارد کنید. اگر چیزی نبوده، صفر بنویسید.");
      const why = x.why?.trim().slice(0, 200) || undefined, off = x.counted - t.expected;
      if (strict && off && !why && !note.trim()) throw new Refused(`${t.name} ${Math.abs(off).toLocaleString("fa-IR")} تومان ${off > 0 ? "بیشتر" : "کمتر"} است. دلیلش را بنویسید، یا بنویسید «نمی‌دانم».`);
      parts[t.id] = { name: t.name, kind: t.kind, expected: t.expected, counted: x.counted, ...(why && { why }) };
      if (t.kind !== "box") { expected[t.kind] += t.taken; counted[t.kind] += t.taken + off; }
    }
    const words = note.trim().slice(0, 300) || null, json = [JSON.stringify(expected), JSON.stringify(counted), JSON.stringify(parts)];
    await c.query("insert into clinic.closes (office, day, expected, counted, parts, note, staff_id) values ($1, $2, $3, $4, $5, $6, $7) on conflict (office, day) do update set expected = excluded.expected, counted = excluded.counted, parts = excluded.parts, note = excluded.note, staff_id = excluded.staff_id, at = now()", [office, day, ...json, words, s.id]);
    await c.query("insert into clinic.counts (office, day, parts, note, staff_id) values ($1, $2, $3, $4, $5)", [office, day, json[2], words, s.id]);
    const off = Object.values(parts).reduce((n, p) => n + p.counted - p.expected, 0), any = Object.values(parts).some((p) => p.counted !== p.expected);
    if (any && s.role !== "doctor") await tell(c, { kind: "difference", about: `${office} ${day}`, office: office as OfficeId, toman: off || null, day, link: `/clinic/money?view=day&office=${office}&day=${day}`, staff: s.id, detail: { why: words ?? Object.values(parts).find((p) => p.why)?.why ?? null, where: Object.values(parts).filter((p) => p.counted !== p.expected).map((p) => `${p.name} ${Math.abs(p.counted - p.expected).toLocaleString("fa-IR")} ${p.counted > p.expected ? "بیشتر" : "کمتر"}`).join("، ") } });
    await log(c, s.id, "day.close", { detail: { office, day } });
  });
}
export type Difference = { office: OfficeId; day: string; name: string; kind: AccountKind; expected: number; counted: number; why: string | null; by: string | null; /** Someone found the reason, and the books agree now. */ settled: boolean };
/** Every day on which what was counted was not what was written, newest first. */
export async function differences(q: Q, offices: readonly OfficeId[], from: string, to: string): Promise<Difference[]> {
  const rows = await many<Difference & { off: number; now: number }>(q, `select x.office, x.day, p.value ->> 'name' as name, p.value ->> 'kind' as kind, (p.value ->> 'expected')::bigint as expected, (p.value ->> 'counted')::bigint as counted, coalesce(p.value ->> 'why', x.note) as why, s.name as by,
      coalesce((x.counted ->> (p.value ->> 'kind'))::bigint - (select coalesce(sum(m.toman), 0) from clinic.payments m where m.office = x.office and m.day = x.day and m.void_at is null and m.method = p.value ->> 'kind'), 1)::bigint as now
    from clinic.closes x cross join lateral jsonb_each(x.parts) p left join clinic.staff s on s.id = x.staff_id where x.office = any($1) and x.day between $2 and $3 and p.value ->> 'counted' <> p.value ->> 'expected' order by x.day desc`, [offices, from, to]);
  return rows.map(({ now, off: _, ...r }) => ({ ...r, settled: now === 0 }));
}
export const yesterdayOf = (day: string) => addDays(day, -1);
