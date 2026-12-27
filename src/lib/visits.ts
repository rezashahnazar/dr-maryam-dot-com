import { randomInt } from "node:crypto";
import type pg from "pg";
import type { OfficeId } from "@/content/practice";
import { today } from "./days";
import { transaction } from "./db";
import type { NewRequest } from "./input";

export type Status = "new" | "confirmed" | "visited" | "missed" | "cancelled";
export type Visit = { id: string; code: string; office: OfficeId; day: string; name: string; mobile: string; status: Status; clock: string | null; source: "web" | "phone"; created_at: Date };

/** Which moves the desk can make from each status. */
export const moves: Record<Status, readonly Status[]> = {
  new: ["confirmed", "cancelled"],
  confirmed: ["confirmed", "visited", "missed", "cancelled"],
  visited: ["confirmed"],
  missed: ["confirmed"],
  cancelled: ["new"],
};

/** A person can have this many requests waiting at once. */
export const OPEN_LIMIT = 3;

const ALPHABET = "23456789ACDEFHJKMNPRTUVWXY";
const newCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
const columns = "id, code, office, day::text as day, name, mobile, status, clock, source, created_at";

export type Created = { ok: true; id: string; code: string; repeat: boolean } | { ok: false; why: "too_many" };

export async function createRequest(p: pg.Pool, r: NewRequest, source: "web" | "phone" = "web", now = new Date()): Promise<Created> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await transaction(p, async (c) => {
        // Two quick presses from the same number wait for each other.
        await c.query("select pg_advisory_xact_lock(hashtext($1))", [r.mobile]);
        const same = await c.query<{ id: string; code: string }>("select id, code from clinic.requests where mobile = $1 and office = $2 and day = $3 and status in ('new', 'confirmed')", [r.mobile, r.office, r.day]);
        if (same.rows[0]) return { ok: true, id: same.rows[0].id, code: same.rows[0].code, repeat: true };
        if (source === "web") {
          const open = await c.query<{ n: number }>("select count(*)::int as n from clinic.requests where mobile = $1 and status in ('new', 'confirmed') and day >= $2", [r.mobile, today(now)]);
          if (open.rows[0]!.n >= OPEN_LIMIT) return { ok: false, why: "too_many" };
        }
        const code = newCode();
        const made = await c.query<{ id: string }>("insert into clinic.requests (code, office, day, name, mobile, source) values ($1, $2, $3, $4, $5, $6) returning id", [code, r.office, r.day, r.name, r.mobile, source]);
        return { ok: true, id: made.rows[0]!.id, code, repeat: false };
      });
    } catch (e) {
      // A code already in use is the one collision worth another try.
      if ((e as { constraint?: string }).constraint !== "requests_code_key" || attempt > 3) throw e;
    }
  }
}

export type View = "waiting" | "coming" | "past";

export async function listRequests(p: pg.Pool, offices: readonly OfficeId[], view: View, now = new Date()): Promise<Visit[]> {
  const day = today(now);
  const where =
    view === "waiting" ? "status = 'new' and day >= $2::date - 7"
    : view === "coming" ? "status = 'confirmed' and day >= $2"
    : "(status in ('visited', 'missed', 'cancelled') or day < $2) and day >= $2::date - 60";
  const order = view === "past" ? "day desc, clock desc nulls last, created_at desc" : "day, clock nulls last, created_at";
  const { rows } = await p.query<Visit>(`select ${columns} from clinic.requests where office = any($1) and ${where} order by ${order} limit 300`, [offices, day]);
  return rows;
}

export async function counts(p: pg.Pool, offices: readonly OfficeId[], now = new Date()) {
  const { rows } = await p.query<{ waiting: number; coming: number }>(
    "select count(*) filter (where status = 'new' and day >= $2::date - 7)::int as waiting, count(*) filter (where status = 'confirmed' and day >= $2)::int as coming from clinic.requests where office = any($1)",
    [offices, today(now)],
  );
  return rows[0]!;
}

/** Moves a request one step, for an office this desk serves, and records it. A step that no longer applies changes nothing. */
export async function move(p: pg.Pool, offices: readonly OfficeId[], desk: string, id: string, to: Status, clock: string | null = null) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return false;
  if (to === "confirmed" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(clock ?? "")) return false;
  return transaction(p, async (c) => {
    const { rows } = await c.query<{ status: Status }>("select status from clinic.requests where id = $1 and office = any($2) for update", [id, offices]);
    const from = rows[0]?.status;
    if (!from || !moves[from].includes(to)) return false;
    try {
      await c.query("savepoint step");
      await c.query("update clinic.requests set status = $2, clock = coalesce($3, clock), updated_at = now() where id = $1", [id, to, to === "confirmed" ? clock : null]);
    } catch (e) {
      // Reopening would make a second open request for the same person, office and day.
      if ((e as { constraint?: string }).constraint !== "requests_one_open") throw e;
      await c.query("rollback to savepoint step");
      return false;
    }
    await c.query("insert into clinic.events (request_id, desk, status, clock) values ($1, $2, $3, $4)", [id, desk, to, to === "confirmed" ? clock : null]);
    return true;
  });
}

/** True while this key has been used no more than `max` times in the last `minutes`. */
export async function allow(p: pg.Pool, key: string, max: number, minutes: number) {
  await p.query("delete from clinic.attempts where at < now() - interval '1 day'");
  await p.query("insert into clinic.attempts (key) values ($1)", [key]);
  const { rows } = await p.query<{ n: number }>("select count(*)::int as n from clinic.attempts where key = $1 and at > now() - make_interval(mins => $2)", [key, minutes]);
  return rows[0]!.n <= max;
}
