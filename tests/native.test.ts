/** What makes the app feel instant is safe too: a press sent twice is done once, and an open screen hears of every change. */
import { beforeAll, describe, expect, it } from "vitest";
import { board } from "@/lib/board";
import { addDays, nextOpen, today } from "@/lib/days";
import { one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { applyMigrations } from "@/lib/migrate";
import { addPayment } from "@/lib/money";
import { forgetOnce, once } from "@/lib/once";
import { addPatient } from "@/lib/patients";
import { Refused } from "@/lib/refused";
import { saveHours } from "@/lib/schedule";
import type { Staff } from "@/lib/staff";
import { createRequest, move } from "@/lib/visits";

const pulse = async (db: Db) => (await one<{ n: number }>(db, "select last_value::int as n from clinic.pulse"))!.n;
describe("instant and safe", () => {
  let db: Db, s: Staff;
  beforeAll(async () => {
    process.env.CLINICAL_RECORDS = "on";
    db = await embeddedDb(); await applyMigrations(db);
    s = { id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password) values ('دکتر آزمایشی', '09120000001', 'doctor', '{karaj,tehran}', 'x') returning id"))!.id, name: "دکتر آزمایشی", role: "doctor", offices: ["karaj", "tehran"] };
  }, 60_000);

  it("does one press once, however often it arrives", async () => {
    const p = await addPatient(db, s, "karaj", { name: "بیمار آزمایشی", mobile: "09121110001", birth_year: null, email: null }), key = crypto.randomUUID();
    const pay = () => once(db, s.id, key, async () => { await addPayment(db, s, { patient: p, visit: null, office: "karaj" }, "cash", 250_000); return { ok: "ثبت شد." }; });
    const all = await Promise.all([pay(), pay(), pay()]);
    expect(all).toEqual([{ ok: "ثبت شد." }, { ok: "ثبت شد." }, { ok: "ثبت شد." }]);
    expect((await one<{ n: number }>(db, "select count(*)::int as n from clinic.payments where patient_id = $1", [p]))!.n).toBe(1);
  });
  it("lets a refused press be tried again, and belongs to one person", async () => {
    const key = crypto.randomUUID(); let n = 0;
    await expect(once(db, s.id, key, async () => { n++; throw new Refused("نه"); })).rejects.toThrow("نه");
    expect(await once(db, s.id, key, async () => { n++; return { ok: "بله" }; })).toEqual({ ok: "بله" });
    expect(n).toBe(2);
    const other = (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password) values ('دیگری', '09120000009', 'assistant', '{karaj}', 'x') returning id"))!.id;
    await expect(once(db, other, key, async () => ({ ok: "x" }))).rejects.toThrow(Refused);
  });
  it("keeps no text of a record and no secret link in the answer", async () => {
    const key = crypto.randomUUID(), go = () => once(db, s.id, key, async () => ({ ok: "شد", text: "متن پرونده", link: "https://x/y", data: { a: 1 } }));
    expect(await go()).toHaveProperty("link");
    expect(await go()).toEqual({ ok: "شد" });
    await db.query("update clinic.once set at = now() - interval '3 days'"); await forgetOnce(db);
    expect((await one<{ n: number }>(db, "select count(*)::int as n from clinic.once"))!.n).toBe(0);
  });
  it("moves its number when something on a screen changes, and not when someone only looks", async () => {
    const before = await pulse(db);
    await db.query("select * from clinic.visits"); await db.query("insert into clinic.audit (staff_id, action) values ($1, 'signin')", [s.id]);
    expect(await pulse(db)).toBe(before);
    await addPatient(db, s, "karaj", { name: "بیمار دیگر", mobile: "09121110002", birth_year: null, email: null });
    expect(await pulse(db)).toBeGreaterThan(before);
  });
  it("adds up the first screen's numbers", async () => {
    await saveHours(db, s, (["karaj", "tehran"] as const).flatMap((office) => (office === "karaj" ? ["Sat", "Sun", "Tue"] : ["Mon", "Wed"]).map((weekday) => ({ office, weekday: weekday as "Sat", opens: "13:00", closes: "20:00" }))), { minutes: 20, hoursBefore: 3 });
    const day = nextOpen("karaj", addDays(today(), 1)), r = await createRequest(db, { office: "karaj", day, name: "نوبت دارد", mobile: "09121110003", email: null }, "phone", new Date(), { staff: s.id });
    if (!r.ok) throw new Error("no visit");
    const b0 = await board(db, s, []);
    expect(b0).toMatchObject({ taken: 250_000, asks: 1, msgs: 0 });
    await move(db, s, r.id, "confirmed", "15:00");
    const b = await board(db, s, []);
    expect(b.asks).toBe(0); expect(b.full).toBeGreaterThanOrEqual(0); expect(b.full).toBeLessThan(10); expect(b.free!.hours).toBeGreaterThan(5);
  });
});
