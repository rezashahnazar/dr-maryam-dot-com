/** People's own agents: who may connect, what they may do, what waits for a person, and how the protocol is spoken. */
import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { agentBy, agentsOf, answerAsk, asksFor, clientOf, endAgent, exchange, goodRedirect, grant, matchRedirect, mayGive, privateAddress, readAsk, readDocument, register, revokeToken, setRecordOpen, toolsOf, useTool, type Agent, type Asked } from "@/lib/agents";
import { mask, planFor, runCommand } from "@/lib/command";
import { addDays, nextOpen, today } from "@/lib/days";
import { many, one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { answer, goodOrigin, type Server } from "@/lib/mcp";
import { applyMigrations } from "@/lib/migrate";
import { ORIGIN } from "@/lib/origin";
import { addPatient } from "@/lib/patients";
import { wrongWith } from "@/lib/schema-check";
import { useSiteTool } from "@/lib/site-tools";
import { setActive, type Staff } from "@/lib/staff";
import { areasOf, dayIn, tools } from "@/lib/tools";

const verifier = "v".repeat(50), challenge = createHash("sha256").update(verifier).digest("base64url"), BACK = "https://claude.ai/api/mcp/auth_callback";
describe("agents", () => {
  let db: Db, doctor: Staff, desk: Staff, admin: Staff, sara: string;
  const value = async (r: ReturnType<typeof useTool>) => { const x = await r; if (!x.ok) throw new Error(x.why); return x.value as Record<string, unknown>; };
  const why = async (r: ReturnType<typeof useTool>) => { const x = await r; if (x.ok) throw new Error("it was done"); return x.why; };
  const connect = async (s: Staff, areas = Object.keys(areasOf), write = true): Promise<{ a: Agent; access: string; refresh: string; client: string }> => {
    const c = await register(db, { client_name: "Claude", redirect_uris: [BACK] }, "k"); if ("error" in c) throw new Error(c.error);
    const ask = (await readAsk(db, { client_id: c.client_id, redirect_uri: BACK, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "s1", resource: `${ORIGIN}/mcp` })) as Asked;
    const to = new URL(await grant(db, s, ask, areas, write)); expect(to.searchParams.get("state")).toBe("s1"); expect(to.searchParams.get("iss")).toBe(ORIGIN);
    const t = await exchange(db, { grant_type: "authorization_code", code: to.searchParams.get("code")!, client_id: c.client_id, redirect_uri: BACK, code_verifier: verifier }); if ("error" in t) throw new Error(t.error);
    return { a: (await agentBy(db, t.access_token))!, access: t.access_token, refresh: t.refresh_token, client: c.client_id };
  };
  beforeAll(async () => {
    process.env.CLINICAL_RECORDS = "on";
    db = await embeddedDb(); await applyMigrations(db);
    const add = async (name: string, mobile: string, role: Staff["role"], where: Staff["offices"]): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password) values ($1, $2, $3, $4, 'x') returning id", [name, mobile, role, where]))!.id, name, role, offices: where });
    doctor = await add("دکتر آزمایشی", "09120000001", "doctor", ["karaj", "tehran"]); admin = await add("مدیر آزمایشی", "09120000004", "admin", ["karaj", "tehran"]); desk = await add("دستیار کرج", "09120000002", "assistant", ["karaj"]);
    sara = await addPatient(db, doctor, "karaj", { name: "سارا رستگار", mobile: "09121112233", birth_year: null }); await addPatient(db, doctor, "karaj", { name: "سارا مهرآیین", mobile: "09121112244", birth_year: null }); await addPatient(db, doctor, "tehran", { name: "پروین دادگر", mobile: "09121112255", birth_year: null });
  }, 60_000);

  it("sends a browser back only to an address that was registered, and never to a script", () => {
    for (const u of [BACK, "http://127.0.0.1:33418/", "http://localhost/callback", "cursor://anysphere.cursor-mcp/oauth/callback", "vscode://vscode.github-authentication/did-authenticate"]) expect(goodRedirect(u), u).toBe(true);
    for (const u of ["http://evil.example/cb", "javascript:alert(1)", "data:text/html,x", "file:///etc", "https://a:b@x.com/", "https://x.com/#f", "nonsense"]) expect(goodRedirect(u), u).toBe(false);
    expect(matchRedirect(["http://127.0.0.1/cb"], "http://127.0.0.1:5123/cb")).toBe(true); expect(matchRedirect(["http://127.0.0.1/cb"], "http://127.0.0.1:5123/other")).toBe(false);
    expect(matchRedirect([BACK], `${BACK}?x=1`)).toBe(false); expect(matchRedirect(["https://x.com/cb"], "https://x.com:444/cb")).toBe(false);
  });
  it("knows a client by its own address, and reads nothing from inside a network", async () => {
    const url = "https://app.example.com/oauth/client.json", doc = { client_id: url, client_name: "An <b>App</b>", redirect_uris: ["http://127.0.0.1:3000/callback"] };
    expect(await clientOf(db, url, async () => ({ text: JSON.stringify(doc), age: 0 }))).toMatchObject({ name: "An bApp/b", host: "app.example.com" });
    expect(readDocument(url, JSON.stringify({ ...doc, client_id: "https://other.example/x" }))).toBeNull(); expect(readDocument(url, JSON.stringify({ ...doc, client_secret: "x" }))).toBeNull(); expect(readDocument(url, "nope")).toBeNull();
    for (const bad of ["http://app.example.com/c.json", "https://app.example.com/", "https://127.0.0.1/c.json", "https://localhost/c.json", "https://app.example.com:8443/c.json", "https://x.com/a/../b"]) expect(await clientOf(db, bad, async () => { throw new Error("was read"); }), bad).toBeNull();
    for (const ip of ["10.0.0.1", "127.0.0.1", "169.254.169.254", "172.20.1.1", "192.168.1.1", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "0.0.0.0"]) expect(privateAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "2606:4700::1111", "172.32.0.1"]) expect(privateAddress(ip), ip).toBe(false);
  });
  it("gives a key only for the right secret, and only once", async () => {
    const c = await register(db, { client_name: "X", redirect_uris: [BACK] }, "k2"); if ("error" in c) throw new Error("no");
    const p = { client_id: c.client_id, redirect_uri: BACK, response_type: "code", code_challenge: challenge, code_challenge_method: "S256" }, ask = (await readAsk(db, p)) as Asked;
    expect(await readAsk(db, { ...p, code_challenge_method: "plain" })).toMatchObject({ error: "invalid_request" }); expect(await readAsk(db, { ...p, resource: "https://other.example" })).toMatchObject({ error: "invalid_target" });
    expect(((await readAsk(db, { ...p, redirect_uri: "https://evil.example/" })) as { back?: string }).back, "nothing goes to an unknown address").toBeUndefined();
    const code = new URL(await grant(db, desk, ask, ["desk"], false)).searchParams.get("code")!, f = { grant_type: "authorization_code", code, client_id: c.client_id, redirect_uri: BACK };
    expect(await exchange(db, { ...f, code_verifier: "w".repeat(50) })).toEqual({ error: "invalid_grant" });
    expect(await exchange(db, { ...f, code_verifier: verifier }), "a wrong try burns the code").toEqual({ error: "invalid_grant" });
    await expect(grant(db, desk, ask, ["growth", "record"], true), "nobody gives what they do not have").rejects.toThrow("دست‌کم");
    expect(await register(db, { redirect_uris: ["javascript:1"] }, "k3")).toEqual({ error: "invalid_redirect_uri" });
  });
  it("turns the key over, and shuts the door when an old one comes back", async () => {
    const { access, refresh, client } = await connect(desk), f = { grant_type: "refresh_token", client_id: client };
    const two = await exchange(db, { ...f, refresh_token: refresh }); if ("error" in two) throw new Error("no");
    expect(await agentBy(db, access)).toBeNull(); expect(await agentBy(db, two.access_token)).toBeTruthy();
    expect("access_token" in (await exchange(db, { ...f, refresh_token: refresh })), "a lost answer may be asked for again at once").toBe(true);
    await db.query("update clinic.agents set turned_at = now() - interval '5 minutes' where client = $1", [client]);
    const a = (await one<{ refresh_before: string }>(db, "select refresh_before from clinic.agents where client = $1", [client]))!; expect(a.refresh_before).toBeTruthy();
    expect(await exchange(db, { ...f, refresh_token: refresh })).toEqual({ error: "invalid_grant" });
    expect((await one(db, "select ended_at is not null as ended from clinic.agents where client = $1", [client]))).toEqual({ ended: true });
    const b = await connect(desk); await revokeToken(db, b.access); expect(await agentBy(db, b.access)).toBeNull();
    const d = await connect(desk); await setActive(db, doctor, desk.id, false); expect(await agentBy(db, d.access), "someone who left takes their agents along").toBeNull(); await setActive(db, doctor, desk.id, true); await db.query("update clinic.staff set password = 'x' where id = $1", [desk.id]);
  });
  it("shows an agent what its owner may do, and no more", async () => {
    const names = (a: Agent) => toolsOf(a).map((t) => t.name), d = (await connect(desk)).a, look = (await connect(desk, ["desk"], false)).a, boss = (await connect(admin)).a;
    expect(names(d)).toEqual(expect.arrayContaining(["today", "book_visit", "add_payment", "reply_message", "join_club"])); for (const x of ["start_campaign", "set_price", "get_record", "month_report", "give_credit"]) expect(names(d)).not.toContain(x);
    expect(look.areas).toEqual(["desk"]); expect(names(look)).toContain("list_visits"); expect(names(look)).not.toContain("book_visit"); expect(names(look)).not.toContain("day_money");
    expect(names(boss)).toContain("set_price"); expect(names(boss)).not.toContain("get_record");
    expect(await mayGive(db, doctor)).not.toContain("record"); const before = (await connect(doctor)).a; expect(names(before)).not.toContain("get_record");
    await setRecordOpen(db, doctor, true); const { a, access } = await connect(doctor); expect(names(a)).toContain("get_record");
    await setRecordOpen(db, doctor, false); expect(names((await agentBy(db, access))!), "closed at once, also for keys already given").not.toContain("get_record");
    await expect(setRecordOpen(db, admin, true)).rejects.toThrow("پزشک");
  });
  it("books, looks and pays through the same rules as the buttons", async () => {
    const { a } = await connect(desk), day = nextOpen("karaj", addDays(today(), 1));
    expect(await why(useTool(db, a, "book_visit", { name: "کس تازه" }))).toContain("required");
    expect(await why(useTool(db, a, "book_visit", { patient_id: sara, office: "tehran", day, time: "16:00" }))).toContain("دسترسی ندارید");
    expect(await why(useTool(db, a, "book_visit", { patient_id: sara, office: "karaj", day, time: "25:00" }))).toContain("24-hour");
    const made = await value(useTool(db, a, "book_visit", { patient_id: sara, office: "karaj", day, time: "۱۶:۳۰" })); expect(made.booked).toMatchObject({ day, time: "16:30", status: "confirmed", name: "سارا رستگار" });
    expect(await why(useTool(db, a, "book_visit", { patient_id: sara, office: "karaj", day, time: "17:00" }))).toContain("نوبت باز");
    expect(await why(useTool(db, a, "book_visit", { name: "نفر دیگر", mobile: "09121112299", office: "karaj", day, time: "16:40" })), "someone has that time").toContain("even_if_taken");
    expect((await value(useTool(db, a, "change_visit", { visit_id: (made.booked as { visit_id: string }).visit_id, day, time: "16:40" }))).visit, "her own time is not in her way").toMatchObject({ time: "16:40" });
    const list = await value(useTool(db, a, "list_visits", { day })); expect((list.visits as unknown[]).length).toBe(1);
    expect(((await value(useTool(db, a, "find_patients", { words: "سارا" }))).patients as unknown[]).length).toBe(2);
    expect(((await value(useTool(db, a, "find_patients", { words: "پروین" }))).patients as unknown[]).length, "not of her office").toBe(0);
    await value(useTool(db, a, "add_charge", { patient_id: sara, office: "karaj", label: "ویزیت", toman: 500_000 })); const pay = { patient_id: sara, office: "karaj", method: "pos", toman: 500_000 };
    expect(await value(useTool(db, a, "add_payment", pay))).toMatchObject({ owes_toman: 0 }); expect(await why(useTool(db, a, "add_payment", pay)), "a repeated call is caught").toContain("again"); expect(await value(useTool(db, a, "add_payment", { ...pay, again: true }))).toMatchObject({ owes_toman: -500_000 });
    expect((await many<{ d: { through?: string } }>(db, "select detail as d from clinic.audit where action = 'payment.add'")).every((x) => x.d.through === "Claude"), "the log says through whom").toBe(true);
    expect(await why(useTool(db, a, "set_price", { changes: [] }))).toContain("not given"); expect(await why(useTool(db, a, "nothing", {}))).toBe("Unknown tool.");
  });
  it("waits for a person before anything that reaches a patient or cannot be taken back", async () => {
    const { a } = await connect(desk), other = (await connect(admin)).a, v = (await one<{ id: string }>(db, "select id from clinic.visits where patient_id = $1 and status = 'confirmed'", [sara]))!;
    const asked = await value(useTool(db, a, "cancel_visit", { visit_id: v.id })); expect(asked).toMatchObject({ status: "waiting_for_approval", not_done_yet: true });
    expect((await value(useTool(db, a, "cancel_visit", { visit_id: v.id }))).request_id, "asked twice, waits once").toBe(asked.request_id);
    expect((await one(db, "select status from clinic.visits where id = $1", [v.id]))).toEqual({ status: "confirmed" });
    const [k] = await asksFor(db, desk); expect(k!.lines[0]).toEqual(["بیمار", "سارا رستگار"]); expect(await asksFor(db, admin)).toEqual([]);
    await expect(answerAsk(db, admin, k!.id, true), "only its owner says yes").rejects.toThrow("منتظر نیست"); expect(await why(useTool(db, other, "check_request", { request_id: k!.id }))).toContain("no request");
    await answerAsk(db, desk, k!.id, true); expect((await one(db, "select status from clinic.visits where id = $1", [v.id]))).toEqual({ status: "cancelled" });
    expect(await value(useTool(db, a, "check_request", { request_id: k!.id }))).toMatchObject({ status: "approved_and_done" }); await expect(answerAsk(db, desk, k!.id, true), "once").rejects.toThrow();
    const no = await value(useTool(db, a, "cross_out", { table: "charges", line_id: (await one<{ id: string }>(db, "select id from clinic.charges limit 1"))!.id, why: "آزمایش" })); await answerAsk(db, desk, String(no.request_id), false); expect(await value(useTool(db, a, "check_request", { request_id: no.request_id }))).toMatchObject({ status: "the_person_said_no" });
    const late = await value(useTool(db, a, "cross_out", { table: "charges", line_id: (await one<{ id: string }>(db, "select id from clinic.charges limit 1"))!.id, why: "دیر" })); await db.query("update clinic.agent_asks set at = now() - interval '2 days' where id = $1", [late.request_id]); await expect(answerAsk(db, desk, String(late.request_id), true)).rejects.toThrow();
    const mine = (await agentsOf(db, desk))[0]!; await endAgent(db, desk, mine.id); await expect(endAgent(db, desk, mine.id)).rejects.toThrow();
  });
  it("says of every tool what it is, in both languages, and asks a person where it must", () => {
    expect(new Set(tools.map((t) => t.name)).size).toBe(tools.length);
    for (const t of tools) { expect(t.name).toMatch(/^[a-z_]{3,40}$/); expect(t.about.length, t.name).toBeGreaterThan(20); expect(t.title).toMatch(/[آ-ی]/); expect(Boolean(t.say), `${t.name} shows what it will do`).toBe(t.kind === "ask"); }
    for (const n of ["cancel_visit", "reply_message", "start_campaign", "publish_article", "set_price", "cross_out", "write_plan", "add_note", "add_treatment", "set_online_booking"]) expect(tools.find((t) => t.name === n)!.kind, n).toBe("ask");
    expect(tools.filter((t) => t.area === "record" && t.kind === "write")).toEqual([]);
  });
  it("reads days and shapes strictly", () => {
    expect(dayIn("2026-12-29")).toBe("2026-12-29"); expect(dayIn("۱۴۰۵/۱۰/۰۸")).toBe("2026-12-29"); expect(() => dayIn("tomorrow")).toThrow("not clear"); expect(dayIn("", "2026-01-01")).toBe("2026-01-01");
    const s = { type: "object", properties: { a: { type: "integer", minimum: 1 }, b: { type: "string", enum: ["x"] } }, required: ["a"], additionalProperties: false } as const;
    expect(wrongWith(s, { a: 1, b: "x" })).toBeNull(); expect(wrongWith(s, {})).toContain("a is required"); expect(wrongWith(s, { a: 0 })).toContain("at least 1"); expect(wrongWith(s, { a: 1, b: "y" })).toContain("one of: x"); expect(wrongWith(s, { a: 1, c: 1 })).toContain("unknown field c"); expect(wrongWith(s, [])).toContain("object"); expect(wrongWith(s, { a: "1" })).toContain("number");
  });

  const server: Server = { name: "t", title: "ت", about: "about", shared: false, prompts: [{ name: "p", title: "پ", description: "d", text: "t" }], tools: [{ name: "x", title: "ایکس", about: "what", kind: "read", input: { type: "object", properties: {} } }], use: async () => ({ ok: true, value: { n: 1 } }) };
  const meta = { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "c", version: "1" }, "io.modelcontextprotocol/clientCapabilities": {} };
  const send = async (body: unknown, headers: Record<string, string> = {}) => { const r = await answer(new Request("https://x/mcp", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }), server), t = await r.text(); return { status: r.status, body: t ? (JSON.parse(t) as { result?: Record<string, unknown>; error?: { code: number; data?: unknown } }) : null }; };
  const modern = (method: string, params: object = {}, headers: Record<string, string> = {}) => send({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: meta } }, { "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": method, ...headers });
  it("speaks the new protocol, where every request stands alone", async () => {
    expect((await modern("server/discover")).body!.result).toMatchObject({ resultType: "complete", supportedVersions: expect.arrayContaining(["2026-07-28", "2025-11-25"]), cacheScope: "private" });
    expect((await modern("tools/list")).body!.result).toMatchObject({ resultType: "complete", ttlMs: 300_000, cacheScope: "private", tools: [{ name: "x", annotations: { readOnlyHint: true } }] });
    expect((await modern("tools/call", { name: "x", arguments: {} }, { "Mcp-Name": "x" })).body!.result).toMatchObject({ resultType: "complete", structuredContent: { n: 1 }, isError: false });
    expect((await modern("tools/call", { name: "x" }, { "Mcp-Name": `=?base64?${Buffer.from("x").toString("base64")}?=` })).status).toBe(200);
    for (const [h, n] of [[{ "Mcp-Name": "y" }, "name"], [{}, "missing"]] as const) { const r = await modern("tools/call", { name: "x" }, h as Record<string, string>); expect([r.status, r.body!.error!.code], n).toEqual([400, -32020]); }
    const r = await modern("tools/list", {}, { "Mcp-Method": "tools/call" }); expect([r.status, r.body!.error!.code]).toEqual([400, -32020]);
    const old = await send({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: { ...meta, "io.modelcontextprotocol/protocolVersion": "1900-01-01" } } }, { "MCP-Protocol-Version": "1900-01-01", "Mcp-Method": "tools/list" }); expect([old.status, old.body!.error!.code]).toEqual([400, -32022]); expect(old.body!.error!.data).toMatchObject({ requested: "1900-01-01" });
    const none = await modern("nothing/here"); expect([none.status, none.body!.error!.code]).toEqual([404, -32601]);
  });
  it("and the earlier ones, that open with a greeting", async () => {
    expect((await send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: {} } })).body!.result).toMatchObject({ protocolVersion: "2025-06-18", serverInfo: { name: "t" }, instructions: "about" });
    expect((await send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2099-01-01" } })).body!.result).toMatchObject({ protocolVersion: "2025-11-25" });
    expect((await send({ jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
    const l = (await send({ jsonrpc: "2.0", id: 2, method: "tools/list" }, { "MCP-Protocol-Version": "2025-06-18" })).body!.result!; expect(l).not.toHaveProperty("resultType"); expect((l.tools as unknown[]).length).toBe(1);
    expect((await send("{")).status).toBe(400); expect((await send([{ jsonrpc: "2.0", id: 1, method: "ping" }])).status).toBe(400); expect((await send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "zz" } })).body!.error!.code).toBe(-32602);
    for (const [o, y] of [["https://claude.ai", true], ["http://localhost:6274", true], [null, true], ["http://evil.example", false], ["null", false]] as const) expect(goodOrigin(o), String(o)).toBe(y);
  });
  it("lets a visitor's agent read the site, and book only when booking is open", async () => {
    const use = (n: string, x: unknown = {}) => useSiteTool(db, n, x, "v1", () => {});
    expect(await use("clinic")).toMatchObject({ ok: true, value: { online_booking_open: false } }); expect(await use("treatments", { slug: "filler" })).toMatchObject({ ok: true }); expect(await use("treatments", { slug: "zz" })).toMatchObject({ ok: false });
    expect(await use("request_visit", { office: "karaj", day: "2026-12-29", name: "مینا صدر", mobile: "09120000000" })).toMatchObject({ ok: false, why: expect.stringContaining("Phone the office") });
  });

  it("hides names and numbers before a sentence leaves, and asks which one when two fit", async () => {
    const m = await mask(db, desk, "برای سارا رستگار فردا ساعت ۵ کرج نوبت بگذار"); expect(m.text).toBe("برای [P1] فردا ساعت 5 کرج نوبت بگذار"); expect(m.people[0]!.id).toBe(sara);
    const n = await mask(db, desk, "برای گلناز طاهری ۰۹۱۲۱۲۳۴۵۶۷ شنبه ساعت ۴ نوبت بده"); expect(n.text).toBe("برای [W1] [W2] [M1] شنبه ساعت 4 نوبت بده"); expect(n.words.get("[M1]")).toBe("09121234567");
    expect((await mask(db, desk, "نوبت سارا را لغو کن")).unsure!.found.length).toBe(2); expect((await mask(db, desk, "نوبت سارا را لغو کن", sara)).text).toBe("نوبت [P1] را لغو کن");
    expect((await mask(db, desk, "پروین دادگر دو میلیون داد")).people, "someone of the other office is not known here").toEqual([]);
    await expect(planFor(db, desk, "هر چیزی"), "without a model it says so").rejects.toThrow("خاموش");
    const out = await runCommand(db, desk, "add_return", { patient_id: sara, office: "karaj", day: addDays(today(), 3), note: "زنگ" }); expect(out).toMatchObject({ go: `/clinic/patients/${sara}` });
    await expect(runCommand(db, desk, "set_price", {})).rejects.toThrow("نمی‌شود"); await expect(runCommand(db, desk, "add_return", {})).rejects.toThrow("کم است");
  });
});
