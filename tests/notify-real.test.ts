/** What only several real connections can show: two at once, on a real Postgres. Runs when TEST_DATABASE_URL names one, and drops its `clinic` schema first. */
import { createECDH, randomBytes } from "node:crypto";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { nextOpen, addDays, today } from "@/lib/days";
import { many, one, transaction, type Db } from "@/lib/db";
import { forgetLines } from "@/lib/line";
import { digest, letters, moment, tellOffice } from "@/lib/mail";
import { applyMigrations } from "@/lib/migrate";
import { deliver, notify } from "@/lib/notify";
import { keepPush, keysOf } from "@/lib/push";
import type { Staff } from "@/lib/staff";
import { createRequest, move } from "@/lib/visits";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("several at once, on a real database", () => {
  let db: Db & { end(): Promise<void> }, desk: Staff, mails: string[] = [], rings = 0, slow = 0;
  /** While the practice is open, because what is only good to know waits for that. Whatever hour the test runs at. */
  const open = moment(nextOpen("karaj", addDays(today(), 1)), "15:00");
  const same = <T,>(n: number, work: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => work(i)));
  beforeAll(async () => {
    process.env.CLINICAL_RECORDS = "on";
    db = new pg.Pool({ connectionString: url, max: 12 }) as unknown as typeof db;
    await db.query("drop schema if exists clinic cascade");
    const c = await db.connect(); await applyMigrations(c); c.release();
    desk = { id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password, email, email_ok, alerts) values ('دستیار', '09120000002', 'assistant', '{karaj}', 'x', 'desk@example.com', now(), '{karaj}') returning id"))!.id, name: "دستیار", role: "assistant", offices: ["karaj"] };
    await db.query("insert into clinic.notice_prefs (person, value) values ($1, '{\"quiet\":null}')", [`staff:${desk.id}`]);
  }, 60_000);
  afterAll(async () => { await db?.end(); });
  beforeEach(() => {
    mails = []; rings = 0; slow = 0; forgetLines(); Object.assign(process.env, { RESEND_API_KEY: "k", MAIL_FROM: "clinic@example.com" });
    vi.stubGlobal("fetch", async (u: string, init: RequestInit) => { await new Promise((r) => setTimeout(r, slow)); if (String(u).includes("resend")) { mails.push(JSON.parse(String(init.body)).to[0]); return Response.json({ id: `e${Math.random()}` }); } rings++; return new Response(null, { status: 201 }); });
  });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.RESEND_API_KEY; delete process.env.MAIL_FROM; });
  const browser = () => { const e = createECDH("prime256v1"); e.generateKeys(); return { endpoint: `https://fcm.googleapis.com/fcm/send/${randomBytes(12).toString("hex")}`, keys: { p256dh: e.getPublicKey("base64url"), auth: randomBytes(16).toString("base64url") } }; };

  it("makes one pair of keys for many first visitors", async () => {
    const all = await same(8, () => keysOf(db));
    expect(new Set(all.map((k) => k.publicKey)).size).toBe(1);
  });
  it("hands each thing over once while several hand over at the same time", async () => {
    await keepPush(db, { staff: desk.id }, browser());
    for (let i = 0; i < 25; i++) await notify(db, "work.ready", { staff: desk.id, key: `job ${i}`, facts: { what: "گزارش" } }, open);
    for (let i = 0; i < 10; i++) await tellOffice(db, "karaj", nextOpen("karaj", addDays(today(), 1)), "fa", crypto.randomUUID());
    slow = 15;
    await same(6, () => deliver(db, open));
    expect([rings - 25 >= 1 && rings - 25 <= 6, mails.length]).toEqual([true, 10]);
    expect(await many(db, "select 1 from clinic.notice_sends where medium = 'push' and state in ('waiting', 'sending')")).toEqual([]);
    await same(3, () => deliver(db, open)); expect(mails).toHaveLength(10);
  }, 30_000);
  it("tells one thing once when it is told ten times at once", async () => {
    await same(10, () => notify(db, "agent.ask", { staff: desk.id, about: "ask:one", facts: { what: "کار" } }));
    expect(await one(db, "select count(*)::int as n, sum(again)::int as again from clinic.notices where about = 'ask:one'")).toEqual({ n: 1, again: expect.any(Number) });
    const made = await createRequest(db, { office: "karaj", day: nextOpen("karaj", addDays(today(), 2)), name: "سارا رستگار", mobile: "09121110001", email: "sara@example.com" }), id = made.ok ? made.id : "";
    await move(db, desk, id, "confirmed", "16:00");
    await same(6, () => transaction(db, (c) => letters(c, id)));
    await deliver(db);
    expect(mails.filter((m) => m === "sara@example.com")).toHaveLength(2);
  });
  it("writes the summary once when the morning's work runs twice at the same moment", async () => {
    await createRequest(db, { office: "karaj", day: nextOpen("karaj", addDays(today(), 2)), name: "نفر دوم", mobile: "09121110002" });
    await same(4, () => digest(db)); await same(2, () => deliver(db));
    expect(await many(db, "select 1 from clinic.outbox where kind = 'digest'")).toHaveLength(1);
    expect(mails.filter((m) => m === "desk@example.com")).toHaveLength(1);
  });
  it("frees what a process that died was holding", async () => {
    await notify(db, "work.ready", { staff: desk.id, key: "lost", facts: { what: "گزارش" } }, open);
    await db.query("update clinic.notice_sends set state = 'sending', claimed_at = now() where medium = 'push' and state = 'waiting'");
    await deliver(db, open); expect(rings).toBe(0);
    await db.query("update clinic.notice_sends set claimed_at = now() - interval '3 minutes' where state = 'sending'");
    await deliver(db, open); expect(rings).toBe(1);
  });
  it("asks whether something is due without reading a table through", async () => {
    await db.query("analyze clinic.notice_sends"); await db.query("set enable_seqscan = off").catch(() => {});
    const plan = JSON.stringify(await many(db, "explain select exists (select 1 from clinic.notice_sends s where s.state in ('waiting', 'sending') and s.send_at <= now() and (s.medium <> 'email' or s.why = 'handed'))"));
    expect(plan).toContain("sends_due");
  });
});
