/** What a device keeps for a day without internet, and how its entries come back. */
import { isOfficeId, type OfficeId } from "@/content/practice";
import { mayWorkAt, sees } from "./access";
import { addDays, today } from "./days";
import { isDown, isId, many, one, type Db, type Q } from "./db";
import { normalMobile, tidyName, validName } from "./input";
import { addPayment } from "./money";
import { note } from "./note";
import { addNote } from "./patients";
import { Refused } from "./refused";
import type { Staff } from "./staff";
import { saidOf } from "./trouble";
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
/** An entry as it is sent: with the moment its device thought it was. */
export type Sent = Op & { at?: number };
export type Result = { id: string; ok: boolean; why?: string };

const LATE_DAYS = 30;
/**
 * The day a payment was taken. A phone's clock can be wrong by hours or by years, so the moment it wrote down is moved by
 * as much as its clock is off now, and a day that cannot be true becomes today.
 */
export function dayOf(op: { day: string; at?: number }, skew: number, now = new Date()) {
  const t = today(now), said = typeof op.at === "number" && Number.isFinite(op.at) && Math.abs(op.at + skew) < 8e15 ? today(new Date(op.at + skew)) : op.day;
  return /^\d{4}-\d{2}-\d{2}$/.test(said) && said <= t && said >= addDays(t, -LATE_DAYS) ? said : t;
}
async function apply(db: Db, s: Staff, op: Sent, skew: number) {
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
  if (op.kind === "payment") return addPayment(db, s, { id: op.id, patient: v.patient_id, visit: op.visit, office: v.office }, op.method, op.toman, dayOf(op, skew));
  if (op.kind !== "note") throw new Refused("این مورد شناخته نشد.");
  return addNote(db, s, v.patient_id, "note", String(op.body), op.visit, op.id);
}
/** Takes a device's entries in the order they were made. One that cannot be done says why, and the rest go on. */
export async function sync(db: Db, s: Staff, ops: readonly Sent[], clock?: number): Promise<Result[]> {
  const skew = typeof clock === "number" && Number.isFinite(clock) ? Date.now() - clock : 0;
  const out: Result[] = [];
  for (const op of ops.slice(0, 200)) {
    if (!isId(op?.id)) continue;
    const before = await one<{ result: string }>(db, "select result from clinic.offline_ops where id = $1", [op.id]);
    if (before) { out.push({ id: op.id, ok: before.result === "ok", why: before.result === "ok" ? undefined : before.result }); continue; }
    let result = "ok";
    try { await apply(db, s, op, skew); } catch (e) {
      // When the database is away or busy, this one and the rest stay on the device and are tried again. What it has already
      // refused for good would hold up everything behind it, so that is an answer like any other.
      const code = (e as { code?: unknown }).code;
      if (!(e instanceof Refused) && (isDown(e) || typeof code !== "string" || !/^(?:22|23)/.test(code))) { note("An entry made without internet has to wait", e); break; }
      result = e instanceof Refused ? e.message : saidOf(e);
    }
    await db.query("insert into clinic.offline_ops (id, staff_id, kind, result) values ($1, $2, $3, $4) on conflict do nothing", [op.id, s.id, op.kind, result]);
    out.push({ id: op.id, ok: result === "ok", why: result === "ok" ? undefined : result });
  }
  return out;
}
