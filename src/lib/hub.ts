/**
 * Two copies of the clinic that stay the same: the one on the internet, and one on a computer in the office that
 * keeps every device working together when the line is down. The office always calls; nothing on the internet can
 * reach into it. Each side sends the rows that changed since the other last looked. When both changed the same row,
 * the later change stands and a person is shown both.
 */
import { randomBytes } from "node:crypto";
import { doctorOnly, mayWorkAt } from "./access";
import { isId, many, one, transaction, type Client, type Db, type Q } from "./db";
import { letters, tellArrived } from "./mail";
import { clinicalOn } from "./mode";
import { Refused } from "./refused";
import { log, sha, type Staff } from "./staff";

export const isHub = () => process.env.CLINIC_HUB === "1";

type Table = {
  name: string;
  key: readonly string[];
  /** Health records. They stay in the office until the host may hold them. */
  clinical?: true;
  /** What a row says about someone's health. Blanked before it goes to a copy that may not hold it. */
  veil?: Record<string, unknown>;
  /** Only these rows belong to both copies. */
  only?: readonly string[];
};
const id = ["id"] as const;
/** Parents before children, so a row never arrives before the one it points to. */
export const synced: readonly Table[] = [
  { name: "staff", key: id }, { name: "audit", key: id, veil: { patient_id: null, detail: {} } }, { name: "links", key: id }, { name: "link_days", key: ["link_id", "day"] },
  { name: "patients", key: id }, { name: "visits", key: id }, { name: "visit_events", key: id },
  { name: "accounts", key: id }, { name: "imports", key: id }, { name: "papers", key: id }, { name: "receipts", key: id }, { name: "agreements", key: id, veil: { note: null, void_why: null } },
  { name: "notes", key: id, clinical: true }, { name: "consents", key: id, clinical: true }, { name: "photo_keys", key: ["patient_id"], clinical: true }, { name: "photos", key: id, clinical: true },
  { name: "products", key: id }, { name: "batches", key: id }, { name: "treatments", key: id, clinical: true },
  { name: "stock_moves", key: id, veil: { treatment_id: null, note: null, void_why: null } }, { name: "rules", key: ["item"] },
  { name: "returns", key: id, veil: { treatment_id: null, note: null } }, { name: "prices", key: ["item", "office", "since"] },
  { name: "charges", key: id, veil: { treatment_id: null, label: "خدمت مطب", void_why: null, item: null, why: null } }, { name: "payments", key: id, veil: { note: null, void_why: null } },
  { name: "obligations", key: id }, { name: "expenses", key: id }, { name: "closes", key: ["office", "day"] },
  { name: "transfers", key: id }, { name: "counts", key: id }, { name: "month_closes", key: ["first"] }, { name: "bank_lines", key: id }, { name: "matches", key: id },
  { name: "money_asks", key: id, veil: { why: "دلیل در رایانه‌ی مطب است." } }, { name: "money_events", key: id, veil: { detail: {} } },
  { name: "messages", key: id, veil: { body: "متن در رایانه‌ی مطب است.", reply: null, hint: null } },
  { name: "passes", key: id, clinical: true }, { name: "checkins", key: id, clinical: true }, { name: "intakes", key: id, clinical: true },
  { name: "loose_ends", key: id, clinical: true }, { name: "plans", key: id, clinical: true }, { name: "followups", key: id, clinical: true }, { name: "pieces", key: id },
  { name: "hours", key: ["office", "weekday"] }, { name: "closures", key: id }, { name: "gallery", key: id, veil: { patient_id: null } }, { name: "members", key: ["patient_id"] }, { name: "credits", key: id }, { name: "credit_uses", key: id }, { name: "card_batches", key: id }, { name: "cards", key: id }, { name: "waitlist", key: id }, { name: "freed", key: id },
  { name: "questions", key: id }, { name: "pairs", key: id }, { name: "gifts", key: id }, { name: "families", key: id },
  // The same list is in migrations 0014, 0016, 0020, 0021 and 0023. A key or a cursor of one copy must never reach the other.
  { name: "settings", key: ["key"], only: ["club", "ai", "booking", "online", "reviews", "guide", "agents", "facts", "notices", "finance", "community"] },
  { name: "decisions", key: ["topic"] },
];
const tableOf = (name: string) => synced.find((t) => t.name === name);
/** Written once and only ever crossed out, so the crossed-out copy is always the newer one. */
const keptTables = new Set(["notes", "treatments", "stock_moves", "charges", "payments", "expenses", "credits", "credit_uses", "transfers", "agreements", "matches"]);
/** Where a photo's bytes are is each copy's own business. */
const LOCAL = new Set(["bytes", "path"]), pictures = new Set(["photos", "papers"]);

export type Row = { t: string; k: string; at: string; r: Record<string, unknown> };
export type Page = { rows: Row[]; next: { i: number; k: string } | null };
/** Vercel takes 4.5 MB in one call. One published pair of photos can be almost 3 MB by itself. */
const PAGE_BYTES = 3_000_000;
const text = (x: string, c: string) => `(to_jsonb(${x}) ->> '${c}')`;
const keyOf = (t: Table, x = "x") => (t.key.length === 1 && t.key[0] === "id" ? `${x}.id::text` : t.key.map((c) => text(x, c)).join(" || '|' || "));

/** The point up to which every change is already visible. Reading later from here misses nothing. */
export const cursor = async (q: Q) => (await one<{ c: string }>(q, "select pg_snapshot_xmin(pg_current_snapshot())::text as c"))!.c;

/** Rows changed since a point, except those that came from the side now asking. */
export async function changes(q: Q, after: string, notFrom: string, clinical: boolean, from: { i: number; k: string } = { i: 0, k: "" }): Promise<Page> {
  if (!/^\d{1,20}$/.test(after)) throw new Refused("bad cursor");
  const rows: Row[] = [];
  let size = 0;
  for (let i = from.i; i < synced.length; i++) {
    const t = synced[i]!;
    if (t.clinical && !clinical) continue;
    const step = t.name === "gallery" ? 2 : 250;
    for (let k = i === from.i ? from.k : ""; ; ) {
      const got = await many<{ k: string; at: Date; r: Record<string, unknown> }>(q, `select s.key as k, s.at, to_jsonb(x)${pictures.has(t.name) ? " - 'bytes' - 'path'" : ""} as r from clinic.stamps s join clinic.${t.name} x on ${t.key.length === 1 && t.key[0] === "id" ? "x.id = s.key::uuid" : `${keyOf(t)} = s.key`}
        where s.tbl = $1 and s.tx >= $2::xid8 and s.origin <> $3 and s.key > $4 order by s.key limit ${step}`, [t.name, after, notFrom, k]);
      for (const g of got) {
        const r = clinical || !t.veil ? g.r : { ...g.r, ...t.veil };
        const bytes = Buffer.byteLength(JSON.stringify(r)) + 160;
        if (rows.length && (size + bytes > PAGE_BYTES || rows.length >= 4000)) return { rows, next: { i, k } };
        rows.push({ t: t.name, k: g.k, at: g.at.toISOString(), r });
        size += bytes;
        k = g.k;
      }
      if (got.length < step) break;
    }
  }
  return { rows, next: null };
}

const columnsCache = new Map<string, Set<string>>();
async function columnsOf(q: Q, t: string) {
  let c = columnsCache.get(t);
  if (!c) columnsCache.set(t, (c = new Set((await many<{ c: string }>(q, "select column_name as c from information_schema.columns where table_schema = 'clinic' and table_name = $1", [t])).map((r) => r.c))));
  return c;
}
const stable = (v: unknown): string => (v && typeof v === "object" ? (Array.isArray(v) ? `[${v.map(stable).join()}]` : `{${Object.keys(v).sort().map((k) => `${k}:${stable((v as Record<string, unknown>)[k])}`).join()}}`) : JSON.stringify(v) ?? "null");
/** The two clocks and databases may print one moment differently. */
const plain = (v: unknown) => (typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v) ? new Date(v).getTime() : v);
const equal = (a: Record<string, unknown>, b: Record<string, unknown>, skip: ReadonlySet<string>) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => skip.has(k) || LOCAL.has(k) || stable(plain(a[k])) === stable(plain(b[k])));

export type Applied = { done: number; later: string[]; touched: string[]; conflicts: number; visits: string[] };
type Side = {
  /** Who sent these rows. */
  from: string;
  /** Changes made here at or after this point were not yet known to the sender. */
  unseen: string;
  /** The sender holds blanked copies, whose blanks must not replace what is written here. */
  veiled: boolean;
  /** Added to the sender's times, so both sides' clocks agree. */
  skew: number;
};
const rank: Record<string, number> = { done: 4, arrived: 3, confirmed: 2, new: 1 };

/** Puts another copy's rows in place. Rows that point to something not here yet are named, and come again next time. */
export async function apply(db: Db, rows: readonly Row[], side: Side): Promise<Applied> {
  const out: Applied = { done: 0, later: [], touched: [], conflicts: 0, visits: [] }, touched = new Set<string>(), came: { t: string; k: string }[] = [];
  await transaction(db, async (c) => {
    // From the beginning, if it has to run again.
    Object.assign(out, { done: 0, later: [], conflicts: 0, visits: [] }); touched.clear();
    await c.query("select set_config('clinic.sync', 'on', true), set_config('clinic.sync_from', $1, true)", [side.from]);
    const order = [...rows].sort((a, b) => synced.findIndex((t) => t.name === a.t) - synced.findIndex((t) => t.name === b.t));
    for (const row of order) {
      const t = tableOf(row.t);
      if (!t || (t.only && (!t.only.includes(row.k) || row.r?.key !== row.k)) || typeof row.k !== "string" || !row.r || typeof row.r !== "object" || (t.clinical && !clinicalOn()) || (t.key[0] === "id" && !isId(row.k))) continue;
      const at = new Date(new Date(row.at).getTime() + side.skew), veil = new Set(side.veiled && t.veil ? Object.keys(t.veil) : []);
      if (Number.isNaN(at.getTime())) continue;
      const here = await one<{ r: Record<string, unknown>; at: Date; origin: string; fresh: boolean }>(c, `select to_jsonb(x)${pictures.has(t.name) ? " - 'bytes' - 'path'" : ""} as r, s.at, s.origin, s.tx >= $3::xid8 as fresh from clinic.${t.name} x join clinic.stamps s on s.tbl = $1 and s.key = $2::text where ${t.key[0] === "id" ? "x.id = $2::text::uuid" : `${keyOf(t)} = $2::text`}`, [t.name, row.k, side.unseen]);
      // Who someone is here, and what lets them in, is decided on the internet copy and never by an office computer.
      if (t.name === "staff" && !isHub() && side.from !== "cloud") { if (!here) continue; for (const k of ["role", "password", "email", "email_ok", "invite_hash", "invite_until"]) veil.add(k); if (here.r.active === false) veil.add("active"); }
      if (here && equal(here.r, row.r, veil)) continue;
      if (here && keptTables.has(t.name) && here.r.void_at && !row.r.void_at) continue;
      const both = here && here.fresh && here.origin !== side.from && !keptTables.has(t.name) && t.name !== "link_days";
      if (both) {
        const mine = here.at.getTime() > at.getTime();
        out.conflicts++;
        await c.query("insert into clinic.conflicts (tbl, key, stood, gave_way, why) values ($1, $2, $3, $4, 'both')", [t.name, row.k, JSON.stringify(mine ? here.r : row.r), JSON.stringify(mine ? row.r : here.r)]);
        if (mine) continue;
      }
      await c.query("savepoint r");
      try {
        await write(c, t, row, at, veil);
        await c.query("release savepoint r");
      } catch (e) {
        await c.query("rollback to savepoint r");
        const code = (e as { code?: string }).code, constraint = (e as { constraint?: string }).constraint;
        if (code === "23503") { out.later.push(`${row.t} ${row.k}`); continue; }
        if (constraint === "visits_one_open" && (await twins(c, t, row, at, veil, side.from))) { out.done++; touched.add("visits"); out.visits.push(row.k); continue; }
        out.conflicts++;
        await c.query("insert into clinic.conflicts (tbl, key, gave_way, why) values ($1, $2, $3, $4)", [t.name, row.k, JSON.stringify(row.r), `refused ${constraint ?? code ?? ""}`.trim()]);
        continue;
      }
      out.done++;
      touched.add(t.name);
      if (!here || (t.name === "messages" && here.r.need !== row.r.need) || (t.name === "money_asks" && here.r.state !== row.r.state) || (t.name === "money_events" && !here.r.seen_at && row.r.seen_at)) came.push(row);
      if (t.name === "visits" && (!here || ["status", "day", "clock", "email"].some((k) => here.r[k] !== row.r[k]))) out.visits.push(row.k);
    }
    await c.query("select set_config('clinic.sync', '', true), set_config('clinic.sync_from', '', true), set_config('clinic.sync_at', '', true)");
    // A visit confirmed in the office reaches the patient's email from here.
    for (const v of out.visits) await letters(c, v);
    await tellArrived(c, came);
  });
  out.touched = [...touched];
  return out;
}
async function write(c: Client, t: Table, row: Row, at: Date, veil: ReadonlySet<string>) {
  await c.query("select set_config('clinic.sync_at', $1, true)", [at.toISOString()]);
  const have = await columnsOf(c, t.name), cols = Object.keys(row.r).filter((k) => have.has(k) && !LOCAL.has(k)), set = cols.filter((k) => !t.key.includes(k) && !veil.has(k));
  const q = (k: string) => `"${k}"`;
  await c.query(`insert into clinic.${t.name} (${cols.map(q).join(", ")}) select ${cols.map(q).join(", ")} from jsonb_populate_record(null::clinic.${t.name}, $1::jsonb) on conflict (${t.key.map(q).join(", ")}) do ${set.length ? `update set ${set.map((k) => `${q(k)} = excluded.${q(k)}`).join(", ")}` : "nothing"}`, [JSON.stringify(row.r)]);
}
/**
 * One person, one office, one day, written down on both sides while they were apart. The visit that is further along
 * stays, then the one with the smaller id, so both sides reach the same answer without asking each other.
 */
async function twins(c: Client, t: Table, row: Row, at: Date, veil: ReadonlySet<string>, from: string) {
  const mine = await one<{ id: string; status: string }>(c, "select id, status from clinic.visits where mobile = $1 and name = $2 and office = $3 and day = $4::date and status in ('new', 'confirmed', 'arrived') and id <> $5::uuid", [row.r.mobile, row.r.name, row.r.office, row.r.day, row.k]);
  if (!mine) return false;
  const a = rank[mine.status] ?? 0, b = rank[String(row.r.status)] ?? 0, theirs = b > a || (b === a && row.k < mine.id);
  // Closing the other one is this side's own change, so it is sent back.
  await c.query("select set_config('clinic.sync_from', '', true), set_config('clinic.sync_at', '', true)");
  if (theirs) await c.query("update clinic.visits set status = 'cancelled', updated_at = now() where id = $1", [mine.id]);
  else {
    await write(c, t, { ...row, r: { ...row.r, status: "cancelled" } }, new Date(), veil);
    await c.query("select set_config('clinic.sync_from', $1, true)", [from]);
    return true;
  }
  await c.query("select set_config('clinic.sync_from', $1, true)", [from]);
  await write(c, t, row, at, veil);
  return true;
}

/* the office computers that may call */
export type HubRow = { id: string; office: "karaj" | "tehran"; created_at: Date; seen_at: Date | null; ended_at: Date | null };
export const hubs = (q: Q) => many<HubRow>(q, "select id, office, created_at, seen_at, ended_at from clinic.hubs where ended_at is null order by created_at");
/** Makes the key an office computer calls with. It is shown once, and opens the whole record, so it is the doctor's to give. */
export async function makeHub(db: Db, s: Staff, office: string) {
  doctorOnly(s);
  mayWorkAt(s, office);
  const key = randomBytes(32).toString("base64url");
  await db.query("insert into clinic.hubs (office, key_hash, created_by) values ($1, $2, $3)", [office, sha(key), s.id]);
  await log(db, s.id, "hub.add", { detail: { office } });
  return key;
}
export async function endHub(db: Db, s: Staff, hub: string) {
  if (s.role !== "doctor" && s.role !== "admin") throw new Refused("این کار با پزشک است.");
  if (isId(hub)) await db.query("update clinic.hubs set ended_at = now() where id = $1 and ended_at is null", [hub]);
  await log(db, s.id, "hub.end");
}
export async function hubBy(q: Q, header: string | null) {
  const key = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(header ?? "")?.[1];
  return key ? one<{ id: string; office: string }>(q, "update clinic.hubs set seen_at = now() where key_hash = $1 and ended_at is null returning id, office", [sha(key)]) : undefined;
}
/** Names this database, so a copy restored from a backup is not mistaken for the one that was there before. */
export async function epoch(q: Q) {
  await q.query("insert into clinic.settings (key, value) values ('epoch', to_jsonb(gen_random_uuid()::text)) on conflict (key) do nothing");
  return (await one<{ value: string }>(q, "select value from clinic.settings where key = 'epoch'"))!.value;
}
export const version = async (q: Q) => (await one<{ name: string }>(q, "select max(name) as name from clinic.migrations"))!.name;

export type Conflict = { id: string; tbl: string; key: string; stood: Record<string, unknown> | null; gave_way: Record<string, unknown> | null; why: string; at: Date };
export const conflicts = (q: Q) => many<Conflict>(q, "select id, tbl, key, stood, gave_way, why, at from clinic.conflicts where seen_at is null order by at desc limit 60");
export async function conflictSeen(db: Db, s: Staff, conflict: string) {
  if (s.role === "assistant") throw new Refused("این کار با پزشک یا مدیر است.");
  if (isId(conflict)) await db.query("update clinic.conflicts set seen_at = now() where id = $1", [conflict]);
}
