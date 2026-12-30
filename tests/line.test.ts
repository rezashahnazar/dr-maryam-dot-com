/** Calls to other people's services: how they fail, and what is done about it. Nothing here leaves this computer. */
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { embeddedDb } from "@/lib/embedded";
import { askedToWait, call, forgetLines, LineDown, resting } from "@/lib/line";
import { applyMigrations } from "@/lib/migrate";
import { complete, decide, nearest } from "@/lib/model";
import { dailyLimit, forgetRuns, forgetSpent, keepRun, moneyLeft, runsOf, spentToday } from "@/lib/runs";
import { worry } from "@/lib/second";

type Reply = { status?: number; body?: unknown; wait?: number; headers?: Record<string, string>; drop?: boolean };
let server: Server, url = "", plan: Reply[] = [], seen: { path: string; body: Record<string, unknown> }[] = [];
beforeAll(async () => {
  server = createServer((req, res) => {
    let text = "";
    req.on("data", (c) => (text += c));
    req.on("end", () => {
      seen.push({ path: req.url!, body: JSON.parse(text || "{}") as Record<string, unknown> });
      const r = plan.length > 1 ? plan.shift()! : plan[0]!;
      if (r.drop) return void req.socket.destroy();
      setTimeout(() => { res.writeHead(r.status ?? 200, { "Content-Type": "application/json", ...r.headers }); res.end(typeof r.body === "string" ? r.body : JSON.stringify(r.body ?? {})); }, r.wait ?? 0);
    });
  }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  process.env.OPENROUTER_URL = `${url}/chat/completions`; process.env.OPENROUTER_API_KEY = "test-only";
});
afterAll(() => { server.close(); delete process.env.OPENROUTER_URL; delete process.env.OPENROUTER_API_KEY; });
beforeEach(() => { plan = [{}]; seen = []; forgetLines(); forgetSpent(); vi.spyOn(console, "error").mockImplementation(() => {}); });
const quick = { pause: 1 };

describe("a call to another service", () => {
  it("is tried again when that can help, and handed over as it is when it cannot", async () => {
    plan = [{ status: 502 }, { status: 503 }, { body: { ok: 1 } }];
    expect((await call("a", url, {}, quick)).status).toBe(200); expect(seen).toHaveLength(3);
    seen = []; plan = [{ status: 422 }];
    expect((await call("a", url, {}, quick)).status).toBe(422); expect(seen).toHaveLength(1);
    seen = []; plan = [{ status: 500, body: { why: "x" } }];
    const last = await call("b", url, {}, quick); expect(last.status).toBe(500); expect(await last.json()).toEqual({ why: "x" }); expect(seen).toHaveLength(3);
  });
  it("is not sent twice when it could do its work twice", async () => {
    plan = [{ drop: true }];
    await expect(call("c", url, { method: "POST" }, { ...quick, once: true })).rejects.toMatchObject({ why: "broken" }); expect(seen).toHaveLength(1);
    seen = []; plan = [{ status: 500 }];
    expect((await call("d", url, { method: "POST" }, { ...quick, once: true })).status).toBe(500); expect(seen).toHaveLength(1);
    // It says itself that it did not take this one.
    seen = []; plan = [{ status: 429 }, {}];
    expect((await call("e", url, { method: "POST" }, { ...quick, once: true })).status).toBe(200); expect(seen).toHaveLength(2);
    // Nobody was there to take it.
    await expect(call("f", "http://127.0.0.1:1", {}, { ...quick, once: true })).rejects.toBeInstanceOf(LineDown);
  });
  it("gives up in time", async () => {
    plan = [{ wait: 400 }];
    const from = Date.now();
    await expect(call("g", url, {}, { ...quick, wait: 40, total: 120 })).rejects.toMatchObject({ why: "slow" });
    expect(Date.now() - from).toBeLessThan(300);
    // Asked to come back in a minute, nobody here waits a minute.
    plan = [{ status: 429, headers: { "Retry-After": "60" } }];
    const then = Date.now(); expect((await call("h", url, {}, quick)).status).toBe(429); expect(Date.now() - then).toBeLessThan(300);
  });
  it("leaves a failing service alone for a while, looks once, and comes back", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      plan = [{ status: 500 }];
      for (let i = 0; i < 2; i++) await call("i", url, {}, { ...quick, tries: 2 });
      expect(resting("i")).toBe(true); seen = [];
      await expect(call("i", url, {}, quick)).rejects.toMatchObject({ why: "resting" }); expect(seen).toHaveLength(0);
      expect(resting("another")).toBe(false);
      vi.setSystemTime(Date.now() + 31_000); plan = [{}];
      expect((await call("i", url, {}, quick)).status).toBe(200); expect(resting("i")).toBe(false);
    } finally { vi.useRealTimers(); }
  });
  it("stops when whoever asked has gone, and does not blame the service", async () => {
    plan = [{ wait: 300 }];
    const c = new AbortController(); setTimeout(() => c.abort(), 20);
    await expect(call("j", url, { signal: c.signal }, quick)).rejects.toMatchObject({ why: "stopped" }); expect(resting("j")).toBe(false);
  });
  it("reads both ways a service says when to come back", () => {
    const at = (v: string) => askedToWait(new Headers({ "retry-after": v }), Date.parse("2026-12-28T10:00:00Z"));
    expect(at("7")).toBe(7000); expect(at("Mon, 28 Dec 2026 10:00:09 GMT")).toBe(9000); expect(at("soon")).toBeNull(); expect(askedToWait(new Headers())).toBeNull();
  });
});

describe("the models", () => {
  it("never let a provider keep anything, whatever they are asked", async () => {
    plan = [{ body: { choices: [{ message: { content: "سلام" } }] } }]; await complete("guide", "s", "u");
    plan = [{ body: { answers: { sign: { type: "choice", choice: "none", probabilities: { none: 1 } } } } }]; await worry("یک پیام معمولی از بیمار");
    plan = [{ body: { results: [{ index: 1, relevance_score: 0.9 }] } }]; await nearest("near", "q", ["a", "b", "c"], 1);
    expect(seen.map((x) => x.path)).toEqual(["/chat/completions", "/decisions", "/rerank"]);
    for (const x of seen) expect(x.body.provider).toEqual({ data_collection: "deny", zdr: true });
  });
  it("are always asked by a real name, one at a time", async () => {
    plan = [{ body: { choices: [{ message: { content: "سلام" } }] } }];
    for (const kind of ["guide", "triage", "visit", "brief", "piece"]) await complete(kind, "s", "u");
    await (await import("@/lib/model")).see("paper", "s", Buffer.from("x"));
    const { mindName } = await import("@/lib/engine");
    for (const m of [...seen.flatMap((x) => [x.body.model as string, ...(x.body.models as string[])]), mindName(), mindName(true)]) expect(m).toMatch(/^[a-z0-9-]+\/[a-z0-9.-]+$/);
    // Work on a record never goes to the quick one.
    expect(new Set(seen.slice(2).map((x) => x.body.model)).size).toBe(1); expect(seen[0]!.body.model).not.toBe(seen[2]!.body.model);
  });
  it("give nothing rather than something broken", async () => {
    for (const r of [{ body: "<html>" }, { body: {} }, { body: { choices: [{ finish_reason: "length", message: { content: "نیمه" } }] } }, { status: 400 }]) { forgetLines(); plan = [r]; expect(await complete("guide", "s", "u")).toBeNull(); }
    const ask = { x: { type: "choice" as const, instructions: "?", criteria: { a: "A", b: "B" } } };
    // A choice that was not offered, or a likelihood that is not one, is no answer.
    for (const a of [{ choice: "c" }, { choice: "constructor" }, {}, null]) { plan = [{ body: { answers: { x: a } } }]; expect(await decide("signs", "s", ask)).toBeNull(); }
    plan = [{ body: { answers: { y: { noul: 7 } } } }]; expect(await decide("signs", "s", { y: { type: "noul", instructions: "?" } })).toBeNull();
    plan = [{ body: { results: [{ index: 9 }, { index: -1 }, { index: 1 }, { index: 1 }] } }]; expect(await nearest("near", "q", ["a", "b", "c"], 2)).toEqual([1]);
  });
  it("second reader: adds a warning, hides who wrote it, and is silent when it cannot look", async () => {
    const say = (p: Record<string, number>, choice: string) => { plan = [{ body: { answers: { sign: { choice, probabilities: p } } } }]; };
    say({ none: 0.2, call: 0.7, now: 0.1 }, "call"); expect(await worry("سارا احمدی هستم 09121234567 جای لیزر آب انداخته", "سارا احمدی")).toEqual({ kind: "call", sure: 0.8 });
    expect(JSON.stringify(seen[0]!.body)).not.toMatch(/سارا|احمدی|0912|۰۹۱۲/);
    // Torn between two kinds of trouble is still trouble.
    say({ none: 0.3, call: 0.35, now: 0.35 }, "now"); expect((await worry("یک نشانه‌ی نامعلوم دارم"))!.sure).toBeCloseTo(0.7);
    say({ none: 0.9, call: 0.1 }, "none"); expect(await worry("قیمت لیزر چند است؟")).toBeNull();
    plan = [{ status: 500 }]; expect(await worry("یک نشانه‌ی نامعلوم دارم")).toBeNull();
  });
});

describe("the book of runs", () => {
  it("holds what it cost and how it went, rests when the day's money is spent, and forgets", async () => {
    const db = await embeddedDb(); await applyMigrations(db);
    await keepRun({ kind: "guide", model: "m", ok: true, ms: 900, tokens: 10, usd: 0.5 }, db); await keepRun({ kind: "guide", model: "m", ok: false, why: "slow", ms: 30_000 }, db);
    expect(await spentToday(db)).toBe(0.5); expect(await moneyLeft(db)).toBe(true);
    expect(await runsOf(db)).toEqual([{ kind: "guide", n: 2, failed: 1, ms: 900 }]);
    await keepRun({ kind: "guide", model: "m", ok: true, ms: 1, usd: dailyLimit() }, db); expect(await moneyLeft(db)).toBe(false);
    await db.query("update clinic.runs set at = now() - interval '91 days'"); await forgetRuns(db); expect(await runsOf(db)).toEqual([]);
    // Only these columns: there is no place for a word of what was said.
    expect((await db.query<{ column_name: string }>("select column_name from information_schema.columns where table_schema = 'clinic' and table_name = 'runs' order by 1")).rows.map((r) => r.column_name)).toEqual(["at", "id", "kind", "model", "ms", "ok", "tokens", "usd", "why"]);
    await db.close();
    // A book that cannot be read or written never stands in the way.
    const gone = { query: async () => { throw new Error("down"); } } as never; forgetSpent();
    await keepRun({ kind: "guide", model: "m", ok: true, ms: 1 }, gone); expect(await moneyLeft(gone)).toBe(true);
  }, 60_000);
});
