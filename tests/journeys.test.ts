/** The AI-assisted journeys. The model here is a small server that says whatever a test needs, good or bad. */
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { closeLoose, draftPiece, draftPlan, draftReply, fillVisit, findOpen, looseOf, looseOn, may, planOf, readAhead, readHint, readOpen, readPiece, readVisit, readyBrief, setSwitches, signPlan, sortMessage, switchedOff, tally } from "@/lib/ai";
import { attention, placeNow } from "@/lib/attention";
import { recordTreatment, voidTreatment, type NewTreatment } from "@/lib/care";
import { addDays, today } from "@/lib/days";
import { many, one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { followupAnswered, followupHolder, heard, readDays, sendFollowups, unanswered } from "@/lib/followups";
import { addMessage } from "@/lib/inbox";
import { applyMigrations } from "@/lib/migrate";
import { transcribe } from "@/lib/model";
import { addNote, addPatient, setConsent } from "@/lib/patients";
import { newPiece, pieceOf, publishPiece, savePiece } from "@/lib/pieces";
import { Refused } from "@/lib/refused";
import { REEL_SAID, VISIT_SAID } from "@/lib/samples";
import { numbersSaid, saidDays, saidNumber, traces } from "@/lib/spoken";
import { type Staff } from "@/lib/staff";

const refused = (p: Promise<unknown>) => expect(p).rejects.toBeInstanceOf(Refused);
const now = today(), json = (o: unknown) => JSON.stringify(o);

describe("numbers as they are said", () => {
  it("hears words, digits and halves", () => {
    expect(numbersSaid("بیست و چهار واحد زدم و دو و نیم سی‌سی، ۱۲ واحد هم").map((x) => x.n)).toEqual([24, 2.5, 12]);
    expect(saidNumber("پیشانی دوازده واحد", 12)).toBe(true);
    expect(saidNumber("پیشانی دوازده واحد", 14)).toBe(false);
  });
  it("hears spans of days", () => {
    expect(saidDays("دو هفته‌ی دیگر", 14)).toBe(true);
    expect(saidDays("چهار ماه بعد", 120)).toBe(true);
    expect(saidDays("چهار ماه بعد", 90)).toBe(false);
  });
  it("shows which of her words became a value", () => {
    const at = traces(VISIT_SAID, { name: "بوتاکس صورت یا نفرتی‌تی", areas: [{ area: "پیشانی", amount: 12 }, { area: "خط اخم", amount: 14 }, { area: "دور چشم", amount: 8 }], review: 14, repeat: 120 });
    expect(at.map((t) => [t.key, VISIT_SAID.slice(t.from, t.to)])).toEqual([["item", "بوتاکس صورت"], ["a:پیشانی", "پیشانی دوازده واحد"], ["a:خط اخم", "خط اخم چهارده واحد"], ["a:دور چشم", "دور چشم هشت واحد"], ["review", "دو هفته‌ی"], ["repeat", "چهار ماه"]]);
    // Letters and digits typed another way, and an amount before its place.
    const other = "۱۲ واحد پيشاني، نیم سی‌سی لب";
    expect(traces(other, { name: null, areas: [{ area: "پیشانی", amount: 12 }, { area: "لب", amount: 0.5 }], review: null, repeat: 90 }).map((t) => other.slice(t.from, t.to))).toEqual(["۱۲ واحد پيشاني", "نیم سی‌سی لب"]);
    expect(traces("", { name: "بوتاکس", areas: [], review: 14, repeat: null })).toEqual([]);
  });
  it("reads the days for asking", () => expect(readDays("14, 2, 2, 900, 0")).toEqual([2, 14]));
});

describe("what a model says is checked against its source", () => {
  it("keeps from a visit only what was said", () => {
    const good = readVisit(json({ note: "برنامه: بررسی.", item: "botox-face", amount: 34, areas: [{ area: "پیشانی", amount: 12 }, { area: "خط اخم", amount: 14 }, { area: "دور چشم", amount: 8 }], review: 14, repeat: 120, warning: null }), VISIT_SAID)!;
    expect(good).toMatchObject({ item: "botox-face", amount: 34, review: 14, repeat: 120, missed: [] });
    const bad = readVisit(json({ note: "پیشانی ۲۰ واحد.", item: "not-a-real-item", amount: 50, areas: [{ area: "پیشانی", amount: 20 }, { area: "زانو", amount: 12 }], review: 10, repeat: 200 }), VISIT_SAID)!;
    expect(bad).toMatchObject({ item: null, amount: null, areas: [{ area: "پیشانی", amount: null }], review: null, repeat: null });
    expect(bad.note).toBe(VISIT_SAID);
    expect(bad.missed).toHaveLength(5);
    expect(readVisit("متأسفم", VISIT_SAID)).toBeNull();
  });
  it("accepts an old note's words only letter for letter", () => {
    const lines = [{ ref: "n1", day: now, text: "یادداشت: برای لب هنوز تصمیم نگرفته. ضدآفتاب می‌زند.", note: "x" }, { ref: "t1", day: now, text: "درمان: بوتاکس" }];
    expect(readOpen(json({ items: [{ from: "n1", quote: "برای لب هنوز تصمیم نگرفته", why: "امروز بپرسید." }] }), lines)).toHaveLength(1);
    for (const x of [{ from: "n1", quote: "برای لب تصمیم گرفته است", why: "امروز بپرسید." }, { from: "t1", quote: "درمان: بوتاکس", why: "امروز بپرسید." }, { from: "n9", quote: "ضدآفتاب می‌زند", why: "امروز بپرسید." }]) expect(readOpen(json({ items: [x] }), lines)).toHaveLength(0);
  });
  it("drops an answer that advises, promises or invents", () => {
    const m = "سلام، برای لک وقت می‌خواستم";
    expect(readHint(json({ need: "assistant", topic: "booking", line: "وقت می‌خواهد", reply: "سلام. برای وقت گرفتن به dr-maryam.com/book بروید." }), m)!.reply).toContain("dr-maryam.com/book");
    for (const reply of ["نگران نباشید، چیزی نیست.", "قرص بخورید تا خوب شود.", "هزینه ۷۷۷ هزار تومان است.", "نتیجه تضمینی است."]) expect(readHint(json({ need: "assistant", topic: "booking", line: "", reply }), m)!.reply).toBe("");
    expect(readHint(json({ topic: "nonsense" }), m)).toBeNull();
  });
  it("marks a number that was not in the reel", () => {
    const p = readPiece(json({ title: "چرا روز اول نه", caption: "", slides: [], body: "در ۹۰ درصد موارد اول باید نگاه کرد و بعد تصمیم گرفت که چه کاری لازم است و چه کاری نه.", doubts: [] }), REEL_SAID)!;
    expect(p.doubts.join()).toContain("۹۰");
  });
});

describe("the journeys", () => {
  let db: Db, server: Server, reply: string, asked: { url: string; body: Record<string, unknown> }[] = [];
  let doctor: Staff, assistant: Staff, patient: string, visit: string;
  const treatment = (over: Partial<NewTreatment> = {}): NewTreatment => ({ patient, visit, office: "karaj", item: "botox-face", batch: null, amount: 30, unit: null, areas: [{ area: "پیشانی", amount: 30 }], photo: null, points: [], note: "", toman: 1_000_000, review: 14, repeat: 120, checks: [2, 14], ...over });
  const staff = async (name: string, role: Staff["role"], offices: Staff["offices"], n: number): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password) values ($1, $2, $3, $4, 'x') returning id", [name, `0912000001${n}`, role, offices]))!.id, name, role, offices });

  beforeAll(async () => {
    server = createServer((req, res) => {
      let b = "";
      req.on("data", (d) => (b += d)).on("end", () => { asked.push({ url: req.url!, body: JSON.parse(b) }); res.end(json(req.url!.includes("transcriptions") ? { text: "پیشانی دوازده واحد" } : { choices: [{ message: { content: reply } }] })); });
    });
    await new Promise<void>((r) => server.listen(0, r));
    Object.assign(process.env, { CLINICAL_RECORDS: "on", OPENROUTER_API_KEY: "test-only", AI_MODEL: "test/model", AI_VOICE_MODEL: "test/voice", OPENROUTER_URL: `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1/chat/completions` });
    db = await embeddedDb();
    await applyMigrations(db);
    doctor = await staff("پزشک آزمایشی", "doctor", ["karaj", "tehran"], 1);
    assistant = await staff("دستیار آزمایشی", "assistant", ["karaj"], 2);
    patient = await addPatient(db, assistant, "karaj", { name: "لاله آزمونی", mobile: "09120000099", birth_year: 1370, email: "laleh@example.com" });
    await setConsent(db, doctor, patient, "care", true);
    visit = (await one<{ id: string }>(db, "insert into clinic.visits (code, office, day, clock, minutes, name, mobile, patient_id, status, source) values ('T1', 'karaj', $1, '16:00', 20, 'لاله آزمونی', '09120000099', $2, 'confirmed', 'phone') returning id", [now, patient]))!.id;
  }, 60_000);
  afterAll(() => { server.close(); for (const k of ["OPENROUTER_API_KEY", "AI_MODEL", "AI_VOICE_MODEL", "OPENROUTER_URL"]) delete process.env[k]; });
  beforeEach(() => { asked = []; });

  it("turns speech into words with a provider that keeps nothing", async () => {
    expect(await transcribe(Buffer.from("RIFF"))).toBe("پیشانی دوازده واحد");
    expect(asked[0]).toMatchObject({ url: "/api/v1/audio/transcriptions", body: { model: "test/voice", language: "fa", provider: { data_collection: "deny", zdr: true } } });
  });

  it("fills the record from what she said, and saves nothing by itself", async () => {
    reply = json({ note: "برنامه: بررسی دو هفته بعد.", item: "botox-face", amount: 12, areas: [{ area: "پیشانی", amount: 12 }], review: 14, repeat: null, warning: null });
    const f = await fillVisit(db, doctor, patient, "برای لاله آزمونی بوتاکس صورت زدم، پیشانی دوازده واحد. دو هفته بعد بررسی.");
    expect(f).toMatchObject({ item: "botox-face", amount: 12, review: 14 });
    expect(json(asked)).not.toContain("آزمونی");
    expect(await many(db, "select 1 from clinic.notes where patient_id = $1", [patient])).toHaveLength(0);
    expect(await many(db, "select 1 from clinic.treatments where patient_id = $1", [patient])).toHaveLength(0);
    await refused(fillVisit(db, assistant, patient, "پیشانی دوازده واحد بوتاکس زدم."));
  });

  it("finds what an old note left open and brings it back on the day", async () => {
    await addNote(db, doctor, patient, "note", "لک کمتر شده. برای لب هنوز تصمیم نگرفته.");
    reply = json({ items: [{ from: "n1", quote: "برای لب هنوز تصمیم نگرفته", why: "اگر هنوز می‌خواهد، بپرسید." }] });
    expect(await findOpen(db, patient)).toBe(1);
    expect(await findOpen(db, patient)).toBe(0);
    expect(asked).toHaveLength(1);
    expect((await looseOn(db, now, ["karaj"]))[0]).toMatchObject({ patient_id: patient, clock: "16:00" });
    expect(await looseOn(db, now, ["tehran"])).toHaveLength(0);
    // The visit is in Karaj. On a day she is in Tehran, it is not on her list there.
    expect((await attention(db, doctor)).some((x) => x.title.includes("برای لب هنوز تصمیم نگرفته"))).toBe((await placeNow(db, doctor)) !== "tehran");
    expect((await attention(db, assistant)).some((x) => x.title.includes("برای لب"))).toBe(false);
    const [l] = await looseOf(db, patient);
    await refused(closeLoose(db, assistant, l!.id, true));
    await closeLoose(db, doctor, l!.id, true);
    expect(await looseOf(db, patient)).toHaveLength(0);
  });

  it("reads the morning's records ahead, so nobody waits", async () => {
    reply = json({ lines: [{ text: "لک کمتر شده.", from: "n1" }], items: [] });
    expect(await readyBrief(db, patient)).toBeNull();
    expect(await readAhead(db)).toMatchObject({ briefs: 1 });
    expect((await readyBrief(db, patient))!.lines[0]!.text).toBe("لک کمتر شده.");
    await addNote(db, doctor, patient, "note", "امروز از نتیجه راضی بود.");
    expect(await readyBrief(db, patient)).toBeNull();
  });

  it("asks how someone is on the days the doctor chose", async () => {
    const day = addDays(now, -2), t = await recordTreatment(db, doctor, treatment(), day);
    const due = () => many<{ id: string; status: string }>(db, "select id, status from clinic.followups where patient_id = $1 order by due", [patient]);
    expect(await due()).toHaveLength(2);
    Object.assign(process.env, { RESEND_API_KEY: "test-only", MAIL_FROM: "test@example.com" });
    try {
      expect(await sendFollowups(db)).toBe(1);
      expect(await unanswered(db, ["karaj"], now)).toHaveLength(0);
      expect(await sendFollowups(db)).toBe(0);
    } finally { delete process.env.RESEND_API_KEY; delete process.env.MAIL_FROM; }
    const [first, second] = await due(), letter = (await one<{ body: string; subject: string }>(db, "select subject, body from clinic.outbox where kind = 'followup'"))!;
    expect(letter.body).toContain(`/how/${first!.id}`);
    // An email can be read by others. It names no treatment.
    expect(`${letter.subject} ${letter.body}`).not.toMatch(/بوتاکس|پیشانی|تزریق/);
    expect(await followupHolder(db, first!.id)).toEqual({ id: patient });
    expect(await followupHolder(db, second!.id)).toBeUndefined();
    expect(await followupHolder(db, "nonsense")).toBeUndefined();
    expect(await unanswered(db, ["karaj"], addDays(now, 3))).toHaveLength(1);
    await followupAnswered(db, first!.id);
    expect(await unanswered(db, ["karaj"], addDays(now, 3))).toHaveLength(0);
    await voidTreatment(db, doctor, t, "اشتباه ثبت شد");
    expect((await due()).map((x) => x.status)).toEqual(["answered", "dropped"]);
  });

  it("puts people without an address on the list to phone", async () => {
    const p = await addPatient(db, assistant, "karaj", { name: "بی ایمیل", mobile: "09120000098", birth_year: null, email: null });
    await setConsent(db, doctor, p, "care", true);
    await recordTreatment(db, doctor, treatment({ patient: p, visit: null as never, checks: [1] }), addDays(now, -1));
    const [f] = await unanswered(db, ["karaj"]);
    expect(f).toMatchObject({ name: "بی ایمیل", status: "open" });
    await heard(db, assistant, f!.id);
    expect(await unanswered(db, ["karaj"])).toHaveLength(0);
  });

  it("writes the patient's plan from her note, with the warnings always in it", async () => {
    await recordTreatment(db, doctor, treatment({ item: "filler-innofill", areas: [{ area: "لب", amount: 1 }], amount: 1, checks: [] }), now);
    await addNote(db, doctor, patient, "note", "برنامه: تا فردا ورزش نکند.", visit);
    reply = "امروز فیلر لب انجام شد. تا فردا ورزش نکنید.";
    const d = await draftPlan(db, doctor, patient, visit);
    expect(d.text).toContain("تا فردا ورزش نکنید");
    expect(d.text.length).toBeGreaterThan(reply.length + 40);
    expect(await planOf(db, patient)).toBeUndefined();
    for (const bad of ["امروز فیلر لب انجام شد. روزی ۳ بار قرص بخورید.", "نگران نباشید، همه‌چیز طبیعی است و خطری ندارد."]) { reply = bad; await refused(draftPlan(db, doctor, patient, visit)); }
    await refused(signPlan(db, assistant, patient, visit, d.text));
    await signPlan(db, doctor, patient, visit, d.text);
    await signPlan(db, doctor, patient, visit, "نسخه‌ی دوم برنامه");
    expect((await planOf(db, patient))!.body).toBe("نسخه‌ی دوم برنامه");
  });

  it("sorts a message, and can only hand it up to the doctor", async () => {
    const add = (body: string, need: "assistant" | "doctor") => addMessage(db, assistant, { office: "karaj", channel: "instagram", who: "کسی", body, need });
    const read = (id: string) => one<{ need: string; hint: { topic: string; reply: string } | null }>(db, "select need, hint from clinic.messages where id = $1", [id]);
    reply = json({ need: "doctor", topic: "care", line: "درباره‌ی مراقبت می‌پرسد", reply: "سلام. این را دکتر جواب می‌دهند." });
    const a = await add("بعد از لیزر می‌تونم آفتاب برم؟", "assistant");
    await sortMessage(db, a);
    expect(await read(a)).toMatchObject({ need: "doctor", hint: { topic: "care" } });
    reply = json({ need: "assistant", topic: "booking", line: "وقت می‌خواهد", reply: "سلام. dr-maryam.com/book" });
    const b = await add("سؤالی از دکتر دارم درباره‌ی پوستم", "doctor");
    await sortMessage(db, b);
    expect((await read(b))!.need).toBe("doctor");
    // A warning sign follows the fixed rules and is never sent to a model.
    asked = [];
    const c = await add("بعد از فیلر لبم سفید شده و درد دارم", "doctor");
    await sortMessage(db, c);
    expect(asked).toHaveLength(0);
    expect((await read(c))!.hint).toBeNull();
    expect((await draftReply(db, assistant, "وقت می‌خواستم")).text).toContain("dr-maryam.com/book");
  });

  it("turns a reel into a page only she can publish, once nothing is in doubt", async () => {
    const body = "## اول نگاه می‌کنم\nپیش از هر تزریق باید صورت را در حرکت ببینم. وقتی می‌خندید و وقتی اخم می‌کنید، هر عضله یک‌جور کار می‌کند. گاهی چیزی که شما را اذیت می‌کند با فیلر درست نمی‌شود و باید به شما بگویم نه. این را از همان اول با هم روشن می‌کنیم تا بدانید چه چیزی از درمان بر می‌آید.";
    reply = json({ title: "چرا روز اول تزریق نمی‌کنم؟", caption: "کپشن", slides: ["یک", "دو"], body, doubts: ["این جمله را ببینید."] });
    await refused(draftPiece(db, assistant, REEL_SAID));
    const p = (await draftPiece(db, doctor, REEL_SAID))!, id = await newPiece(db, doctor, REEL_SAID, p);
    const d = { title: p.title, caption: p.caption, slides: p.slides, body: p.body, ok: [] as number[], slug: "why-not-day-one", treatment: "filler" };
    await refused(savePiece(db, doctor, id, { ...d, slug: "نشانی فارسی" }));
    await savePiece(db, doctor, id, d);
    await refused(publishPiece(db, doctor, id, true));
    await savePiece(db, doctor, id, { ...d, ok: [0] });
    await refused(publishPiece(db, assistant, id, true));
    await publishPiece(db, doctor, id, true);
    expect((await pieceOf(db, id))!.published_at).toBeTruthy();
    await publishPiece(db, doctor, id, false);
    expect((await pieceOf(db, id))!.published_at).toBeNull();
  });

  it("obeys a switch for each part, and goes on without a model", async () => {
    await refused(setSwitches(db, assistant, []));
    await setSwitches(db, doctor, ["brief", "open"]);
    expect(await switchedOff(db)).toEqual(["visit", "plan", "triage", "piece", "campaign", "answer", "assistant"]);
    expect(await may(db, "visit")).toBe(false);
    asked = [];
    await refused(fillVisit(db, doctor, patient, "پیشانی دوازده واحد بوتاکس زدم."));
    await refused(draftPlan(db, doctor, patient, visit));
    expect(asked).toHaveLength(0);
    await setSwitches(db, doctor, ["brief", "visit", "plan", "open", "triage", "piece"]);
    expect((await tally(db)).find((x) => x.kind === "visit")!.n).toBeGreaterThan(0);
    reply = "";
    await refused(fillVisit(db, doctor, patient, "پیشانی دوازده واحد بوتاکس زدم."));
    await addNote(db, doctor, patient, "note", "بدون هوش مصنوعی هم ثبت می‌شود.");
  });
});
