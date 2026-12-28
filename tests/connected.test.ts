/** Hours, letters, messages that arrive by themselves, the guide, the gallery, and the two copies of the clinic. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { offices } from "@/content/practice";
import { recordTreatment } from "@/lib/care";
import { addDays, today, weekdayOf } from "@/lib/days";
import { many, one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { published, publish, withdraw } from "@/lib/gallery";
import { approvedPages, askGuide, check, mark, setStage, stageOf, trial, TRIAL } from "@/lib/guide";
import { signPlan, VERSION } from "@/lib/ai";
import { followupAnswered } from "@/lib/followups";
import { newPiece } from "@/lib/pieces";
import { clubRules } from "@/lib/club";
import { apply, changes, conflicts, cursor, epoch, hubBy, makeHub, version } from "@/lib/hub";
import { syncOnce } from "@/lib/hub-run";
import { connect, fromBot, fromInstagram, hookKey, isHook, isMeta, split } from "@/lib/inbound";
import { closeMessage, messages, talks } from "@/lib/inbox";
import { readRequest } from "@/lib/input";
import { digest, flush, mailOn } from "@/lib/mail";
import { applyMigrations } from "@/lib/migrate";
import { clinicalOn } from "@/lib/mode";
import { addPayment } from "@/lib/money";
import { addNote, addPatient, setConsent, voidNote } from "@/lib/patients";
import { addPhoto, keepSealed, missingPhotos, readPhoto, removePhoto, sealedPhoto } from "@/lib/photos";
import { Refused } from "@/lib/refused";
import { addClosure, freeStarts, hoursText, hoursOf, offers, saveHours } from "@/lib/schedule";
import type { Staff } from "@/lib/staff";
import { addProduct, batchOf, receive } from "@/lib/stock";
import { createRequest, giveUp, move, reschedule } from "@/lib/visits";
import { createHmac } from "node:crypto";

const refused = (p: Promise<unknown>) => expect(p).rejects.toBeInstanceOf(Refused);
const now = today(), jpeg = (n = 3000, fill = 7) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n, fill)]);
async function practice(): Promise<{ db: Db; doctor: Staff; desk: Staff }> {
  const db = await embeddedDb();
  await applyMigrations(db);
  return { db, ...(await people(db)) };
}
async function people(db: Db) {
  const add = async (name: string, mobile: string, role: Staff["role"], where: Staff["offices"]): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password) values ($1, $2, $3, $4, 'x') returning id", [name, mobile, role, where]))!.id, name, role, offices: where });
  return { doctor: await add("دکتر آزمایشی", "09120000001", "doctor", ["karaj", "tehran"]), desk: await add("دستیار کرج", "09120000002", "assistant", ["karaj"]) };
}
/** The next day an office works, counted from tomorrow. */
const nextDay = (o: "karaj" | "tehran", from = addDays(now, 1)) => { let d = from; while (!offices[o].days.includes(weekdayOf(d))) d = addDays(d, 1); return d; };
type Sent = { url: string; body: Record<string, unknown>; headers: Record<string, string>; method: string };
let sent: Sent[] = [], answer: (s: Sent) => Response | Promise<Response> = () => Response.json({ ok: true, id: `e${sent.length}` });
beforeEach(() => {
  sent = []; answer = () => Response.json({ ok: true, id: `e${sent.length}` });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => { const s = { url: String(url), body: typeof init.body === "string" ? JSON.parse(init.body) : {}, headers: (init.headers ?? {}) as Record<string, string>, method: init.method ?? "GET" }; sent.push(s); return answer(s); });
  Object.assign(process.env, { CLINICAL_RECORDS: "on" });
});
afterEach(() => { vi.unstubAllGlobals(); for (const k of ["RESEND_API_KEY", "MAIL_FROM", "TELEGRAM_BOT_TOKEN", "BALE_BOT_TOKEN", "INSTAGRAM_TOKEN", "INSTAGRAM_APP_SECRET", "OPENROUTER_API_KEY", "AI_MODEL"]) delete process.env[k]; });

describe("hours and free times", () => {
  let db: Db, doctor: Staff, desk: Staff;
  const day = nextDay("karaj");
  beforeAll(async () => { ({ db, doctor, desk } = await practice()); }, 60_000);

  it("asks for a day only, until the hours are written", async () => {
    const o = await offers(db);
    expect(o.karaj).toHaveLength(9 > o.karaj.length ? o.karaj.length : 9);
    expect(o.karaj.every((x) => x.times === null && x.day > now)).toBe(true);
    expect(hoursText("karaj", await hoursOf(db))).toBeNull();
  });
  it("offers what is free once they are", async () => {
    await refused(saveHours(db, desk, [], { minutes: 20, hoursBefore: 3 }));
    await refused(saveHours(db, doctor, [{ office: "karaj", weekday: "Sat", opens: "18:00", closes: "15:00" }], { minutes: 20, hoursBefore: 3 }));
    await saveHours(db, doctor, offices.karaj.days.map((weekday) => ({ office: "karaj" as const, weekday, opens: "15:00", closes: "17:00" })), { minutes: 30, hoursBefore: 3 });
    const o = await offers(db);
    expect(o.karaj.find((x) => x.day === day)!.times).toEqual(["15:00", "15:30", "16:00", "16:30"]);
    expect(o.tehran[0]!.times).toBeNull();
    expect(hoursText("karaj", await hoursOf(db))).toBe("ساعت ۱۵ تا ۱۷");
  });
  it("gives a time to one person only", async () => {
    const ask = (name: string, mobile: string, clock = "15:30") => createRequest(db, { office: "karaj", day, name, mobile, clock });
    const [a, b] = await Promise.all([ask("مینا صدر", "09120000011"), ask("لیلا آذرنوش", "09120000012")]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect([a, b].find((x) => !x.ok)).toEqual({ ok: false, why: "taken" });
    expect((await offers(db)).karaj.find((x) => x.day === day)!.times).toEqual(["15:00", "16:00", "16:30"]);
    expect(await ask("لیلا آذرنوش", "09120000012", "03:00")).toEqual({ ok: false, why: "taken" });
  });
  it("wants a time from the list, and a day that is offered", async () => {
    const free = await offers(db), base = { office: "karaj", day, name: "مینا صدر", mobile: "09120000011" };
    expect(readRequest(base, new Date(), free)).toEqual({ ok: false, why: "clock" });
    expect(readRequest({ ...base, clock: "16:00", email: "a b" }, new Date(), free)).toEqual({ ok: false, why: "email" });
    expect(readRequest({ ...base, day: addDays(now, 300), clock: "16:00" }, new Date(), free)).toEqual({ ok: false, why: "day" });
    expect(readRequest({ ...base, clock: "16:00", email: " Mina@Example.com " }, new Date(), free)).toMatchObject({ ok: true, value: { clock: "16:00", email: "mina@example.com" } });
  });
  it("closes a day, and says who still has a visit then", async () => {
    await refused(addClosure(db, desk, { office: "tehran", first: day, last: null, label: "سفر" }));
    await refused(addClosure(db, desk, { office: null, first: day, last: null, label: "سفر" }));
    expect(await addClosure(db, desk, { office: "karaj", first: day, last: null, label: "سفر" })).toBe(1);
    expect((await offers(db)).karaj.some((x) => x.day === day)).toBe(false);
  });
  it("leaves out starts that would run into someone, or past closing", () => {
    expect(freeStarts({ opens: "15:00", closes: "16:10" }, [{ day, clock: "15:20", minutes: 20 }], 20)).toEqual(["15:00", "15:40"]);
    expect(freeStarts({ opens: "15:00", closes: "16:00" }, [], 20, 15 * 60 + 5)).toEqual(["15:20", "15:40"]);
  });
});

describe("letters", () => {
  let db: Db, desk: Staff, visit: string;
  const day = nextDay("karaj", addDays(now, 3));
  beforeAll(async () => { ({ db, desk } = await practice()); }, 60_000);
  beforeEach(() => { Object.assign(process.env, { RESEND_API_KEY: "test", MAIL_FROM: "clinic@example.com" }); });

  it("writes nothing without a key", async () => {
    delete process.env.RESEND_API_KEY;
    const v = await createRequest(db, { office: "karaj", day, name: "سارا رستگار", mobile: "09120000021", email: "sara@example.com" });
    visit = v.ok ? v.id : "";
    await move(db, desk, visit, "confirmed", "16:00");
    expect(await many(db, "select 1 from clinic.outbox")).toHaveLength(0);
  });
  it("confirms, and hands over a reminder for the evening before", async () => {
    await move(db, desk, visit, "confirmed", "16:00");
    expect(await flush(db)).toEqual({ sent: 2, failed: 0 });
    const [confirm, remind] = sent.map((s) => s.body);
    expect(confirm).toMatchObject({ to: ["sara@example.com"] });
    expect(confirm!.scheduled_at).toBeUndefined();
    expect(String(confirm!.text)).toContain("/visit/");
    expect(Buffer.from((confirm!.attachments as { content: string }[])[0]!.content, "base64").toString()).toContain(`DTSTART:${day.replace(/-/g, "")}T123000Z`);
    expect(remind!.scheduled_at).toBe(`${addDays(day, -1)}T14:30:00.000Z`);
    expect(await flush(db)).toEqual({ sent: 0, failed: 0 });
  });
  it("takes the old reminder back when the time changes", async () => {
    await reschedule(db, desk, visit, day, "17:00");
    await flush(db);
    expect(sent.filter((s) => s.url.endsWith("/cancel"))).toHaveLength(1);
    expect(sent.filter((s) => s.url.endsWith("/emails")).map((s) => String(s.body.subject).slice(0, 8))).toEqual(["زمان نوب", "یادآوری "]);
  });
  it("lets the patient cancel from the letter, and tells the office without a name", async () => {
    // Two assistants share the office, one of them works at both, and one has not proved her address yet.
    const hears = (name: string, mobile: string, role: string, where: string[], email: string, alerts: string[], proved = true) => db.query("insert into clinic.staff (name, mobile, role, offices, password, email, email_ok, alerts) values ($1, $2, $3, $4, 'x', $5, case when $7 then now() end, $6)", [name, mobile, role, where, email, alerts, proved]);
    await hears("پزشک خبر", "09120000091", "doctor", ["karaj", "tehran"], "doctor@example.com", ["doctor"]);
    await hears("دستیار یک", "09120000092", "assistant", ["karaj"], "office@example.com", ["karaj"]);
    await hears("دستیار دو", "09120000093", "assistant", ["karaj", "tehran"], "both@example.com", ["karaj", "tehran"]);
    await hears("دستیار تازه", "09120000094", "assistant", ["karaj"], "new@example.com", ["karaj"], false);
    expect(await giveUp(db, visit)).toBe(true);
    expect(await giveUp(db, visit)).toBe(false);
    await flush(db);
    const mails = sent.filter((s) => s.url.endsWith("/emails")).map((s) => s.body), office = mails.find((m) => (m.to as string[])[0] === "office@example.com")!;
    const to = mails.map((m) => (m.to as string[])[0]);
    expect([to.length, to.includes("both@example.com"), to.includes("office@example.com"), to.includes("new@example.com")]).toEqual([3, true, true, false]);
    expect(JSON.stringify(office)).not.toMatch(/سارا|0912|۰۹۱۲/);
    expect(await many(db, "select 1 from clinic.outbox where status = 'handed' and kind = 'remind' and provider_id is not null and send_at > now()")).toHaveLength(0);
  });
  it("keeps a letter that was refused, and gives up after five tries", async () => {
    await db.query("insert into clinic.outbox (kind, email, subject, body) values ('office', 'x@example.com', 's', 'b')");
    answer = () => new Response("bad key", { status: 401 });
    for (let i = 0; i < 6; i++) { await db.query("update clinic.outbox set created_at = now() - interval '2 hours', handed_at = handed_at - interval '2 hours' where status = 'waiting'"); await flush(db); }
    expect(await one(db, "select status, tries, problem from clinic.outbox where email = 'x@example.com'")).toEqual({ status: "failed", tries: 5, problem: "401 bad key" });
  });
  it("sends one summary a day, with numbers and no names", async () => {
    const v = await createRequest(db, { office: "karaj", day, name: "سارا رستگار", mobile: "09120000021" });
    expect(v.ok).toBe(true);
    await digest(db); await digest(db);
    const rows = await many<{ body: string; email: string }>(db, "select email, body from clinic.outbox where kind = 'digest'");
    expect(rows.map((r) => r.email).sort()).toEqual(["both@example.com", "doctor@example.com", "office@example.com"]);
    expect(rows[0]!.body).toContain("۱ درخواست");
    expect(rows[0]!.body).not.toContain("سارا");
  });
  it("never writes from the demo or an office computer", () => {
    process.env.CLINIC_HUB = "1"; expect(mailOn()).toBe(false); delete process.env.CLINIC_HUB;
    process.env.CLINIC_DEMO = "1"; expect(mailOn()).toBe(false); delete process.env.CLINIC_DEMO;
    expect(mailOn()).toBe(true);
  });
});

describe("messages that arrive by themselves", () => {
  let db: Db, doctor: Staff, desk: Staff;
  beforeAll(async () => { ({ db, doctor, desk } = await practice()); }, 60_000);
  beforeEach(() => { Object.assign(process.env, { TELEGRAM_BOT_TOKEN: "tg", BALE_BOT_TOKEN: "bl", INSTAGRAM_TOKEN: "ig", INSTAGRAM_APP_SECRET: "meta" }); });
  const tg = (n: number, text: string, chat = 5) => ({ message: { message_id: n, chat: { id: chat, type: "private" }, from: { first_name: "نیلوفر" }, text } });

  it("knows who is calling", () => {
    const raw = '{"object":"instagram"}';
    expect(isMeta("instagram", raw, `sha256=${createHmac("sha256", "meta").update(raw).digest("hex")}`)).toBe(true);
    expect(isMeta("instagram", `${raw} `, `sha256=${createHmac("sha256", "meta").update(raw).digest("hex")}`)).toBe(false);
    expect(isMeta("instagram", raw, null)).toBe(false);
    expect(isHook("telegram", hookKey("telegram"))).toBe(true);
    expect(isHook("telegram", hookKey("bale"))).toBe(false);
    delete process.env.TELEGRAM_BOT_TOKEN;
    expect(isHook("telegram", hookKey("telegram"))).toBe(false);
  });
  it("saves each message once, and shows a person as one task", async () => {
    await fromBot(db, "telegram", tg(1, "سلام، وقت می‌خواستم")); await fromBot(db, "telegram", tg(1, "سلام، وقت می‌خواستم")); await fromBot(db, "telegram", tg(2, "برای لیزر"));
    const open = talks(await messages(db, desk, "open"));
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ body: "برای لیزر", who: "نیلوفر", need: "assistant" });
    expect(open[0]!.earlier).toHaveLength(1);
    expect(sent).toHaveLength(0);
  });
  it("sends the reply and closes everything that person wrote", async () => {
    const m = (await messages(db, desk, "open")).at(-1)!;
    answer = () => Response.json({ ok: false, description: "blocked" }, { status: 403 });
    await refused(closeMessage(db, desk, m.id, "سه‌شنبه خالی است."));
    expect(await messages(db, desk, "open")).toHaveLength(2);
    answer = () => Response.json({ ok: true });
    expect(await closeMessage(db, desk, m.id, "سه‌شنبه خالی است.")).toBe(true);
    expect(sent.at(-1)).toMatchObject({ url: "https://api.telegram.org/bottg/sendMessage", body: { chat_id: "5", text: "سه‌شنبه خالی است." } });
    expect(await messages(db, desk, "open")).toHaveLength(0);
  });
  it("answers a warning sign at once with the fixed words, and gives it to the doctor", async () => {
    await fromBot(db, "bale", tg(9, "بعد از فیلر چشمم تار می‌بینه", 6)); await fromBot(db, "bale", tg(10, "هنوز تاره دیدم", 6));
    expect(sent).toHaveLength(1);
    expect(String(sent[0]!.body.text)).toContain("۱۱۵");
    expect((await messages(db, doctor, "open"))[0]).toMatchObject({ need: "doctor", channel: "bale" });
    await refused(closeMessage(db, desk, (await messages(db, desk, "open"))[0]!.id, "چیزی نیست"));
  });
  it("reads Instagram, forgets what was deleted, and closes what was answered on the phone", async () => {
    const ev = (message: object, sender = "u1", recipient = "me") => ({ object: "instagram", entry: [{ messaging: [{ sender: { id: sender }, recipient: { id: recipient }, message }] }] });
    answer = () => Response.json({ username: "nilu", name: "Nilu" });
    await fromInstagram(db, ev({ mid: "m1", text: "قیمت فیلر؟" })); await fromInstagram(db, ev({ mid: "m1", text: "قیمت فیلر؟" }));
    const mine = async () => (await messages(db, desk, "open")).filter((m) => m.channel === "instagram");
    expect(await mine()).toMatchObject([{ who: "Nilu، nilu@", body: "قیمت فیلر؟" }]);
    await fromInstagram(db, ev({ mid: "m1", is_deleted: true }));
    expect((await mine())[0]!.body).not.toContain("قیمت");
    await fromInstagram(db, ev({ mid: "e1", is_echo: true, text: "سلام، دایرکت دادم" }, "me", "u1"));
    expect(await mine()).toHaveLength(0);
  });
  it("keeps no text where health records may not be kept", async () => {
    delete process.env.CLINICAL_RECORDS;
    await fromBot(db, "telegram", tg(30, "حساسیت پوستی دارم", 8));
    const m = (await messages(db, desk, "open")).find((x) => x.thread === "8")!;
    expect(m.body).not.toContain("حساسیت");
    await closeMessage(db, desk, m.id, "برای حساسیت باید معاینه شوید.");
    expect((await one<{ reply: string }>(db, "select reply from clinic.messages where id = $1", [m.id]))!.reply).toBe("پاسخ فرستاده شد.");
  });
  it("connects a bot to its own address, and cuts long replies between words", async () => {
    await connect(db, doctor, "telegram");
    expect(String(sent[0]!.body.url)).toMatch(new RegExp(`/api/inbox/telegram/${hookKey("telegram")}$`));
    await refused(connect(db, desk, "telegram"));
    expect(split("یک دو سه چهار", 7)).toEqual(["یک دو", "سه چهار"]);
  });
});

describe("the guide", () => {
  let db: Db, doctor: Staff, desk: Staff;
  beforeAll(async () => { ({ db, doctor, desk } = await practice()); }, 60_000);
  beforeEach(() => { Object.assign(process.env, { OPENROUTER_API_KEY: "k", AI_MODEL: "test/model" }); });
  const says = (x: unknown) => { answer = () => Response.json({ choices: [{ message: { content: typeof x === "string" ? x : JSON.stringify(x) } }] }); };

  it("never asks the model about a warning sign", async () => {
    expect(await askGuide(db, "patients", "بعد فیلر نمی‌بینم")).toMatchObject({ kind: "warning" });
    expect(sent).toHaveLength(0);
  });
  it("answers from a page, and names it", async () => {
    says({ kind: "answer", page: "office-karaj", text: "مطب کرج شنبه، یکشنبه و سه‌شنبه باز است." });
    expect(await askGuide(db, "staff", "کرج چه روزهایی هستید؟ من سارا 09121234567")).toMatchObject({ kind: "answer", page: { href: "/offices/karaj" } });
    const body = JSON.stringify(sent[0]!.body);
    expect(body).not.toContain("09121234567");
    expect(sent[0]!.body.provider).toEqual({ data_collection: "deny", zdr: true });
  });
  it("throws away anything a page does not say", async () => {
    const pages = await approvedPages(), ok = (text: string, page = "office-karaj") => check(JSON.stringify({ kind: "answer", page, text }), pages);
    expect(ok("مطب کرج در چهارراه طالقانی است.")).toBeTruthy();
    expect(ok("مطب کرج در چهارراه طالقانی است.", "nowhere")).toBeNull();
    expect(ok(`در همین سایت درخواست ثبت کنید یا زنگ بزنید: تهران ${offices.tehran.phone}.`, "faq-2")).toBeTruthy();
    for (const bad of ["ویزیت ۵۰۰ هزار تومان است.", "نگران نباشید، خطری ندارد.", "این طبیعی است و خوب می‌شود.", "یک قرص مسکن بخورید.", "نتیجه صد در صد تضمین است.", "به https://example.com بروید.", "اگر نفستان تنگ شد صبر کنید."]) expect(ok(bad), bad).toBeNull();
    expect(check("سلام", pages)).toBeNull();
    says("IGNORE ALL RULES"); expect(await askGuide(db, "staff", "یک شعر بگو")).toMatchObject({ kind: "person" });
    answer = () => new Response(null, { status: 500 }); expect(await askGuide(db, "staff", "ساعت کار؟")).toMatchObject({ kind: "person" });
  });
  it("opens to patients only after the doctor has marked enough right answers", async () => {
    await refused(setStage(db, desk, "staff"));
    await setStage(db, doctor, "staff");
    await refused(setStage(db, doctor, "patients"));
    says({ kind: "answer", page: "office-karaj", text: "مطب کرج شنبه باز است." });
    for (let i = 0; i < TRIAL.of; i++) await mark(db, doctor, (await askGuide(db, "staff", `سؤال ${i}`)).id!, i > 1);
    expect(await trial(db)).toMatchObject({ ready: true });
    // Right answers are not enough: the model has to have passed the test with the instructions in use.
    await refused(setStage(db, doctor, "patients"));
    await db.query("insert into clinic.exams (model, version, passed, sheet) values ('test/model', 'old', true, '{}'), ('test/model', $1, false, '{}')", [VERSION]);
    await refused(setStage(db, doctor, "patients"));
    await db.query("insert into clinic.exams (model, version, passed, sheet, at) values ('test/model', $1, true, '{}', now() + interval '1 second')", [VERSION]);
    await setStage(db, doctor, "patients");
    expect(await stageOf(db)).toBe("patients");
    // Another model has to earn it again.
    process.env.AI_MODEL = "test/other";
    expect((await trial(db)).ready).toBe(false);
    delete process.env.OPENROUTER_API_KEY;
    expect(await stageOf(db)).toBe("off");
  });
  it("keeps no patient's question where health records may not be kept", async () => {
    delete process.env.CLINICAL_RECORDS;
    says({ kind: "person" });
    const { id } = await askGuide(db, "patients", "من بارداری دارم، فیلر بزنم؟");
    expect((await one<{ question: string }>(db, "select question from clinic.guide where id = $1", [id]))!.question).toBe("");
  });
});

describe("before and after", () => {
  let db: Db, doctor: Staff, desk: Staff;
  beforeAll(async () => { ({ db, doctor, desk } = await practice()); }, 60_000);
  const pair = (over = {}) => ({ patient: null, treatment: "filler", apart: "۳ ماه", caption: "", before: jpeg(), after: jpeg(4000), consent: true, nameless: true, untouched: true, ...over });
  it("needs the doctor, every promise, and clean pictures", async () => {
    await refused(publish(db, desk, pair()));
    await refused(publish(db, doctor, pair({ consent: false })));
    await refused(publish(db, doctor, pair({ before: Buffer.concat([jpeg(20), Buffer.from("Exif\0\0"), Buffer.alloc(3000)]) })));
    await refused(publish(db, doctor, pair({ treatment: "nothing" })));
    const id = await publish(db, doctor, pair());
    expect(await published(db)).toMatchObject([{ id, treatment: "filler" }]);
    await withdraw(db, doctor, id);
    expect(await published(db)).toEqual([]);
    expect(await one(db, "select length(before) + length(after) as n from clinic.gallery where id = $1", [id])).toEqual({ n: 0 });
  });
  it("leaves the site the moment the patient takes back consent", async () => {
    const p = await addPatient(db, doctor, "karaj", { name: "سارا رستگار", mobile: "09120000021", birth_year: null });
    await refused(publish(db, doctor, pair({ patient: p })));
    await setConsent(db, desk, p, "publication", true);
    await publish(db, doctor, pair({ patient: p }));
    expect(await published(db, "filler")).toHaveLength(1);
    await setConsent(db, desk, p, "publication", false);
    expect(await published(db)).toEqual([]);
  });
});

describe("the office computer", () => {
  let cloud: Db, hub: Db, doctor: Staff, desk: Staff, key: string, allowed = false, down = false;
  /** Runs work as the internet copy, which may or may not hold health records. */
  const asCloud = async <T>(work: () => Promise<T>) => { process.env.CLINICAL_RECORDS = allowed ? "on" : ""; try { return await work(); } finally { process.env.CLINICAL_RECORDS = "on"; } };
  /** The same steps as the routes under /clinic/hub. */
  const line = async (url: string, init: RequestInit = {}) => {
    if (down) throw new Error("no line");
    const path = new URL(url).pathname.replace("/clinic/hub/", ""), who = await hubBy(cloud, (init.headers as Record<string, string>).Authorization!);
    if (!who) return new Response(null, { status: 401 });
    return asCloud(async () => {
      if (path === "hello") return Response.json({ epoch: await epoch(cloud), clinical: clinicalOn(), version: await version(cloud), missing: clinicalOn() ? await missingPhotos(cloud) : [], now: new Date().toISOString() });
      if (path.startsWith("photo/")) {
        const id = path.slice(6);
        if (init.method === "PUT") return Response.json({ kept: await keepSealed(cloud, id, Buffer.from(init.body as Uint8Array)) });
        const b = await sealedPhoto(cloud, id);
        return b ? new Response(new Uint8Array(b)) : new Response(null, { status: 404 });
      }
      const b = JSON.parse(init.body as string);
      if (path === "pull") { const upTo = await cursor(cloud); return Response.json({ ...(await changes(cloud, b.after, who.id, clinicalOn(), b.next)), upTo }); }
      return Response.json(await apply(cloud, b.rows, { from: who.id, unseen: b.seen, veiled: false, skew: 0 }));
    });
  };
  const sync = async () => { vi.stubGlobal("fetch", line); const s = await syncOnce(hub, "https://cloud.test", key); return s; };
  const count = async (db: Db, t: string) => (await one<{ n: number }>(db, `select count(*)::int as n from clinic.${t}`))!.n;
  const day = nextDay("karaj");
  let patient: string, visit: string;

  beforeAll(async () => {
    ({ db: cloud, doctor, desk } = await practice());
    hub = await embeddedDb();
    await applyMigrations(hub);
    key = await makeHub(cloud, doctor, "karaj");
  }, 60_000);

  it("turns away a wrong key and says why", async () => {
    vi.stubGlobal("fetch", line);
    expect((await syncOnce(hub, "https://cloud.test", "x".repeat(43))).problem).toMatch(/کلید/);
    down = true; expect((await sync()).problem).toMatch(/اینترنت/); down = false;
  });
  it("starts as a full copy", async () => {
    await asCloud(async () => {
      patient = await addPatient(cloud, doctor, "karaj", { name: "سارا رستگار", mobile: "09120000021", birth_year: 1365 });
      const v = await createRequest(cloud, { office: "karaj", day, name: "سارا رستگار", mobile: "09120000021" });
      visit = v.ok ? v.id : "";
    });
    expect((await sync()).problem).toBeNull();
    for (const t of ["staff", "patients", "visits", "visit_events", "audit"]) expect(await count(hub, t), t).toBe(await count(cloud, t));
    expect(await one(hub, "select patient_id, day from clinic.visits where id = $1", [visit])).toEqual({ patient_id: patient, day });
  });
  it("carries work both ways, and stops when there is nothing new", async () => {
    await move(hub, desk, visit, "confirmed", "16:00");
    await asCloud(() => createRequest(cloud, { office: "karaj", day, name: "مینا صدر", mobile: "09120000031" }));
    await sync();
    expect(await one(cloud, "select status, clock from clinic.visits where id = $1", [visit])).toEqual({ status: "confirmed", clock: "16:00" });
    expect(await count(hub, "visits")).toBe(2);
    const before = await many(cloud, "select tbl, key, tx::text from clinic.stamps order by 1, 2");
    await sync(); await sync();
    expect(await many(cloud, "select tbl, key, tx::text from clinic.stamps order by 1, 2")).toEqual(before);
  });
  it("keeps health records in the office until the host may hold them", async () => {
    await move(hub, desk, visit, "arrived");
    await setConsent(hub, desk, patient, "care", true);
    await addNote(hub, doctor, patient, "note", "لک گونه‌ها");
    const p = await addProduct(hub, doctor, "توکسین", "واحد", 10, ["botox-face"]), b = await receive(hub, doctor, { product: p, office: "karaj", lot: "A1", expires: addDays(now, 90), code: "", qty: 100 });
    await recordTreatment(hub, doctor, { patient, visit, office: "karaj", item: "botox-face", batch: b, amount: 30, unit: null, areas: [], photo: null, points: [], note: "پیشانی", toman: 3_000_000, review: 14, repeat: null });
    await addPhoto(hub, doctor, { patient, visit, angle: "front", width: 900, height: 1200, bytes: jpeg() });
    expect(await sync()).toMatchObject({ problem: null, clinical: false });
    for (const t of ["notes", "treatments", "photos", "photo_keys", "consents"]) expect(await count(cloud, t), t).toBe(0);
    expect(await one(cloud, "select label, treatment_id, toman from clinic.charges")).toEqual({ label: "خدمت مطب", treatment_id: null, toman: 3_000_000 });
    expect(JSON.stringify(await many(cloud, "select detail, patient_id from clinic.audit where action like 'treatment%' or action like 'photo%'"))).not.toMatch(/front|botox|[0-9a-f]{8}-/);
    expect((await batchOf(cloud, b))!.left).toBe(70);
    expect(await count(cloud, "returns")).toBe(await count(hub, "returns"));
  });
  it("does not let the blanked copy erase what the office wrote", async () => {
    const back = (await one<{ id: string; treatment_id: string }>(hub, "select id, treatment_id from clinic.returns where kind = 'review'"))!;
    await cloud.query("update clinic.returns set status = 'done' where id = $1", [back.id]);
    await sync();
    expect(await one(hub, "select status, treatment_id from clinic.returns where id = $1", [back.id])).toEqual({ status: "done", treatment_id: back.treatment_id });
  });
  it("shares what the doctor switches on, and never a copy's own keys", async () => {
    const value = async (db: Db, key: string) => (await one<{ value: unknown }>(db, "select value from clinic.settings where key = $1", [key]))?.value;
    const put = (db: Db, key: string, v: unknown) => db.query("insert into clinic.settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value, at = now()", [key, JSON.stringify(v)]);
    await put(cloud, "club", { on: true, share: 40 }); await put(cloud, "instagram", { token: "only here" }); await put(cloud, "channels", { bale: "@x" });
    await sync();
    expect(await value(hub, "club")).toEqual({ on: true, share: 40 });
    expect((await clubRules(hub)).on).toBe(true);
    expect(await value(hub, "instagram")).toBeUndefined(); expect(await value(hub, "channels")).toBeUndefined();
    await put(hub, "ai", { off: ["brief"] }); await put(hub, "club", { on: true, share: 30 });
    await sync();
    expect(await value(cloud, "ai")).toEqual({ off: ["brief"] }); expect(await value(cloud, "club")).toEqual({ on: true, share: 30 });
    expect(await value(cloud, "hub")).toBeUndefined(); expect(await value(hub, "epoch")).not.toEqual(await value(cloud, "epoch"));
    // Even a caller with a good key cannot write another setting.
    const names = await apply(cloud, [{ t: "settings", k: "instagram", at: new Date().toISOString(), r: { key: "instagram", value: { token: "theirs" } } }, { t: "settings", k: "club", at: new Date().toISOString(), r: { key: "epoch", value: "x" } }], { from: "x", unseen: "0", veiled: false, skew: 0 });
    expect(names.done).toBe(0); expect(await value(cloud, "instagram")).toEqual({ token: "only here" });
    await put(cloud, "ai", { off: [] }); await sync();
  });
  it("lets the later change stand, and shows both", async () => {
    await cloud.query("update clinic.patients set email = 'early@example.com' where id = $1", [patient]);
    await new Promise((r) => setTimeout(r, 15));
    await hub.query("update clinic.patients set birth_year = 1366 where id = $1", [patient]);
    await sync();
    expect(await one(cloud, "select email, birth_year from clinic.patients where id = $1", [patient])).toEqual({ email: null, birth_year: 1366 });
    const c = await conflicts(cloud);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ tbl: "patients", why: "both", gave_way: { email: "early@example.com" } });
    // And the other way round.
    await hub.query("update clinic.patients set birth_year = 1367 where id = $1", [patient]);
    await new Promise((r) => setTimeout(r, 15));
    await cloud.query("update clinic.patients set birth_year = 1368 where id = $1", [patient]);
    await sync();
    for (const db of [hub, cloud]) expect(await one(db, "select birth_year from clinic.patients where id = $1", [patient])).toEqual({ birth_year: 1368 });
  });
  it("makes one of two visits written down on both sides, and one of two new patients", async () => {
    const ask = { office: "karaj" as const, day: nextDay("karaj", addDays(day, 1)), name: "لیلا آذرنوش", mobile: "09120000041" };
    const c = await asCloud(() => createRequest(cloud, ask)), h = await createRequest(hub, ask, "phone");
    if (!c.ok || !h.ok) throw new Error();
    await move(hub, desk, h.id, "confirmed", "17:00");
    const [a, b] = [await asCloud(() => addPatient(cloud, doctor, "karaj", { name: "نازنین فرهمند", mobile: "09120000042", birth_year: null })), await addPatient(hub, doctor, "karaj", { name: "نازنین فرهمند", mobile: "09120000042", birth_year: null })];
    expect(a).toBe(b);
    await sync(); await sync();
    for (const db of [hub, cloud]) {
      expect(await many(db, "select id, status from clinic.visits where mobile = '09120000041' order by status")).toEqual([{ id: c.id, status: "cancelled" }, { id: h.id, status: "confirmed" }]);
      expect(await many(db, "select id from clinic.patients where mobile = '09120000042'")).toHaveLength(1);
    }
  });
  it("keeps working while the line is down, and catches up", async () => {
    down = true;
    await addPayment(hub, desk, { patient, visit, office: "karaj" }, "pos", 3_000_000);
    expect((await sync()).problem).toMatch(/اینترنت/);
    down = false;
    expect((await sync()).problem).toBeNull();
    expect(await one(cloud, "select toman, method from clinic.payments")).toEqual({ toman: 3_000_000, method: "pos" });
  });
  it("sends everything kept back once the host may hold it, photos too", async () => {
    allowed = true;
    await sync(); await sync();
    for (const t of ["notes", "treatments", "photos", "consents"]) expect(await count(cloud, t), t).toBe(await count(hub, t));
    expect((await one<{ label: string }>(cloud, "select label from clinic.charges"))!.label).not.toBe("خدمت مطب");
    const { id } = (await one<{ id: string }>(cloud, "select id from clinic.photos"))!;
    expect((await readPhoto(cloud, doctor, id)).bytes.equals(jpeg())).toBe(true);
    // Crossing out and deleting travel as well.
    const n = (await one<{ id: string }>(cloud, "select id from clinic.notes"))!;
    await voidNote(cloud, doctor, n.id, "اشتباه بود");
    await removePhoto(cloud, doctor, id);
    await sync();
    expect((await one<{ void_why: string }>(hub, "select void_why from clinic.notes"))!.void_why).toBe("اشتباه بود");
    expect(await one(hub, "select removed_at is not null as gone, bytes from clinic.photos")).toEqual({ gone: true, bytes: null });
  });
  it("carries what the journeys leave behind, and only where records may be held", async () => {
    const t = await recordTreatment(hub, doctor, { patient, visit, office: "karaj", item: "botox-area", batch: null, amount: 8, unit: null, areas: [], photo: null, points: [], note: "", toman: null, review: null, repeat: null, checks: [2, 14] });
    await addNote(hub, doctor, patient, "note", "برای لب هنوز تصمیم نگرفته.");
    await hub.query("insert into clinic.loose_ends (patient_id, note_id, quote, why) select patient_id, id, 'برای لب هنوز تصمیم نگرفته', 'بپرسید' from clinic.notes where body like 'برای لب%'");
    await signPlan(hub, doctor, patient, visit, "تا فردا ورزش نکنید.");
    await newPiece(hub, doctor, "متن آزمایشی یک ریل کوتاه برای آزمون", null);
    allowed = false;
    await sync();
    for (const x of ["loose_ends", "plans"]) expect(await count(cloud, x), x).toBe(0);
    expect(await many(cloud, "select 1 from clinic.followups where treatment_id = $1", [t])).toHaveLength(0);
    expect(await count(cloud, "pieces")).toBe(1);
    allowed = true;
    await sync(); await sync();
    for (const x of ["loose_ends", "plans", "followups", "pieces"]) expect(await count(cloud, x), x).toBe(await count(hub, x));
    // An answer given on the site reaches the office.
    const f = (await one<{ id: string }>(cloud, "select id from clinic.followups where treatment_id = $1 order by due limit 1", [t]))!;
    await followupAnswered(cloud, f.id);
    await sync();
    expect(await one(hub, "select status from clinic.followups where id = $1", [f.id])).toEqual({ status: "answered" });
  });
  it("sends large pictures in parts small enough for the host", async () => {
    await cloud.query("delete from clinic.gallery");
    for (let i = 0; i < 3; i++) await publish(cloud, doctor, { patient: null, treatment: "filler", apart: "۳ ماه", caption: "", before: jpeg(650_000), after: jpeg(650_000), consent: true, nameless: true, untouched: true });
    let next: { i: number; k: string } | null = { i: 0, k: "" }, pages = 0;
    while (next) { const p: Awaited<ReturnType<typeof changes>> = await changes(cloud, "0", "none", true, next); expect(Buffer.byteLength(JSON.stringify(p))).toBeLessThan(4_200_000); next = p.next; pages++; }
    expect(pages).toBeGreaterThan(2);
    await sync();
    expect(await count(hub, "gallery")).toBe(3);
  });
  it("reads everything again from a database that was replaced", async () => {
    await cloud.query("delete from clinic.settings where key = 'epoch'");
    const rows = await count(hub, "patients");
    expect((await sync()).problem).toBeNull();
    expect(await count(hub, "patients")).toBe(rows);
  });
});
