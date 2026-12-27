/** What a device keeps for a day without internet, and how its entries come back. */
import { isOfficeId, type OfficeId } from "@/content/practice";
import { mayWorkAt, sees } from "./access";
import { addDays, today } from "./days";
import { isId, many, one, type Db, type Q } from "./db";
import { normalMobile, tidyName, validName } from "./input";
import { addPayment } from "./money";
import { addNote } from "./patients";
import { Refused } from "./refused";
import type { Staff } from "./staff";
import { createRequest, isClock, move, type Status } from "./visits";

export type SavedVisit = { id: string; office: OfficeId; day: string; clock: string | null; name: string; mobile: string; status: Status; patient_id: string | null };
export type Snapshot = { at: string; staff: { id: string; name: string; role: string; offices: OfficeId[]; notes: boolean }; visits: SavedVisit[] };
/** A week of visits with names and numbers. No notes, treatments or photos leave the server this way. */
export async function snapshot(q: Q, s: Staff): Promise<Snapshot> {
  const visits = await many<SavedVisit>(q, "select id, office, day, clock, name, mobile, status, patient_id from clinic.visits where office = any($1) and day between $2 and $3 and status <> 'cancelled' order by day, clock nulls last", [s.offices, today(), addDays(today(), 7)]);
  return { at: new Date().toISOString(), staff: { id: s.id, name: s.name, role: s.role, offices: s.offices, notes: sees.record(s) }, visits };
}

export type Op =
  | { id: string; kind: "move"; visit: string; to: Status; clock?: string }
  | { id: string; kind: "visit"; office: string; day: string; clock: string; name: string; mobile: string }
  | { id: string; kind: "payment"; visit: string; method: string; toman: number; day: string }
  | { id: string; kind: "note"; visit: string; body: string };
export type Result = { id: string; ok: boolean; why?: string };

async function apply(db: Db, s: Staff, op: Op) {
  if (op.kind === "move") return void (await move(db, s, op.visit, op.to, op.clock ?? null));
  if (op.kind === "visit") {
    const name = tidyName(String(op.name)), mobile = normalMobile(String(op.mobile));
    if (!isOfficeId(op.office) || !validName(name) || !mobile || !isClock(op.clock) || !/^\d{4}-\d{2}-\d{2}$/.test(op.day)) throw new Refused("نوبت کامل نیست.");
    mayWorkAt(s, op.office);
    const made = await createRequest(db, { office: op.office, day: op.day, name, mobile }, "phone", new Date(), { id: op.id, staff: s.id });
    if (made.ok) await move(db, s, made.id, "confirmed", op.clock);
    return;
  }
  // The visit may itself have been made offline, and has its patient only now.
  const v = isId(op.visit) ? await one<{ patient_id: string | null; office: OfficeId }>(db, "select patient_id, office from clinic.visits where id = $1 and office = any($2)", [op.visit, s.offices]) : undefined;
  if (!v?.patient_id) throw new Refused("پرونده‌ی این نوبت هنوز باز نشده است. اول «آمد» را بزنید.");
  if (op.kind === "payment") return addPayment(db, s, { id: op.id, patient: v.patient_id, visit: op.visit, office: v.office }, op.method, op.toman, /^\d{4}-\d{2}-\d{2}$/.test(op.day) && op.day <= today() ? op.day : today());
  return addNote(db, s, v.patient_id, "note", String(op.body), op.visit, op.id);
}
/** Takes a device's entries in the order they were made. One that cannot be done says why, and the rest go on. */
export async function sync(db: Db, s: Staff, ops: readonly Op[]): Promise<Result[]> {
  const out: Result[] = [];
  for (const op of ops.slice(0, 200)) {
    if (!isId(op?.id)) continue;
    const before = await one<{ result: string }>(db, "select result from clinic.offline_ops where id = $1", [op.id]);
    if (before) { out.push({ id: op.id, ok: before.result === "ok", why: before.result === "ok" ? undefined : before.result }); continue; }
    let result = "ok";
    try { await apply(db, s, op); } catch (e) {
      // Only a refusal is an answer. Anything else stays on the device and is tried again.
      if (!(e instanceof Refused)) throw e;
      result = e.message;
    }
    await db.query("insert into clinic.offline_ops (id, staff_id, kind, result) values ($1, $2, $3, $4) on conflict do nothing", [op.id, s.id, op.kind, result]);
    out.push({ id: op.id, ok: result === "ok", why: result === "ok" ? undefined : result });
  }
  return out;
}
