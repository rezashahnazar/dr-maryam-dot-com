/** Breaking the database on purpose: asleep, gone, gone in the middle, slow, and two people at the same moment. */
import { createServer, connect as dial, type Socket } from "node:net";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clean, DbError, isUnsure, many, one, steady, transaction, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { kindOf } from "@/lib/note";

/** A real Postgres when there is one here; without it these parts are left out. */
const URL_ = process.env.FAULTS_DATABASE_URL ?? "postgres://postgres@127.0.0.1:55432/dm_faults";
const there = await new Promise<boolean>((ok) => { const c = new pg.Client({ connectionString: URL_, connectionTimeoutMillis: 1500 }); c.connect().then(() => c.end()).then(() => ok(true), () => ok(false)); });

/** A door in front of the database that can be shut, opened, or slammed while someone is speaking. */
async function door() {
  const u = new URL(URL_), to = { port: Number(u.port), host: u.hostname }, lines = new Set<Socket>();
  let open = true, onData: ((d: Buffer, a: Socket, b: Socket) => boolean) | null = null, asked = 0;
  const s = createServer((a) => {
    asked++;
    if (!open) return void a.destroy();
    const b = dial(to);
    lines.add(a); lines.add(b);
    a.on("data", (d) => { if (onData?.(d, a, b)) return; b.write(d); }); b.on("data", (d) => a.write(d));
    for (const x of [a, b]) x.on("error", () => {}).on("close", () => { a.destroy(); b.destroy(); });
  });
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  const port = (s.address() as { port: number }).port;
  u.port = String(port);
  return {
    url: u.href, shut: () => { open = false; for (const x of lines) x.destroy(); lines.clear(); }, open: () => { open = true; }, slam: () => { for (const x of lines) x.destroy(); lines.clear(); },
    hear: (f: typeof onData) => { onData = f; }, asked: () => asked, end: () => { for (const x of lines) x.destroy(); s.close(); },
  };
}
const poolTo = (url: string, o: pg.PoolConfig = {}) => new pg.Pool({ connectionString: url, max: 3, idleTimeoutMillis: 5000, connectionTimeoutMillis: 1000, query_timeout: 5000, ...o });

describe("the log", () => {
  it("names the kind and the place of a trouble, and never its words", () => {
    const e = Object.assign(new Error("duplicate key (mobile)=(09121234567) سارا رستگار https://api.telegram.org/bot123:SECRET/x"), { code: "23505" });
    const line = kindOf(e);
    expect(line).toContain("23505"); expect(line).toMatch(/#[0-9a-f]{8}$/);
    expect(line).not.toMatch(/0912|سارا|SECRET|telegram|duplicate/);
    expect(kindOf(new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } }))).toMatch(/^TypeError ECONNREFUSED/);
    expect(kindOf(Object.assign(new Error("x"), { code: "کد ۱۲۳۴۵۶" }))).not.toContain("کد"); expect(kindOf("0912")).toBe(""); expect(kindOf(null)).toBe("");
  });
  it("takes the character out that Postgres cannot hold", () => {
    expect(clean(["a\u0000b", 3, null, JSON.stringify({ t: "x\u0000y" }), JSON.stringify("a\\u0000")])).toEqual(["ab", 3, null, '{"t":"xy"}', JSON.stringify("a\\u0000")]);
  });
});

describe("a transaction", () => {
  let db: Db & { close(): Promise<void> };
  beforeAll(async () => { db = await embeddedDb(); await db.query("create table t (id int primary key, n int not null default 0)"); });
  afterAll(() => db.close());
  /** Fails on the nth thing asked inside it. */
  const failing = (at: number, e: unknown, times = 1): Db => {
    let left = times;
    return { query: db.query, connect: async () => { const c = await db.connect(); let n = 0; return { release: c.release, query: async (t, v) => { if (++n === at && left > 0) { left--; await c.query("rollback"); throw e; } return c.query(t, v); } }; } };
  };
  const rows = async () => (await one<{ n: number }>(db, "select count(*)::int as n from t"))!.n;
  afterEach(() => db.query("delete from t"));

  it("leaves nothing behind, whichever question fails", async () => {
    for (const at of [2, 3, 4]) {
      await expect(transaction(failing(at, new Error("no")), async (c) => { await c.query("insert into t values (1)"); await c.query("insert into t values (2)"); })).rejects.toThrow("no");
      expect(await rows(), `question ${at}`).toBe(0);
    }
  });
  it("starts again after a deadlock or a line that broke before the end, and writes once", async () => {
    for (const e of [Object.assign(new Error("deadlock"), { code: "40P01" }), Object.assign(new Error("serial"), { code: "40001" }), new DbError("cut"), new DbError("away")]) for (const at of [1, 2, 3]) {
      let runs = 0;
      expect(await transaction(failing(at, e), async (c) => { runs++; await c.query("insert into t values (1)"); await c.query("update t set n = n + 1"); return "ok"; })).toBe("ok");
      expect([await rows(), (await one<{ n: number }>(db, "select n from t"))!.n]).toEqual([1, 1]); await db.query("delete from t");
      expect(runs).toBeLessThan(3);
    }
  });
  it("does not start again after an answer that will be the same every time, and gives up after three", async () => {
    let runs = 0;
    await expect(transaction(failing(2, Object.assign(new Error("twice"), { code: "23505" }), 9), async (c) => { runs++; await c.query("select 1"); })).rejects.toThrow("twice");
    expect(runs).toBe(1);
    await expect(transaction(failing(2, new DbError("cut"), 9), async (c) => { runs++; await c.query("select 1"); })).rejects.toMatchObject({ how: "away" });
    expect(runs).toBe(4);
  });
  it("asks what became of a commit whose answer was lost, and does not do it twice", async () => {
    const lost = (really: boolean): Db => { let first = true; return { query: db.query, connect: async () => { const c = await db.connect(); return { release: c.release, query: async (t, v) => { if (first && /^commit/.test(t)) { first = false; await c.query(really ? "commit" : "rollback"); throw new DbError("cut"); } return c.query(t, v); } }; } }; };
    for (const really of [true, false]) {
      let runs = 0;
      expect(await transaction(lost(really), async (c) => { runs++; await c.query("insert into t values (7)"); return runs; })).toBe(really ? 1 : 2);
      expect(await rows()).toBe(1); await db.query("delete from t");
    }
  }, 20_000);
});

describe.skipIf(!there)("a real database", () => {
  let d: Awaited<ReturnType<typeof door>>, raw: pg.Pool, db: Db, admin: pg.Client;
  beforeAll(async () => { admin = new pg.Client({ connectionString: URL_ }); admin.on("error", () => {}); await admin.connect(); await admin.query("drop schema if exists f cascade; create schema f; create table f.t (id int primary key, n int not null default 0)"); });
  afterAll(async () => { await admin.end(); });
  beforeEach(async () => { vi.spyOn(console, "error").mockImplementation(() => {}); await admin.query("delete from f.t"); d = await door(); raw = poolTo(d.url); db = steady(raw, { wake: 2500, rest: 700 }); });
  afterEach(async () => { vi.restoreAllMocks(); d.open(); await raw.end(); d.end(); });
  const count = async () => (await admin.query("select count(*)::int as n from f.t")).rows[0].n as number;

  it("outlives a quiet line that the other side drops, and asks on a new one", async () => {
    await db.query("select 1"); d.slam(); await new Promise((r) => setTimeout(r, 50));
    expect((await db.query<{ n: number }>("select 2 as n")).rows[0]!.n).toBe(2);
  });
  it("outlives a line that drops while someone holds it, and throws it away", async () => {
    const c = await db.connect(); await c.query("begin"); d.slam(); await new Promise((r) => setTimeout(r, 50));
    await expect(c.query("select 1")).rejects.toBeInstanceOf(DbError); c.release();
    await new Promise((r) => setTimeout(r, 50)); expect(raw.totalCount).toBe(0);
    expect((await db.query("select 1")).rows).toHaveLength(1);
  });
  it("waits for a database that is waking up", async () => {
    d.shut(); setTimeout(() => d.open(), 900);
    expect((await db.query<{ n: number }>("select 3 as n")).rows[0]!.n).toBe(3);
  });
  it("gives up in time, then answers at once for a while, then looks again", async () => {
    d.shut(); const from = Date.now();
    await expect(db.query("select 1")).rejects.toMatchObject({ how: "away" });
    expect(Date.now() - from).toBeLessThan(3500);
    const tried = d.asked(), t = Date.now();
    await Promise.all(Array.from({ length: 10 }, () => expect(db.query("select 1")).rejects.toMatchObject({ how: "away" })));
    expect(Date.now() - t).toBeLessThan(100); expect(d.asked()).toBe(tried);
    d.open(); await new Promise((r) => setTimeout(r, 750)); expect((await db.query("select 1")).rows).toHaveLength(1);
  });
  it("asks a question again when the line broke, but never writes twice without knowing", async () => {
    let cut = true;
    d.hear((x, a, b) => { if (!cut || !/f\.t/.test(x.toString("latin1"))) return false; cut = false; b.removeAllListeners("data"); b.write(x); setTimeout(() => { a.destroy(); b.destroy(); }, 60); return true; });
    expect((await db.query("select count(*) from f.t")).rows).toHaveLength(1);
    cut = true;
    const e = await db.query("insert into f.t values (1)").catch((x) => x);
    expect(isUnsure(e)).toBe(true); expect(await count()).toBeLessThan(2);
  });
  it("finds out what became of a transaction whose commit was sent and never answered", async () => {
    let cut = true;
    d.hear((x, a, b) => { if (!cut || !x.toString("latin1").includes("commit")) return false; cut = false; b.removeAllListeners("data"); b.write(x); setTimeout(() => { a.destroy(); b.destroy(); }, 80); return true; });
    let runs = 0;
    expect(await transaction(db, async (c) => { runs++; await c.query("insert into f.t values (5)"); return "saved"; })).toBe("saved");
    expect([runs, await count()]).toEqual([1, 1]);
  });
  it("runs again when the server ends the connection in the middle", async () => {
    let runs = 0;
    await transaction(db, async (c) => { runs++; await c.query("insert into f.t values (9)"); if (runs === 1) { const { rows } = await c.query<{ p: number }>("select pg_backend_pid() as p"); await admin.query("select pg_terminate_backend($1)", [rows[0]!.p]); } await c.query("update f.t set n = 1"); });
    expect([runs, await count()]).toEqual([2, 1]);
  });
  it("lets two that lock each other both finish", async () => {
    await admin.query("insert into f.t values (1), (2)");
    const both = (a: number, b: number) => transaction(db, async (c) => { await c.query("update f.t set n = n + 1 where id = $1", [a]); await new Promise((r) => setTimeout(r, 150)); await c.query("update f.t set n = n + 1 where id = $1", [b]); });
    await Promise.all([both(1, 2), both(2, 1)]);
    expect((await admin.query("select n from f.t order by id")).rows.map((r) => r.n)).toEqual([2, 2]);
  }, 15_000);
  it("says no without repeating what was in the question", async () => {
    await admin.query("create table if not exists f.p (mobile text unique, day date)"); await db.query("insert into f.p values ('09121234567', '2026-12-28')");
    for (const [q, v] of [["insert into f.p values ($1, '2026-12-28')", ["09121234567"]], ["insert into f.p values ('x', $1)", ["سارا رستگار"]]] as const) {
      const e = await db.query(q, [...v]).catch((x) => x as DbError);
      expect(e).toMatchObject({ how: "no" }); expect(JSON.stringify([String(e), e, (e as Error).stack])).not.toMatch(/0912|سارا/);
    }
    expect((await db.query("insert into f.p values ('a', '2026-12-28')").catch((x) => x) as { constraint?: string }).constraint).toBeUndefined();
    expect((await db.query("insert into f.p values ('a', '2026-12-28')").catch((x) => x)) as DbError).toMatchObject({ code: "23505", constraint: "p_mobile_key" });
  });
  it("throws away a line that slept longer than the other side waits", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try { await db.query("select 1"); const pid = async () => (await one<{ p: number }>(db, "select pg_backend_pid() as p"))!.p, a = await pid(); expect(await pid()).toBe(a); vi.setSystemTime(Date.now() + 60_000); expect(await pid()).not.toBe(a); } finally { vi.useRealTimers(); }
  });
  it("does not keep a lock for a machine that stopped in the middle", async () => {
    await transaction(db, async (c) => { const s = await many<{ s: string }>(c, "select setting as s from pg_settings where name in ('idle_in_transaction_session_timeout', 'lock_timeout', 'statement_timeout') order by name"); expect(s.map((x) => Number(x.s)).every((n) => n > 0 && n <= 60_000)).toBe(true); });
    expect((await one<{ s: string }>(db, "select setting as s from pg_settings where name = 'statement_timeout'"))!.s).toBe("0");
  });
});

it("says in one word that the database's certificate is checked in full", async () => {
  const { checked } = await import("@/lib/db");
  expect(checked("postgres://a:b@h/d?sslmode=require&channel_binding=require")).toBe("postgres://a:b@h/d?sslmode=verify-full&channel_binding=require");
  expect(checked("postgres://a:b@h/d?x=1&sslmode=prefer")).toBe("postgres://a:b@h/d?x=1&sslmode=verify-full");
  for (const u of ["postgres://a:b@h/d", "postgres://a:b@h/d?sslmode=disable", "postgres://a:b@h/d?uselibpqcompat=true&sslmode=require"]) expect(checked(u)).toBe(u);
});
