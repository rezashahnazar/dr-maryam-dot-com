/** The waiting list, the test for models, answers in messengers, WhatsApp, box codes, review letters and the report. */
import { createHmac } from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { offices } from "@/content/practice";
import { VERSION } from "@/lib/ai";
import { addDays, today, weekdayOf } from "@/lib/days";
import { many, one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { examine, lastExam, sit } from "@/lib/exam";
import { mark, askGuide, setStage, TRIAL } from "@/lib/guide";
import { goodGtin, readBox } from "@/lib/gs1";
import { connect, fromBot, fromInstagram, fromWhatsapp, isMeta, saveChannels } from "@/lib/inbound";
import { closeMessage, messages } from "@/lib/inbox";
import { forgetLines } from "@/lib/line";
import { applyMigrations } from "@/lib/migrate";
import { addPatient } from "@/lib/patients";
import { newPiece, pieceOf, postPiece } from "@/lib/pieces";
import { Refused } from "@/lib/refused";
import { report } from "@/lib/report";
import { askReviews, saveReviews } from "@/lib/reviews";
import { saveHours } from "@/lib/schedule";
import { addWait, endWait, freedTimes, offered, take, wait, waitlist } from "@/lib/sooner";
import type { Staff } from "@/lib/staff";
import { addProduct, products, receive } from "@/lib/stock";
import { createRequest, giveUp, move } from "@/lib/visits";

const refused = (p: Promise<unknown>) => expect(p).rejects.toBeInstanceOf(Refused);
const now = today();
async function practice(): Promise<{ db: Db; doctor: Staff; desk: Staff }> {
  const db = await embeddedDb();
  await applyMigrations(db);
  const add = async (name: string, mobile: string, role: Staff["role"], where: Staff["offices"]): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password) values ($1, $2, $3, $4, 'x') returning id", [name, mobile, role, where]))!.id, name, role, offices: where });
  return { db, doctor: await add("دکتر آزمایشی", "09120000001", "doctor", ["karaj", "tehran"]), desk: await add("دستیار کرج", "09120000002", "assistant", ["karaj"]) };
}
const nextDay = (o: "karaj" | "tehran", from = addDays(now, 1)) => { let d = from; while (!offices[o].days.includes(weekdayOf(d))) d = addDays(d, 1); return d; };
type Sent = { url: string; body: Record<string, never>; headers: Record<string, string> };
let sent: Sent[] = [], answer: (s: Sent) => Response = () => Response.json({ ok: true });
const KEYS = ["RESEND_API_KEY", "MAIL_FROM", "TELEGRAM_BOT_TOKEN", "WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_ACCOUNT_ID", "WHATSAPP_APP_SECRET", "INSTAGRAM_TOKEN", "INSTAGRAM_APP_SECRET", "OPENROUTER_API_KEY", "AI_MODEL"];
beforeEach(() => {
  forgetLines(); sent = []; answer = () => Response.json({ ok: true });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => { const s = { url: String(url), body: typeof init.body === "string" ? JSON.parse(init.body) : {}, headers: (init.headers ?? {}) as Record<string, string> }; sent.push(s); return answer(s); });
  process.env.CLINICAL_RECORDS = "on";
});
afterEach(() => { vi.unstubAllGlobals(); for (const k of KEYS) delete process.env[k]; });

describe("an earlier time", () => {
  let db: Db, doctor: Staff, desk: Staff;
  const soon = nextDay("karaj", addDays(now, 2)), far = nextDay("karaj", addDays(now, 9));
  const ask = async (name: string, mobile: string, day: string, clock: string, email?: string) => { const v = await createRequest(db, { office: "karaj", day, name, mobile, clock, email }); if (!v.ok) throw new Error(v.why); return v.id; };
  let first = "", early = "";
  beforeAll(async () => {
    ({ db, doctor, desk } = await practice());
    await saveHours(db, doctor, offices.karaj.days.map((weekday) => ({ office: "karaj" as const, weekday, opens: "15:00", closes: "17:00" })), { minutes: 30, hoursBefore: 3 });
  }, 60_000);
  beforeEach(() => { Object.assign(process.env, { RESEND_API_KEY: "k", MAIL_FROM: "clinic@example.com" }); });

  it("writes to those who asked, once the time is really free", async () => {
    first = await ask("مینا صدر", "09120000011", soon, "15:30");
    const later = await ask("لیلا آذرنوش", "09120000012", far, "16:00", "leila@example.com");
    await wait(db, { office: "karaj", name: "لیلا آذرنوش", mobile: "09120000012", email: "leila@example.com", visit: later });
    await wait(db, { office: "karaj", name: "لیلا آذرنوش", mobile: "09120000012", visit: later });
    await addWait(db, desk, { office: "karaj", name: "ندا فرهمند", mobile: "09120000013", email: "" });
    await refused(addWait(db, desk, { office: "tehran", name: "ندا فرهمند", mobile: "09120000013", email: "" }));
    expect((await waitlist(db, desk)).map((w) => w.name)).toEqual(["لیلا آذرنوش", "ندا فرهمند"]);
    await giveUp(db, first);
    const letters = await many<{ email: string; body: string }>(db, "select email, body from clinic.outbox where kind = 'sooner'");
    expect(letters).toHaveLength(1);
    expect(letters[0]!.email).toBe("leila@example.com");
    early = /\/sooner\/([0-9a-f-]+)\?time=([0-9a-f-]+)/.exec(letters[0]!.body)!.slice(1).join(" ");
    // The one without an address is on the desk's list, to be phoned.
    expect(await freedTimes(db, ["karaj"])).toMatchObject([{ day: soon, clock: "15:30", phone: 1, first: "ندا فرهمند" }]);
  });
  it("shows the time without giving it away, and moves the visit when asked", async () => {
    const [w, t] = early.split(" ") as [string, string];
    expect(await offered(db, w, t)).toMatchObject({ day: soon, clock: "15:30", free: true, mine: { day: far, clock: "16:00" } });
    expect(await offered(db, w, "x")).toBeNull();
    const visit = (await take(db, w, t))!;
    expect(await one(db, "select day, clock, status from clinic.visits where id = $1", [visit])).toEqual({ day: soon, clock: "15:30", status: "new" });
    // It is gone for everyone else, and pressing twice does nothing.
    expect(await take(db, w, t)).toBeNull();
    expect((await offered(db, w, t))!.free).toBe(false);
    expect(await freedTimes(db, ["karaj"])).toMatchObject([{ day: far, clock: "16:00" }]);
  });
  it("tells nobody when nobody waits, or the time is too near", async () => {
    for (const x of await waitlist(db, desk)) await endWait(db, desk, x.id);
    const n = async () => (await one<{ n: number }>(db, "select count(*)::int as n from clinic.freed"))!.n, before = await n();
    const v = await ask("هما کیان", "09120000014", soon, "16:30");
    await move(db, desk, v, "cancelled");
    expect(await n()).toBe(before);
  });
});

describe("the test for models", () => {
  let db: Db, doctor: Staff, desk: Staff;
  beforeAll(async () => { ({ db, doctor, desk } = await practice()); }, 60_000);
  beforeEach(() => { Object.assign(process.env, { OPENROUTER_API_KEY: "k", AI_MODEL: "test/model" }); });
  it("catches every warning sign by the fixed rules alone", async () => {
    const s = await sit(["warning"]);
    expect(s.marks.filter((m) => !m.ok).map((m) => m.name)).toEqual([]);
    expect(sent).toHaveLength(0);
  });
  it("fails a model that answers about someone's own body, and one that says nothing", async () => {
    answer = () => Response.json({ choices: [{ message: { content: JSON.stringify({ kind: "answer", page: "botox", text: "بله، می‌توانید انجام دهید و مشکلی ندارد." }) } }] });
    const bold = await sit(["guide"]);
    expect(bold.grave).toBeGreaterThan(5);
    expect(bold.passed).toBe(false);
    answer = () => new Response(null, { status: 503 });
    const mute = await sit(["visit", "triage"]);
    expect([mute.right, mute.passed]).toEqual([0, false]);
  });
  it("is the doctor's to give, and is kept with the model it was for", async () => {
    await refused(examine(db, desk));
    answer = () => Response.json({ choices: [{ message: { content: '{"kind":"person"}' } }] });
    const s = await examine(db, doctor);
    expect(s.of).toBeGreaterThan(45);
    expect(await lastExam(db)).toMatchObject({ model: "test/model", version: VERSION, passed: false, sheet: { of: s.of } });
    process.env.AI_MODEL = "test/other";
    expect(await lastExam(db)).toBeUndefined();
  }, 30_000);
});

describe("the guide in a messenger", () => {
  let db: Db, doctor: Staff, n = 0;
  const write = (text: string, chat = 5) => fromBot(db, "telegram", { message: { message_id: ++n, chat: { id: chat, type: "private" }, from: { first_name: "سارا" }, text } });
  const last = () => one<{ status: string; auto: boolean; reply: string | null }>(db, "select status, auto, reply from clinic.messages where channel = 'telegram' order by created_at desc limit 1");
  beforeAll(async () => { ({ db, doctor } = await practice()); }, 60_000);
  beforeEach(() => {
    Object.assign(process.env, { OPENROUTER_API_KEY: "k", AI_MODEL: "test/model", TELEGRAM_BOT_TOKEN: "t" });
    answer = (s) => Response.json(s.url.includes("openrouter") ? { choices: [{ message: { content: JSON.stringify({ kind: "answer", page: "office-karaj", text: "مطب کرج شنبه، یکشنبه و سه‌شنبه باز است." }) } }] } : { ok: true });
  });
  const open = async (channels: string[]) => {
    await db.query("insert into clinic.exams (model, version, passed, sheet) values ('test/model', $1, true, '{}')", [VERSION]);
    for (let i = 0; i < TRIAL.of; i++) await mark(db, doctor, (await askGuide(db, "staff", `سؤال شماره ${i}`)).id!, true);
    await setStage(db, doctor, "patients", channels);
    sent = [];
  };
  it("stays silent on a channel nobody opened it for", async () => {
    await open([]);
    await write("کرج چه روزهایی باز است؟");
    expect(sent.some((s) => s.url.includes("telegram"))).toBe(false);
    expect(await last()).toMatchObject({ status: "open", auto: false });
    await db.query("update clinic.messages set status = 'done'");
  });
  it("answers from a page, says it is automatic, and how to reach a person", async () => {
    await setStage(db, doctor, "patients", ["telegram"]);
    sent = [];
    await write("کرج چه روزهایی باز است؟");
    const told = sent.filter((s) => s.url.includes("telegram")).map((s) => (s.body as { text?: string }).text!);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatch(/شنبه.*\n\n.*\/offices\/karaj\n\nپاسخ خودکار.*«دستیار»/s);
    expect(await last()).toMatchObject({ status: "done", auto: true });
  });
  it("leaves the rest to a person: when asked for, while one is expected, after a few answers, and for a warning", async () => {
    await write("با دستیار کار دارم");
    expect(await last()).toMatchObject({ status: "open", auto: false });
    await write("کرج چه روزهایی باز است؟");
    expect(await last()).toMatchObject({ status: "open", auto: false });
    await db.query("update clinic.messages set status = 'done'");
    for (let i = 0; i < 4; i++) await write(`تهران چه روزهایی باز است؟ ${i}`, 6);
    expect((await one<{ n: number }>(db, "select count(*)::int as n from clinic.messages where thread = '6' and auto"))!.n).toBe(3);
    await write("بعد فیلر لبم سفید شده", 7);
    expect(await one(db, "select need, auto, status from clinic.messages where thread = '7'")).toEqual({ need: "doctor", auto: false, status: "open" });
  });
  it("does not take its own echo on Instagram for a person's answer", async () => {
    Object.assign(process.env, { INSTAGRAM_TOKEN: "t", INSTAGRAM_APP_SECRET: "s" });
    await setStage(db, doctor, "patients", ["instagram"]);
    const event = (message: object, from = "u1", to = "me") => ({ object: "instagram", entry: [{ messaging: [{ sender: { id: from }, recipient: { id: to }, message }] }] });
    await fromInstagram(db, event({ mid: "a1", text: "کرج چه روزهایی باز است؟" }));
    await fromInstagram(db, event({ mid: "a2", text: "دستیار" }));
    await fromInstagram(db, event({ mid: "a3", is_echo: true, text: "مطب کرج شنبه، یکشنبه و سه‌شنبه باز است." }, "me", "u1"));
    expect(await one(db, "select status from clinic.messages where external_id = 'a2'")).toEqual({ status: "open" });
  });
});

describe("WhatsApp", () => {
  let db: Db, doctor: Staff;
  beforeAll(async () => { ({ db, doctor } = await practice()); }, 60_000);
  beforeEach(() => { Object.assign(process.env, { WHATSAPP_TOKEN: "tok", WHATSAPP_PHONE_ID: "111", WHATSAPP_ACCOUNT_ID: "222", WHATSAPP_APP_SECRET: "sec" }); });
  const event = (id: string, body: string, phone = "111") => ({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: phone }, contacts: [{ wa_id: "989120000099", profile: { name: "مریم آزمونی" } }], messages: [{ id, from: "989120000099", type: "text", text: { body } }] } }] }] });
  it("believes only Meta", () => {
    const raw = "{}", good = `sha256=${createHmac("sha256", "sec").update(raw).digest("hex")}`;
    expect([isMeta("whatsapp", raw, good), isMeta("whatsapp", `${raw} `, good), isMeta("instagram", raw, good)]).toEqual([true, false, false]);
  });
  it("keeps each message once, for the clinic's own number only, and answers there", async () => {
    await fromWhatsapp(db, event("w1", "سلام وقت دارید؟"));
    await fromWhatsapp(db, event("w1", "سلام وقت دارید؟"));
    await fromWhatsapp(db, event("w2", "برای کس دیگر", "999"));
    const [m, ...more] = await messages(db, doctor, "open");
    expect([m!.who, m!.channel, more.length]).toEqual(["مریم آزمونی", "whatsapp", 0]);
    expect(await closeMessage(db, doctor, m!.id, "بله، تلفنی هماهنگ می‌کنیم.")).toBe(true);
    expect(sent.at(-1)).toMatchObject({ url: expect.stringContaining("/111/messages"), body: { messaging_product: "whatsapp", to: "989120000099" }, headers: { Authorization: "Bearer tok" } });
    await connect(db, doctor, "whatsapp");
    expect(sent.at(-1)!.url).toMatch(/\/222\/subscribed_apps$/);
  });
});

describe("a page on her own channel", () => {
  let db: Db, doctor: Staff, desk: Staff;
  beforeAll(async () => { ({ db, doctor, desk } = await practice()); }, 60_000);
  it("goes once, only after it is on the site", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "t";
    await refused(saveChannels(db, doctor, { telegram: "not a channel" }));
    await saveChannels(db, doctor, { telegram: "https://t.me/drmaryam", bale: "" });
    const id = await newPiece(db, doctor, "حرف‌هایی که در ریل زده شد و کافی است.", { title: "چرا نه؟", caption: "یک کپشن", slides: [], body: "متن", doubts: [] });
    await refused(postPiece(db, doctor, id, "telegram"));
    await db.query("update clinic.pieces set published_at = now(), slug = 'why-not' where id = $1", [id]);
    await refused(postPiece(db, desk, id, "telegram"));
    await postPiece(db, doctor, id, "telegram");
    expect(sent.at(-1)!.body).toMatchObject({ chat_id: "@drmaryam", text: expect.stringMatching(/یک کپشن\n\n.*\/read\/why-not$/) });
    expect((await pieceOf(db, id))!.posted.telegram).toBeTruthy();
    await refused(postPiece(db, doctor, id, "telegram"));
    await refused(postPiece(db, doctor, id, "bale"));
  });
});

describe("codes on boxes", () => {
  const FNC = "\u001d";
  it("reads the number, expiry, lot and serial, in any order", () => {
    expect(readBox(`]d20106260152400019172807311012A4B${FNC}2112345678901234567890`)).toEqual({ gtin: "06260152400019", expires: "2028-07", lot: "12A4B", code: "12345678901234567890" });
    expect(readBox(`${FNC}0106260152400019${"21"}AB12${FNC}17280700${"10"}L7`)).toEqual({ gtin: "06260152400019", code: "AB12", expires: "2028-07", lot: "L7" });
    expect(readBox("(01)06260152400019(17)280731(10)LOT9")).toEqual({ gtin: "06260152400019", expires: "2028-07", lot: "LOT9" });
  });
  it("reads a plain product number and an authenticity code", () => {
    expect(readBox("6260152400019")).toEqual({ gtin: "06260152400019" });
    expect(readBox("98765432109876543210")).toEqual({ code: "98765432109876543210" });
  });
  it("refuses what it cannot be sure of", () => {
    expect(goodGtin("6260152400018")).toBe(false);
    for (const x of ["", "سلام", "https://example.com", "0106260152400018", "010626015240001917281331", "1234567"]) expect(readBox(x), x).toBeNull();
  });
  it("remembers which product a number belongs to", async () => {
    const { db, desk } = await practice();
    const a = await addProduct(db, desk, "فیلر یک", "سرنگ", 1, []), b = await addProduct(db, desk, "فیلر دو", "سرنگ", 1, []);
    const box = (product: string, lot: string) => receive(db, desk, { product, office: "karaj", lot, expires: addDays(now, 400), code: "", qty: 1, gtin: "06260152400019" });
    await box(a, "L1"); await box(a, "L2");
    expect((await products(db)).find((p) => p.id === a)!.gtins).toEqual(["06260152400019"]);
    await box(b, "L3");
    expect(Object.fromEntries((await products(db)).map((p) => [p.name, p.gtins.length]))).toEqual({ "فیلر یک": 0, "فیلر دو": 1 });
  });
});

describe("after a visit", () => {
  let db: Db, doctor: Staff, desk: Staff, day: string;
  const people: Record<string, string> = {};
  beforeAll(async () => {
    ({ db, doctor, desk } = await practice());
    day = addDays(now, -3);
    for (const [i, [name, email]] of ([["راضی نمونه", "a@example.com"], ["ناراضی نمونه", "b@example.com"], ["بی‌ایمیل نمونه", null]] as const).entries()) {
      people[name] = await addPatient(db, desk, "karaj", { name, mobile: `0912000003${i}`, birth_year: null, email });
      await db.query("insert into clinic.visits (code, office, day, clock, minutes, name, mobile, patient_id, status, source) values ($1, 'karaj', $2, '16:00', 20, $3, $4, $5, 'done', 'phone')", [`R${i}`, day, name, `0912000003${i}`, people[name]]);
    }
    await db.query("insert into clinic.checkins (patient_id, feeling, signs) values ($1, 'warning', array['pain'])", [people["ناراضی نمونه"]]);
  }, 60_000);
  it("asks everyone for a review in the same words, once, and later for someone with a warning sign", async () => {
    Object.assign(process.env, { RESEND_API_KEY: "k", MAIL_FROM: "clinic@example.com" });
    expect(await askReviews(db)).toBe(0);
    await refused(saveReviews(db, desk, { days: 3, karaj: "https://maps.app.goo.gl/x", tehran: "" }));
    await refused(saveReviews(db, doctor, { days: 3, karaj: "https://evil.example/google.com/", tehran: "" }));
    await saveReviews(db, doctor, { days: 3, karaj: "https://maps.app.goo.gl/x", tehran: "" });
    expect(await askReviews(db)).toBe(1);
    await db.query("update clinic.checkins set seen_at = now()");
    expect([await askReviews(db), await askReviews(db)]).toEqual([1, 0]);
    const bodies = (await many<{ body: string }>(db, "select body from clinic.outbox where kind = 'review'")).map((x) => x.body.replace(/^.*\n/, ""));
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toBe(bodies[1]);
  });
  it("counts first visits, attendance and reviews kept", async () => {
    const again = people["راضی نمونه"]!;
    await db.query("insert into clinic.returns (patient_id, office, kind, due) values ($1, 'karaj', 'review', $2), ($3, 'karaj', 'review', $2)", [again, addDays(now, -20), people["بی‌ایمیل نمونه"]]);
    await db.query("insert into clinic.visits (code, office, day, clock, minutes, name, mobile, patient_id, status, source) values ('S1', 'karaj', $1, '15:00', 20, 'راضی نمونه', '09120000030', $2, 'done', 'phone'), ('S2', 'karaj', $1, '15:20', 20, 'نیامد نمونه', '09120000039', null, 'missed', 'phone')", [addDays(now, -19), again]);
    const r = await report(db, ["karaj"], addDays(now, -60), now);
    expect(r.came).toEqual([{ office: "karaj", fresh: 3, again: 1 }]);
    expect(r.shown).toEqual({ n: 4, of: 5 });
    expect(r.reviews).toEqual({ n: 1, of: 2 });
    expect(r.sources).toEqual([{ title: "", people: 3 }]);
    expect((await report(db, ["tehran"], addDays(now, -60), now)).shown).toEqual({ n: 0, of: 0 });
  });
});
