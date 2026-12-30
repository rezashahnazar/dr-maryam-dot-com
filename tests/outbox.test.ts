/** Letters, messages and the morning's work when the other side is slow, busy, gone, lying, or answers twice. */
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attention } from "@/lib/attention";
import { addDays, today, weekdayOf } from "@/lib/days";
import { many, one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { offices } from "@/content/practice";
import { connect, fromBot, fromResend, isMailbox, refusedSaid } from "@/lib/inbound";
import { closeMessage, messages } from "@/lib/inbox";
import { forgetLines } from "@/lib/line";
import { flush, flushAll, mailTrouble, sendNow, troubleSaid, untold } from "@/lib/mail";
import { applyMigrations } from "@/lib/migrate";
import { mornings, morningTrouble, type Step } from "@/lib/morning";
import type { Staff } from "@/lib/staff";
import { createRequest, move } from "@/lib/visits";

vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: () => {} }));
type Sent = { url: string; key: string; body: Record<string, unknown> };
let db: Db & { close(): Promise<void> }, doctor: Staff, desk: Staff, sent: Sent[] = [], answer: (s: Sent) => Response | Promise<Response>, logged: string[] = [];
const gone = () => Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } });
const shared = globalThis as unknown as { clinicDb?: Db };

beforeEach(async () => {
  for (const k of ["CRON_SECRET", "DATABASE_URL", "TELEGRAM_BOT_TOKEN", "INSTAGRAM_TOKEN", "INSTAGRAM_APP_SECRET"]) delete process.env[k];
  Object.assign(process.env, { RESEND_API_KEY: "k", MAIL_FROM: "clinic@example.com", CLINICAL_RECORDS: "on" });
  forgetLines(); sent = []; logged = []; answer = () => Response.json({ id: `e${sent.length}` });
  vi.spyOn(console, "error").mockImplementation((...x) => { logged.push(x.join(" ")); });
  vi.stubGlobal("fetch", async (u: string, init: RequestInit = {}) => { const s = { url: String(u), key: new Headers(init.headers).get("idempotency-key") ?? "", body: typeof init.body === "string" ? JSON.parse(init.body) : {} }; sent.push(s); return answer(s); });
  db = await embeddedDb(); await applyMigrations(db);
  const add = async (name: string, mobile: string, role: Staff["role"], where: Staff["offices"]): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password, email, email_ok, alerts) values ($1, $2, $3, $4, 'x', $2 || '@x.example', now(), $5) returning id", [name, mobile, role, where, role === "doctor" ? ["doctor"] : where]))!.id, name, role, offices: where });
  doctor = await add("دکتر آزمایشی", "09120000001", "doctor", ["karaj", "tehran"]); desk = await add("دستیار آزمایشی", "09120000002", "assistant", ["karaj"]);
}, 60_000);
afterEach(async () => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); shared.clinicDb = undefined; await db.close(); });

const write = (kind = "office", more = "") => db.query(`insert into clinic.outbox (kind, email, subject, body) values ($1, 'a@example.com', 's', 'b${more}')`, [kind]);
const rows = () => many<{ status: string; tries: number; problem: string | null }>(db, "select status, tries, problem from clinic.outbox order by created_at, id");
const pass = (mins: number) => db.query("update clinic.outbox set handed_at = handed_at - make_interval(mins => $1), claimed_at = claimed_at - make_interval(mins => $1)", [mins]);
const day = (() => { let d = addDays(today(), 3); while (!offices.karaj.days.includes(weekdayOf(d))) d = addDays(d, 1); return d; })();
const visit = async (clock = "16:00") => { const v = await createRequest(db, { office: "karaj", day, name: "سارا رستگار", mobile: "09120000021", email: "sara@example.com" }); if (!v.ok) throw new Error(); await move(db, desk, v.id, "confirmed", clock); return v.id; };

describe("letters", () => {
  it("does not give a letter up while the mail service is away for a day, and sends it once when it is back", async () => {
    await write("confirm"); let up = false;
    answer = () => { if (!up) throw gone(); return Response.json({ id: "ok" }); };
    for (let i = 0; i < 9; i++) { forgetLines(); await flush(db); await pass(61); }
    const [r] = await rows(); expect(r!.status).toBe("waiting"); expect(r!.tries).toBeGreaterThan(5);
    up = true; sent = []; forgetLines(); expect(await flush(db)).toEqual({ sent: 1, failed: 0 }); expect(await flush(db)).toEqual({ sent: 0, failed: 0 });
    expect(sent.filter((s) => s.url.endsWith("/emails"))).toHaveLength(1);
  }, 120_000);
  it("uses up no try while the service rests, and does not hold the other letters behind one that fails", async () => {
    await write("office", "1"); await write("office", "2"); await write("office", "3");
    answer = () => new Response("x", { status: 500 });
    await flush(db); await flush(db); // Four failures in a row, and the service is left alone.
    const before = await rows(), n = sent.length; await flush(db); await flush(db);
    expect(sent.length).toBe(n); expect(await rows()).toEqual(before); expect(before.filter((r) => r.tries === 0).length).toBeGreaterThan(0);
    forgetLines(); answer = (s) => (s.body.text === "b1" ? new Response("x", { status: 500 }) : Response.json({ id: `e${sent.length}` }));
    await pass(10); await flush(db); await flush(db);
    expect((await rows()).filter((r) => r.status === "handed")).toHaveLength(2);
  }, 30_000);
  it("sends the same key and the same letter again when only the answer was lost, and believes the service that it has it", async () => {
    const id = await visit(); let n = 0;
    answer = (s) => { if (s.url.endsWith("/emails") && s.body.attachments && n++ < 1) throw gone(); return Response.json({ id: `e${sent.length}` }); };
    await flush(db);
    const two = sent.filter((s) => s.body.attachments); expect(two).toHaveLength(2); expect(two[0]).toEqual(two[1]); expect(two[0]!.key).toMatch(/^[0-9a-f-]{36}$/);
    await write("office", "x"); answer = () => Response.json({ name: "invalid_idempotent_request", message: "…" }, { status: 409 });
    expect(await flush(db)).toEqual({ sent: 1, failed: 0 });
    expect((await many(db, "select 1 from clinic.outbox where status <> 'handed'"))).toHaveLength(0);
    expect(id).toBeTruthy();
  });
  it("takes a reminder back when the visit was cancelled while the letter was on its way", async () => {
    const id = await visit(); let done = false;
    answer = async (s) => { if (s.body.scheduled_at && !done) { done = true; await move(db, desk, id, "cancelled"); } return Response.json({ id: `e${sent.length}` }); };
    await flush(db); await flush(db);
    expect(sent.filter((s) => s.url.endsWith("/cancel"))).toHaveLength(1);
    expect(await many(db, "select 1 from clinic.outbox where kind = 'remind' and (status <> 'dropped' or provider_id is not null)")).toHaveLength(0);
  });
  it("takes up a letter again that was left in the middle by a machine that stopped, but not at once", async () => {
    await write(); await db.query("update clinic.outbox set claimed_at = now()");
    expect(await flush(db)).toEqual({ sent: 0, failed: 0 }); await pass(4); expect(await flush(db)).toEqual({ sent: 1, failed: 0 });
  });
  it("sends each letter once when several rounds run at the same moment", async () => {
    for (let i = 0; i < 6; i++) await write("office", String(i));
    answer = async () => { await new Promise((r) => setTimeout(r, 5)); return Response.json({ id: `e${sent.length}` }); };
    await Promise.all([flush(db), flush(db), flushAll(db), flushAll(db), flushAll(db)]);
    expect(sent.map((s) => s.body.text).sort()).toEqual(["b0", "b1", "b2", "b3", "b4", "b5"]);
  });
  it("does not send tomorrow's reminder when it is already today, and tells the desk whom to phone", async () => {
    await visit(); await db.query("update clinic.outbox set status = 'handed' where kind = 'confirm'"); await db.query("update clinic.outbox set send_at = now() - interval '26 hours' where kind = 'remind'");
    await flush(db); expect(sent).toHaveLength(0);
    expect((await mailTrouble(db))!).toMatchObject({ failed: 1, last: "late" });
    expect(await untold(db, ["karaj"])).toEqual([]); await db.query("update clinic.outbox set status = 'failed' where kind = 'confirm'");
    expect(await untold(db, ["karaj"])).toMatchObject([{ name: "سارا رستگار", day }]); expect(await untold(db, ["tehran"])).toEqual([]);
    expect((await attention(db, desk)).find((x) => x.key === "untold")).toMatchObject({ title: "خبر نوبت به سارا رستگار نرسید" });
  });
  it("hears that an address does not exist, and that a letter was unwanted", async () => {
    const id = await visit(); await flush(db); const p = await one<{ provider_id: string }>(db, "select provider_id from clinic.outbox where kind = 'confirm'");
    await fromResend(db, { type: "email.bounced", data: { email_id: p!.provider_id } }); await fromResend(db, { type: "email.bounced", data: { email_id: "not ours" } });
    expect((await untold(db, ["karaj"])).map((x) => x.id)).toEqual([id]);
    await db.query("insert into clinic.patients (name, mobile, office, email, news) values ('نمونه', '09120000077', 'karaj', 'n@example.com', true)"); await db.query("insert into clinic.outbox (kind, email, subject, body, status, provider_id) values ('campaign', 'n@example.com', 's', 'b', 'handed', 'c1')");
    await fromResend(db, { type: "email.complained", data: { email_id: "c1" } }); expect(await one(db, "select news from clinic.patients where email = 'n@example.com'")).toEqual({ news: false });
  });
  it("says what is wrong in plain words, and logs no address and no key", async () => {
    await write(); process.env.RESEND_API_KEY = "re_SECRET"; answer = () => Response.json({ message: "The address a@example.com is wrong, key re_SECRET" }, { status: 422 });
    await flush(db); expect(await sendNow("sara@example.com", "کد ۱۲۳۴۵۶", "کد")).toBe(false);
    expect(logged.length).toBeGreaterThan(1); expect(logged.join("\n")).not.toMatch(/example|SECRET|کد|wrong/);
    for (const why of ["slow", "503 x", "429 y", "401 bad key", "422 z", "late", "bounced", "unwanted", "broken"]) expect(troubleSaid(why)).toMatch(/^[\u0600-\u06ff\u200c\s.،؛]+$/);
  });
  it("sends a code again when the line broke, with one key", async () => {
    let n = 0; answer = () => { if (n++ < 1) throw gone(); return Response.json({ id: "x" }); };
    expect(await sendNow("a@example.com", "s", "b")).toBe(true); expect(sent).toHaveLength(2); expect(sent[0]!.key).toBe(sent[1]!.key);
  });
});

describe("messages that arrive", () => {
  const update = (id: number, text: string) => ({ message: { message_id: id, chat: { id: 5, type: "private" }, from: { first_name: "نورا" }, text } });
  beforeEach(() => { process.env.TELEGRAM_BOT_TOKEN = "tg"; });
  it("tells the doctor and warns the patient once, also when it is delivered again after we stopped in the middle", async () => {
    // The machine stops while the warning is on its way.
    let stop = true; answer = (s) => { if (stop && /sendMessage/.test(s.url)) { stop = false; throw gone(); } return Response.json({ ok: true, id: "e" }); };
    await fromBot(db, "telegram", update(1, "بعد از فیلر لبم سفید شده و درد شدید دارم"));
    expect(await many(db, "select 1 from clinic.outbox where kind = 'doctor'")).toHaveLength(1);
    await fromBot(db, "telegram", update(1, "بعد از فیلر لبم سفید شده و درد شدید دارم")); await fromBot(db, "telegram", update(1, "بعد از فیلر لبم سفید شده و درد شدید دارم"));
    expect(sent.filter((s) => /sendMessage/.test(s.url))).toHaveLength(2);
    expect(await many(db, "select 1 from clinic.outbox where kind = 'doctor'")).toHaveLength(1); expect(await messages(db, doctor, "open")).toHaveLength(1);
  });
  it("is not stopped forever by a message Postgres cannot hold", async () => {
    await fromBot(db, "telegram", update(2, "سلام\u0000، نوبت می‌خواهم")); expect((await messages(db, desk, "open")).map((m) => m.body)).toEqual(["سلام، نوبت می‌خواهم"]);
  });
  it("tells the desk why an answer did not go, and keeps the message open", async () => {
    await fromBot(db, "telegram", update(3, "سلام، نوبت می‌خواهم")); const [m] = await messages(db, desk, "open");
    answer = () => Response.json({ ok: false, description: "Forbidden: bot was blocked by the user" }, { status: 403 });
    await expect(closeMessage(db, desk, m!.id, "بفرمایید")).rejects.toThrow("این شخص پیام‌های مطب را بسته است");
    expect(await messages(db, desk, "open")).toHaveLength(1); expect(logged.join()).not.toMatch(/blocked|bottg/);
    // A message without a key goes once: nobody gets the same answer twice.
    sent = []; answer = () => { throw gone(); }; await expect(closeMessage(db, desk, m!.id, "بفرمایید")).rejects.toThrow("جواب نداد"); expect(sent).toHaveLength(1);
    for (const why of ["slow", "502 x", "400 outside of allowed window", "403 blocked", "401 x", "not connected", "400 y"]) expect(refusedSaid(why)).not.toMatch(/[A-Za-z0-9]/);
  });
  it("believes nothing that is not signed, too old, or half", async () => {
    answer = (s) => (s.url.endsWith("/webhooks") ? Response.json({ id: "w", signing_secret: `whsec_${Buffer.from("k").toString("base64")}` }) : Response.json({ data: [] })); await connect(db, doctor, "email");
    const at = String(Math.floor(Date.now() / 1000)), sign = (raw: string, t = at) => `v1,${createHmac("sha256", "k").update(`m.${t}.${raw}`).digest("base64")}`, h = (sig: string, t = at) => new Headers({ "svix-id": "m", "svix-timestamp": t, "svix-signature": sig });
    expect(await Promise.all([isMailbox(db, "{}", h(sign("{}"))), isMailbox(db, "{", h(sign("{}"))), isMailbox(db, "{}", h("v1,")), isMailbox(db, "{}", h("")), isMailbox(db, "{}", h(sign("{}", "0"), "0"))])).toEqual([true, false, false, false, false]);
  });
});

describe("the morning", () => {
  const step = (name: string, work: () => unknown, wait?: number): Step => ({ name, work: async () => work(), wait });
  it("goes on when a piece fails, tries it once more, and never does again what is done", async () => {
    const did: string[] = []; let bad = 9;
    const all = [step("one", () => did.push("one")), step("two", () => { did.push("two"); if (bad-- > 0) throw new Error("سارا 09121234567"); }), step("three", () => did.push("three"))];
    expect(await mornings(db, all, { pause: 0 })).toBe(1); expect(did).toEqual(["one", "two", "three", "two"]);
    expect(await mornings(db, all, { pause: 0 })).toBe(1); expect(did.slice(4)).toEqual(["two", "two"]);
    bad = 0; expect(await mornings(db, all, { pause: 0 })).toBe(0); expect(await mornings(db, all, { pause: 0 })).toBe(0); expect(did.slice(6)).toEqual(["two"]);
    expect(await many(db, "select step, state from clinic.mornings order by step")).toEqual(["one", "three", "two"].map((x) => ({ step: x, state: "done" })));
    expect(logged.join()).not.toMatch(/سارا|0912/);
  });
  it("leaves a piece that takes too long, and two calls at once do each piece once", async () => {
    const did: string[] = []; expect(await mornings(db, [step("slow", () => new Promise(() => {}), 20), step("next", () => did.push("next"))], { pause: 0 })).toBe(1);
    expect(did).toEqual(["next"]);
    const both = [step("aa", async () => { did.push("a"); await new Promise((r) => setTimeout(r, 30)); }), step("bb", () => did.push("b"))];
    await Promise.all([mornings(db, both, { pause: 0 }), mornings(db, both, { pause: 0 })]); expect(did.filter((x) => x !== "next").sort()).toEqual(["a", "b"]);
  });
  it("takes up what a machine that stopped left running", async () => {
    await db.query("insert into clinic.mornings (day, step) values ($1, 'left')", [today()]); let n = 0;
    await mornings(db, [step("left", () => n++)], { pause: 0 }); expect(n).toBe(0);
    await db.query("update clinic.mornings set at = now() - interval '11 minutes'"); await mornings(db, [step("left", () => n++)], { pause: 0 }); expect(n).toBe(1);
  });
  it("tells her one thing, and only when she can do something about it", async () => {
    const put = (day: string, s: string, state: string, tries = 4) => db.query("insert into clinic.mornings (day, step, state, tries) values ($1, $2, $3, $4) on conflict (day, step) do update set state = excluded.state", [day, s, state, tries]);
    const said = async () => (await attention(db, doctor)).filter((x) => x.key === "morning").map((x) => x.title);
    expect(await morningTrouble(db)).toBeNull();
    await put(today(), "mailbox", "failed"); await put(today(), "instagram", "failed"); expect(await said()).toEqual([]);
    for (let i = 1; i < 7; i++) await put(addDays(today(), -i), "instagram", "failed"); expect(await said()).toEqual(["اتصال اینستاگرام رو به پایان است"]);
    await put(today(), "digest", "failed"); expect(await said()).toEqual(["ایمیل‌های امروز صبح کامل نشد"]);
    await db.query("delete from clinic.mornings where day > $1::date - 4", [today()]); expect(await said()).toEqual(["کارهای صبح دو روز است انجام نشده"]);
    expect((await attention(db, desk)).filter((x) => x.key === "morning")).toEqual([]);
  });
  it("still writes the day's letters when Instagram, the mailbox and the mail service are all down", async () => {
    Object.assign(process.env, { CRON_SECRET: "s", DATABASE_URL: "x", INSTAGRAM_TOKEN: "ig", INSTAGRAM_APP_SECRET: "m" }); shared.clinicDb = db; answer = () => { throw gone(); };
    await visit(); await db.query("update clinic.visits set day = $1", [today()]);
    const { GET } = await import("@/app/api/daily/route"), ask = (k = "s") => GET(new Request("http://x/api/daily", { headers: { authorization: `Bearer ${k}` } }));
    expect((await ask("wrong")).status).toBe(401);
    const r = await ask(); expect(r.status).toBe(200); expect(await r.json()).toMatchObject({ ok: false, left: 2 });
    expect(await many(db, "select 1 from clinic.outbox where kind = 'digest' and status = 'waiting'")).toHaveLength(2);
    forgetLines(); answer = () => Response.json({ id: `e${sent.length}`, data: [], access_token: "new" }); await pass(10); expect(await (await ask()).json()).toMatchObject({ ok: true, left: 0 });
    expect(await many(db, "select 1 from clinic.outbox where kind = 'digest' and status = 'handed'")).toHaveLength(2);
  }, 60_000);
});
