/** Two hands at the same second, on a real Postgres with several lines open. Without one here, these are left out. */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { START } from "@/content/club";
import { offices } from "@/content/practice";
import { cardsIn, join, makeCards, memberOf, sellGift, useGift } from "@/lib/club";
import { addDays, today, weekdayOf } from "@/lib/days";
import { many, one, steady, type Db } from "@/lib/db";
import { forgetLines } from "@/lib/line";
import { flush } from "@/lib/mail";
import { applyMigrations } from "@/lib/migrate";
import { addCharge, addPayment, owedBy } from "@/lib/money";
import { mornings } from "@/lib/morning";
import { once } from "@/lib/once";
import { addPatient } from "@/lib/patients";
import { saveHours } from "@/lib/schedule";
import { take, wait } from "@/lib/sooner";
import type { Staff } from "@/lib/staff";
import { ask as question } from "@/lib/turns";
import { createRequest, giveUp, move, reschedule } from "@/lib/visits";

const URL_ = process.env.FAULTS_DATABASE_URL ?? "postgres://postgres@127.0.0.1:55432/dm_faults";
const there = await new Promise<boolean>((ok) => { const c = new pg.Client({ connectionString: URL_, connectionTimeoutMillis: 1500 }); c.connect().then(() => c.end()).then(() => ok(true), () => ok(false)); });
const settled = async <T>(all: Promise<T>[]) => { const r = await Promise.allSettled(all); return { ok: r.flatMap((x) => (x.status === "fulfilled" ? [x.value] : [])), no: r.flatMap((x) => (x.status === "rejected" ? [x.reason as Error] : [])) }; };

describe.skipIf(!there)("at the same second", () => {
  let raw: pg.Pool, db: Db, doctor: Staff, desk: Staff, day: string, n = 0;
  const mobile = () => `0913${String(1000000 + ++n)}`, person = (name = "نمونه‌ی هم‌زمان") => addPatient(db, doctor, "karaj", { name, mobile: mobile(), birth_year: null });
  const ask = (clock: string, name = "نمونه‌ی وقت", m = mobile()) => createRequest(db, { office: "karaj", day, clock, name, mobile: m });
  beforeAll(async () => {
    process.env.CLINICAL_RECORDS = "on"; for (const k of ["RESEND_API_KEY", "MAIL_FROM"]) delete process.env[k];
    raw = new pg.Pool({ connectionString: URL_, max: 6, connectionTimeoutMillis: 5000 }); db = steady(raw); await db.query("drop schema if exists clinic cascade"); const c = await db.connect(); await applyMigrations(c); c.release();
    const add = async (name: string, m: string, role: Staff["role"]): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password, alerts) values ($1, $2, $3, '{karaj,tehran}', 'x', '{}') returning id", [name, m, role]))!.id, name, role, offices: ["karaj", "tehran"] });
    doctor = await add("دکتر آزمایشی", "09120000001", "doctor"); desk = await add("دستیار آزمایشی", "09120000002", "assistant");
    day = addDays(today(), 1); while (!offices.karaj.days.includes(weekdayOf(day))) day = addDays(day, 1);
    await saveHours(db, doctor, offices.karaj.days.map((weekday) => ({ office: "karaj" as const, weekday, opens: "13:00", closes: "20:00" })), { minutes: 20, hoursBefore: 0 });
    await db.query("insert into clinic.settings (key, value) values ('club', $1)", [JSON.stringify({ ...START, on: true, opens: 0, share: 100, welcome: 100_000 })]);
  }, 60_000);
  afterAll(async () => { vi.unstubAllGlobals(); await raw.end(); });

  it("one time goes to one of ten people", async () => {
    const r = await Promise.all(Array.from({ length: 10 }, () => ask("15:00"))); expect(r.filter((x) => x.ok)).toHaveLength(1); expect(r.filter((x) => !x.ok && x.why === "taken")).toHaveLength(9);
  });
  it("one conversation asked on four devices gives one answer, and the others are shown it", async () => {
    process.env.OPENROUTER_API_KEY = "stand-in";
    try {
      const say = (id: string, thread: string | null) => question(db, doctor, { id, thread, text: "امروز چند نفر نوبت دارند؟", place: "/clinic" });
      const one_ = await say(randomUUID(), null) as { thread: string }; await db.query("update clinic.turns set state = 'done'");
      // Looking is allowed and writing is held, so all four have seen an empty floor before the first may speak.
      const gate = await raw.connect(); await gate.query("begin"); await gate.query("lock table clinic.turns in share row exclusive mode");
      const all = settled(Array.from({ length: 4 }, () => say(randomUUID(), one_.thread)));
      while (Number((await gate.query("select count(*) as n from pg_locks where relation = 'clinic.turns'::regclass and not granted")).rows[0].n) < 4) await new Promise((ok) => setTimeout(ok, 20));
      await gate.query("commit"); gate.release();
      const r = await all; expect(r.no).toEqual([]);
      expect(r.ok.filter((x) => "work" in x)).toHaveLength(1); expect(r.ok.filter((x) => "why" in x && x.why === "other")).toHaveLength(3);
    } finally { delete process.env.OPENROUTER_API_KEY; }
  });
  it("the same first question arriving three times at once is one question in one conversation", async () => {
    process.env.OPENROUTER_API_KEY = "stand-in";
    try {
      const id = randomUUID(), r = await settled(Array.from({ length: 3 }, () => question(db, doctor, { id, thread: null, text: "فردا کدام مطب است؟", place: "/clinic" })));
      expect(r.no).toEqual([]); expect(r.ok.filter((x) => "work" in x)).toHaveLength(1); expect(new Set(r.ok.map((x) => x.thread)).size).toBe(1);
      expect(await many(db, "select 1 from clinic.turns where id = $1", [id])).toHaveLength(1);
      await db.query("update clinic.turns set state = 'done'");
    } finally { delete process.env.OPENROUTER_API_KEY; }
  });
  it("one person pressing five times has one visit", async () => {
    const m = mobile(), r = await Promise.all(Array.from({ length: 5 }, () => ask("15:20", "یک نفر", m))); expect(new Set(r.map((x) => x.ok && x.code)).size).toBe(1); expect(r.filter((x) => x.ok && !x.repeat)).toHaveLength(1);
  });
  it("a time that opened goes to one of those who press the link, and their old times are free for others", async () => {
    const mine = await Promise.all(["17:00", "17:20", "17:40"].map(async (clock, i) => { const name = `زودتر ${"ابپ"[i]}ی`, m = mobile(), v = await ask(clock, name, m); if (!v.ok) throw new Error(); await wait(db, { office: "karaj", name, mobile: m, email: `w${i}@example.com`, visit: v.id }); return { v: v.id, w: (await one<{ id: string }>(db, "select id from clinic.waitlist where mobile = $1", [m]))!.id }; }));
    const f = await ask("16:00", "کسی که نمی‌آید"); if (!f.ok) throw new Error(); await Promise.all([giveUp(db, f.id), giveUp(db, f.id), giveUp(db, f.id)]);
    const open = await many<{ id: string }>(db, "select id from clinic.freed where clock = '16:00'"); expect(open).toHaveLength(1);
    const got = await Promise.all(mine.map((x) => take(db, x.w, open[0]!.id))); expect(got.filter(Boolean)).toHaveLength(1);
    expect(await many(db, "select 1 from clinic.visits where day = $1 and clock = '16:00' and status in ('new', 'confirmed')", [day])).toHaveLength(1);
  });
  it("the desk, the patient and the calendar pulling at one visit all end, and it stands in one place", async () => {
    const v = await ask("18:00", "کشمکش نمونه"); if (!v.ok) throw new Error(); await move(db, desk, v.id, "confirmed", "18:00");
    const r = await settled<unknown>([reschedule(db, desk, v.id, day, "18:20"), giveUp(db, v.id), move(db, doctor, v.id, "arrived"), move(db, desk, v.id, "cancelled"), reschedule(db, doctor, v.id, addDays(day, 7), "18:40"), ask("18:20", "کس دیگر")]);
    for (const e of r.no) expect(e.message).toMatch(/[\u0600-\u06ff]/);
    const last = (await one<{ status: string }>(db, "select status from clinic.visits where id = $1", [v.id]))!.status, told = (await one<{ status: string }>(db, "select status from clinic.visit_events where visit_id = $1 order by at desc limit 1", [v.id]))!.status; expect(told).toBe(last);
  });
  it("a gift card is sold once and used once, however many hands are on it", async () => {
    const [buyer, a, b] = await Promise.all([person(), person(), person()]); for (const p of [a, b]) await join(db, doctor, p, { news: false });
    const [card] = await cardsIn(db, await makeCards(db, doctor, { kind: "gift", design: "wine", n: 1, note: "" }));
    const sold = await settled(Array.from({ length: 4 }, () => sellGift(db, doctor, { raw: card!.code, buyer, toman: 1_000_000, method: "cash", office: "karaj" }))); expect(sold.ok).toHaveLength(1); expect(await many(db, "select 1 from clinic.payments where patient_id = $1", [buyer])).toHaveLength(1); expect(await owedBy(db, buyer)).toBe(0);
    const used = await settled([a, b, a, b].map((p) => useGift(db, doctor, card!.code, p))); expect(used.ok).toEqual([1_000_000]); expect((await many<{ t: number }>(db, "select toman as t from clinic.credits where kind = 'card'")).map((x) => x.t)).toEqual([1_000_000]);
  });
  it("credit pays once, from two desks at the same second", async () => {
    const p = await person(); await join(db, doctor, p, { news: false }); await addCharge(db, doctor, { patient: p, visit: null, office: "karaj" }, "کار", 100_000); expect((await memberOf(db, p))!.ready).toBe(100_000);
    const r = await settled(Array.from({ length: 5 }, () => addPayment(db, doctor, { patient: p, visit: null, office: "karaj" }, "credit", 100_000))); expect(r.ok).toHaveLength(1);
    expect((await memberOf(db, p))!.ready).toBe(0); expect(await owedBy(db, p)).toBe(0);
  });
  it("one press sent six times at once is one payment", async () => {
    const p = await person(), key = crypto.randomUUID(), pay = () => once(db, doctor.id, key, async () => { await addPayment(db, doctor, { patient: p, visit: null, office: "karaj" }, "cash", 250_000); return { ok: "شد" }; });
    expect((await settled(Array.from({ length: 6 }, pay))).ok).toHaveLength(6); expect(await many(db, "select 1 from clinic.payments where patient_id = $1", [p])).toHaveLength(1);
  });
  it("two machines hand each letter over once, and do each piece of the morning once", async () => {
    Object.assign(process.env, { RESEND_API_KEY: "k", MAIL_FROM: "c@example.com" }); forgetLines(); const sent: string[] = [], second = new pg.Pool({ connectionString: URL_, max: 3 }), other = steady(second);
    vi.stubGlobal("fetch", async (_: string, i: RequestInit) => { sent.push(JSON.parse(String(i.body)).text); await new Promise((r) => setTimeout(r, 5)); return Response.json({ id: `x${sent.length}` }); });
    await db.query("delete from clinic.outbox"); await db.query("insert into clinic.outbox (kind, email, subject, body) select 'office', 'a@example.com', 's', 'n' || g from generate_series(1, 30) g");
    await Promise.all([flush(db), flush(other), flush(db), flush(other)]); expect(sent).toHaveLength(30); expect(new Set(sent).size).toBe(30); expect(await many(db, "select 1 from clinic.outbox where status <> 'handed'")).toHaveLength(0);
    const did: string[] = [], steps = ["aa", "bb", "cc"].map((name) => ({ name, work: async () => { did.push(name); await new Promise((r) => setTimeout(r, 20)); } })); await Promise.all([mornings(db, steps, { pause: 0 }), mornings(other, steps, { pause: 0 }), mornings(db, steps, { pause: 0 })]); expect(did.sort()).toEqual(["aa", "bb", "cc"]);
    for (const k of ["RESEND_API_KEY", "MAIL_FROM"]) delete process.env[k]; await second.end();
  });
});
