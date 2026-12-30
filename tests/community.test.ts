/**
 * What people do together with the site. The rule above all is privacy: that someone is a patient is seen by nobody who was
 * not told by that person. Runs on the embedded Postgres, or on a real one at COMMUNITY_DATABASE_URL, whose clinic schema is dropped first.
 */
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { START } from "@/content/club";
import { inviteWords, partIds, topicIds, withWords } from "@/content/community";
import { TREATMENT } from "@/content/campaigns";
import { readAnswer, replyTo, plainShape, saysTooMuch } from "@/lib/asked-ai";
import { exportAll, importAll } from "@/lib/backup";
import { bared, isRude } from "@/lib/bare";
import { afterVisit, invitation, join, lots, memberOf, moves, nameInvite, newInvite, saveRules, useGift } from "@/lib/club";
import { openParts, setPart } from "@/lib/community";
import { addDays, nextOpen, persianParts, today } from "@/lib/days";
import { many, one, steady, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { answerFamily, askFamily, ASKED, deskFamily, endFamily, keepersOf, tiesOf, wardOf, wardsOf } from "@/lib/families";
import { confirmFollow, follow, followingBy, followsOf, forgetFollowers, MOST, setFollow, tellFollowers, unfollow } from "@/lib/follow";
import { askGift, dropGift, forgetGifts, giftBy, giftsList, payGift, sellNow, type NewGift } from "@/lib/gifts";
import { links, openLink } from "@/lib/inbox";
import { forgetLines } from "@/lib/line";
import { moment } from "@/lib/mail";
import { applyMigrations } from "@/lib/migrate";
import { patientOf } from "@/lib/patients";
import { acceptPair, declinePair, pairBy, pairOf } from "@/lib/pairs";
import { broughtBy, publicOf, shareLink, shortOf } from "@/lib/passon";
import { newPiece, publishPiece, savePiece } from "@/lib/pieces";
import { setStopped } from "@/lib/growth";
import { agenda, topics } from "@/lib/agenda";
import { senses } from "@/lib/patient-sense";
import { againPost, dropPost, planPost, postsList, sendPosts, type NewPost } from "@/lib/posts";
import { askDoctor, byTopic, closeness, joinQuestions, LIMIT, publishAnswer, questionOf, questionsIn, saveAnswer, setAside, siteAnswers, turnInto } from "@/lib/questions";
import { Refused } from "@/lib/refused";
import { offers } from "@/lib/schedule";
import type { Staff } from "@/lib/staff";
import { voidLine } from "@/lib/money";
import { createRequest, giveUp, move, takenBy, waiting } from "@/lib/visits";
import { alarmText } from "@/lib/warning";
import { useSiteTool as siteTool } from "@/lib/site-tools";

const shared = globalThis as unknown as { clinicDb?: Db };
type Sent = { url: string; body: Record<string, unknown> | FormData };
let sent: Sent[] = [], answer: (s: Sent) => Response | Promise<Response>, db: Db, pool: pg.Pool | undefined, doctor: Staff, desk: Staff, other: Staff, admin: Staff, k = 0;
const letters = (email: string) => many<{ kind: string; subject: string; body: string; status: string; send_at: Date }>(db, "select kind, subject, body, status, send_at from clinic.outbox where email = $1 order by created_at", [email]);
/** Exactly these are open. */
const open = async (...on: string[]) => { for (const p of partIds) await setPart(db, doctor, p, on.includes(p)); };
const ALL = ["share", "ask", "topics", "pair", "invite", "gifts", "family", "posts", "reviews"];

beforeAll(async () => {
  Object.assign(process.env, { CLINICAL_RECORDS: "on", RESEND_API_KEY: "k", MAIL_FROM: "clinic@example.com", DATABASE_URL: "postgres://nowhere" });
  const url = process.env.COMMUNITY_DATABASE_URL;
  if (url) { pool = new pg.Pool({ connectionString: url, max: 12 }); await pool.query("drop schema if exists clinic cascade"); db = steady(pool); const c = await pool.connect(); await applyMigrations(c as never); c.release(); } else { db = await embeddedDb(); await applyMigrations(db); }
  shared.clinicDb = db;
  const staff = async (name: string, role: Staff["role"], offices: Staff["offices"]): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password) values ($1, $2, $3, $4, 'x') returning id", [name, `0912000000${++k}`, role, offices]))!.id, name, role, offices });
  doctor = await staff("دکتر آزمایشی", "doctor", ["karaj", "tehran"]); desk = await staff("دستیار کرج", "assistant", ["karaj"]); other = await staff("دستیار تهران", "assistant", ["tehran"]); admin = await staff("مدیر آزمایشی", "admin", ["karaj", "tehran"]);
  await db.query("insert into clinic.settings (key, value) values ('notices', $1)", [JSON.stringify({ quiet: { from: "03:00", to: "03:00" }, news: { from: "00:00", to: "23:59" } })]);
  for (const [o, days] of [["karaj", ["Sat", "Sun", "Tue"]], ["tehran", ["Mon", "Wed"]]] as const) for (const d of days) await db.query("insert into clinic.hours (office, weekday, opens, closes) values ($1, $2, '13:00', '20:00')", [o, d]);
  await saveRules(db, doctor, { ...START, on: true, friend: { giver: 300_000, guest: 100_000 } });
}, 60_000);
afterAll(async () => { delete shared.clinicDb; delete process.env.DATABASE_URL; await pool?.end(); });
beforeEach(() => {
  sent = []; forgetLines(); answer = () => Response.json({ id: `m${Math.random()}`, ok: true });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => { const s: Sent = { url: String(url), body: typeof init.body === "string" ? JSON.parse(init.body) : init.body instanceof FormData ? init.body : {} }; sent.push(s); return answer(s); });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => { vi.unstubAllGlobals(); vi.restoreAllMocks(); await db.query("delete from clinic.attempts"); });
const person = async (name: string, o: { email?: string; born?: number; member?: boolean } = {}) => {
  const n = ++k, id = (await one<{ id: string }>(db, "insert into clinic.patients (name, mobile, office, email, birth_year, created_by) values ($1, $2, 'karaj', $3, $4, $5) returning id", [name, `0913${1000000 + n}`, o.email ?? null, o.born ?? null, doctor.id]))!.id;
  if (o.member) await join(db, doctor, id, { news: false });
  return id;
};
const mobileOf = async (id: string) => (await patientOf(db, id))!.mobile;
const ask = (body: string, x: { email?: string; sure?: boolean; visitor?: string } = {}) => askDoctor(db, { body, sure: true, visitor: x.visitor ?? `v${++k}`, ...x });
const signed = async (title: string, text: string, o: { topic?: string; treatment?: string } = {}) => {
  await ask(title); const q = (await questionsIn(db, doctor)).find((x) => x.body === title || x.others.includes(title))!;
  await saveAnswer(db, doctor, q.id, { title, answer: text, topic: o.topic ?? q.topic, treatment: o.treatment ?? "", slug: "", ok: [] }); await publishAnswer(db, doctor, q.id, true);
  return (await questionOf(db, doctor, q.id))!;
};
const LONG = "پاسخ آزمایشی که کمی بلندتر است و فقط برای آزمون نوشته شده. روش هر فرد بعد از معاینه مشخص می‌شود.";

describe("what is open", () => {
  it("starts closed, all but passing on what is already public, and only the doctor or the admin opens it", async () => {
    expect(await openParts(db)).toEqual({ share: true, ask: false, topics: false, pair: false, invite: false, gifts: false, family: false, posts: false, reviews: false });
    await expect(setPart(db, desk, "ask", true)).rejects.toThrow(Refused); await expect(setPart(db, admin, "nonsense", true)).rejects.toThrow(Refused);
    await Promise.all([setPart(db, admin, "ask", true), setPart(db, doctor, "gifts", true)]); expect(await openParts(db)).toMatchObject({ share: true, ask: true, gifts: true, topics: false });
    await open("share");
  });
  it("refuses everything while it is closed, except a warning sign, which always gets its answer", async () => {
    await expect(ask("بعد از بوتاکس چند روز ورزش نکنم؟")).rejects.toThrow("باز نیست");
    expect(await ask("بعد از فیلر لبم سفید شده و سرد است")).toEqual({ kind: "warning", text: alarmText("colour") });
    await expect(follow(db, { email: "a@example.com", topic: "acne", visitor: "x" })).rejects.toThrow(Refused);
    await expect(askGift(db, gift(), "x")).rejects.toThrow(Refused);
    await expect(askFamily(db, { id: await person("کسی دیگر"), name: "کسی دیگر" }, { name: "مادر او", mobile: "09121112233" })).rejects.toThrow(Refused);
    expect(sent).toEqual([]);
  });
});

const gift = (o: Partial<NewGift> = {}): NewGift => ({ toman: 2_000_000, design: "wine", for_name: "نازنین", from_name: "سارا", words: "تولدت مبارک", send_on: today(), to_email: "", buyer_name: "سارا رستگار", buyer_mobile: "09121110001", ...o });

describe("words that a stranger typed", () => {
  it.each([
    ["سلام من سارا رستگار هستم ۳۵ ساله. بعد از بوتاکس چند روز ورزش نکنم؟", /سارا|رستگار/, /ورزش نکنم/],
    ["خانم رضایی گفت پی‌آر‌پی فایده ندارد. درست است؟", /رضایی/, /فایده ندارد/],
    ["شماره‌ام ۰۹۱۲ ۳۴۵ ۶۷۸۹ است، لک صورتم با لیزر می‌رود؟", /۰۹۱۲|۶۷۸۹|0912/, /لیزر می‌رود/],
    ["کد ملی من 0012345678 است. نوبت می‌خواهم برای جوش", /12345678/, /برای جوش/],
    ["ایمیلم a.b@gmail.com است لطفا بگویید فیلر چند ماه می‌ماند", /gmail|@/, /چند ماه/],
    ["خیابان ولیعصر کوچه مهر پلاک ۱۲ می‌نشینم، کدام مطب نزدیک‌تر است؟", /ولیعصر|مهر|۱۲/, /نزدیک‌تر/],
    ["این را ببینید https://bit.ly/abc کرم ضدآفتاب خوب است؟", /bit|http/, /ضدآفتاب/],
  ])("lose what points at someone: %s", (raw, gone, stays) => { const b = bared(raw); expect(b.less).toBe(true); expect(b.text).not.toMatch(gone); expect(b.text).toMatch(stays); });
  it("leave an ordinary question alone, with its ages and days", () => { for (const t of ["آیا بعد از زایمان می‌توانم برای لک صورت لیزر انجام دهم؟", "دخترم ۱۴ ساله است و جوش زیرپوستی دارد. از کجا شروع کنیم؟"]) expect(bared(t)).toMatchObject({ text: t, less: false }); expect(isRude("تلفن مطب اشغال است")).toBe(false); });
});

describe("a question for her", () => {
  beforeAll(() => open(...ALL));
  it("with a warning sign leads to the phone and is kept nowhere", async () => {
    const n = async () => (await one<{ n: number }>(db, "select count(*)::int as n from clinic.questions"))!.n, was = await n();
    for (const t of ["بعد از تزریق دیدم تار شده چه کنم", "صورتم یهو ورم کرده و نفسم بالا نمیاد", "دیگه نمی‌خوام زنده باشم"]) expect((await ask(t)).kind).toBe("warning");
    expect(await n()).toBe(was);
  });
  it("is kept without a name, waits for her alone, and is on no page until she signs", async () => {
    expect(await ask("من مینا صدر هستم. برای خشکی پوست در زمستان چه کنم؟")).toEqual({ kind: "saved", mail: false });
    const [q] = (await questionsIn(db, doctor)).filter((x) => x.body.includes("خشکی پوست"));
    expect(q!.body).not.toMatch(/مینا|صدر/); expect(q!.topic).toBe("skin");
    await expect(questionsIn(db, desk)).rejects.toThrow(Refused); await expect(questionOf(db, desk, q!.id)).rejects.toThrow(Refused);
    expect(await siteAnswers()).toEqual([]);
    const seen = await siteTool(db, "answers", {}, "agent", () => {}); expect(seen).toMatchObject({ ok: true, value: { answers: [] } });
    // She hears that there is one, and its subject. Nobody else does.
    const told = await many<{ staff_id: string; line: string }>(db, "select staff_id, line from clinic.notices where about = $1", [`question:${q!.id}`]);
    expect(told.map((t) => t.staff_id)).toEqual([doctor.id]); expect(told[0]!.line).not.toContain("خشکی");
  });
  it("asked by several people is one question, first on the list, and a treatment tells two apart", async () => {
    for (const t of ["بعد از فیلر لب کی می‌توانم آرایش کنم؟", "بعد از فیلر لب از کی می‌توانم آرایش کنم", "کی بعد از فیلر لب آرایش کنم؟"]) await ask(t);
    const list = await questionsIn(db, doctor), q = list[0]!;
    expect(q).toMatchObject({ asks: 3, topic: "filler" }); expect(q.others).toHaveLength(2); expect(byTopic(list)[0]).toMatchObject({ topic: "filler", asks: 3 });
    expect(closeness("بعد از بوتاکس کی ورزش کنم؟", "بعد از فیلر کی ورزش کنم؟")).toBe(0);
  });
  it("needs her signature, a general wording and no doubt left", async () => {
    await ask("قبل از لیزر کرم رتینول را کی قطع کنم؟");
    const q = (await questionsIn(db, doctor)).find((x) => x.body.includes("رتینول"))!, edit = { title: "پیش از لیزر، رتینول را کی قطع کنم؟", answer: LONG, topic: "laser", treatment: "co2-laser", slug: "", ok: [] as number[] };
    await saveAnswer(db, admin, q.id, edit); await expect(publishAnswer(db, admin, q.id, true)).rejects.toThrow("پزشک"); await expect(publishAnswer(db, desk, q.id, true)).rejects.toThrow(Refused);
    await saveAnswer(db, doctor, q.id, { ...edit, title: "سارا رستگار: رتینول را کی قطع کنم؟" }); await expect(publishAnswer(db, doctor, q.id, true)).rejects.toThrow("نام");
    await db.query("update clinic.questions set doubts = $2 where id = $1", [q.id, JSON.stringify([{ text: "عدد", ok: false }])]);
    await saveAnswer(db, doctor, q.id, edit); await expect(publishAnswer(db, doctor, q.id, true)).rejects.toThrow("تأیید شود");
    await saveAnswer(db, doctor, q.id, { ...edit, ok: [0] }); await publishAnswer(db, doctor, q.id, true);
    const [a] = await siteAnswers(); expect(a).toMatchObject({ title: edit.title, slug: expect.stringMatching(/^co2-laser-[a-z0-9]{4}$/) }); expect(Object.keys(a!).sort()).toEqual(["answer", "id", "published_at", "slug", "title", "topic", "treatment", "updated_at"]);
    await publishAnswer(db, doctor, q.id, false); expect(await siteAnswers()).toEqual([]);
  });
  it("tells whoever left an address once, without a word of it in the subject, and forgets the address", async () => {
    await ask("آیا مزوتراپی برای شادابی پوست هر ماه لازم است؟", { email: "asker@example.com" }); await ask("مزوتراپی برای شادابی پوست هر ماه لازم است؟", { email: "second@example.com" });
    const q = (await questionsIn(db, doctor)).find((x) => x.body.includes("مزوتراپی"))!; expect(q.hears).toBe(2);
    await saveAnswer(db, doctor, q.id, { title: "مزوتراپی را هر چند وقت تکرار کنیم؟", answer: LONG, topic: "skin", treatment: "", slug: "how-often-meso", ok: [] }); await publishAnswer(db, doctor, q.id, true);
    for (const e of ["asker@example.com", "second@example.com"]) { const l = await letters(e); expect(l).toHaveLength(1); expect(l[0]!.subject).not.toMatch(TREATMENT); expect(l[0]!.body).toContain("/ask/how-often-meso"); }
    expect((await many(db, "select 1 from clinic.askers where question_id = $1", [q.id]))).toEqual([]);
    await publishAnswer(db, doctor, q.id, false); await publishAnswer(db, doctor, q.id, true); expect(await letters("asker@example.com")).toHaveLength(1);
    // The next one who asks is shown the answer first, and may still ask.
    expect(await askDoctor(db, { body: "مزوتراپی را هر چند وقت یک بار تکرار کنم؟", visitor: "next" })).toMatchObject({ kind: "like", like: { href: "/ask/how-often-meso" } });
    expect(await ask("مزوتراپی را هر چند وقت یک بار تکرار کنم؟")).toMatchObject({ kind: "saved" });
  });
  it("takes no address where health records may not be kept", async () => {
    delete process.env.CLINICAL_RECORDS;
    try { expect(await ask("آیا لیزر خال جای زخم می‌گذارد یا نه؟", { email: "nobody@example.com" })).toEqual({ kind: "saved", mail: false }); } finally { process.env.CLINICAL_RECORDS = "on"; }
    expect(await many(db, "select 1 from clinic.askers where email = 'nobody@example.com'")).toEqual([]);
  });
  it("stands up to a flood, to advertisements and to insults", async () => {
    let refused = 0;
    for (let i = 0; i < LIMIT.here + 4; i++) await ask(`سؤال تازه درباره‌ی مراقبت ${i} پوست در فصل ${i * 7} چیست؟`, { visitor: "one place" }).catch((e) => { expect(e).toBeInstanceOf(Refused); refused++; });
    expect(refused).toBe(4);
    await expect(ask("بهترین کراتین مو www.hair.example.com و t.me/shop ارزان بخرید")).rejects.toThrow("لینک");
    await expect(ask("؟؟؟ ۱۲۳۴۵۶۷۸۹۰")).rejects.toThrow(Refused);
    expect(await ask("شما خیلی بی‌شعور و عوضی هستید")).toEqual({ kind: "saved", mail: false });
    const aside = await questionsIn(db, doctor, "aside"); expect(aside).toHaveLength(1); expect(await many(db, "select 1 from clinic.notices where about = $1", [`question:${aside[0]!.id}`])).toEqual([]);
    await setAside(db, doctor, aside[0]!.id, false); await setAside(db, doctor, aside[0]!.id, true);
  });
  it("can be joined by hand to another one, with everyone who waits", async () => {
    await ask("برای تیرگی دور چشم چه کاری می‌کنید؟", { email: "dark@example.com" }); await ask("سیاهی زیر چشم درمان دارد؟");
    const list = await questionsIn(db, doctor), a = list.find((x) => x.body.includes("تیرگی دور چشم"))!, b = list.find((x) => x.body.includes("سیاهی زیر چشم"))!;
    await joinQuestions(db, doctor, a.id, b.id); expect(await questionOf(db, doctor, b.id)).toMatchObject({ asks: 2, hears: 1 });
    await expect(joinQuestions(db, doctor, a.id, b.id)).rejects.toThrow(Refused);
  });
  it("becomes a reel or a caption from nothing but her own words", async () => {
    const q = await signed("بعد از بوتاکس چند ساعت دراز نکشم؟", "چهار ساعت بعد از تزریق دراز نکشید. تا فردا ورزش سنگین نکنید. ضدآفتاب را مثل همیشه بزنید. اگر سؤالی ماند، در معاینه بپرسید.", { topic: "botox" });
    const reel = await turnInto(db, doctor, q.id, "reel"); expect(reel).toMatchObject({ ai: false }); expect(reel.text.split("\n")[0]).toBe(q.title); expect((await questionOf(db, doctor, q.id))!.made.reel).toBe(reel.text);
    expect(plainShape("caption", q.title, q.answer)).toContain("چهار ساعت"); await expect(turnInto(db, desk, q.id, "reel")).rejects.toThrow(Refused);
  });
  it("reads a model's draft as if a stranger wrote it", () => {
    const hers = [{ title: "بوتاکس", text: "اثر بوتاکس چند ماه می‌ماند." }];
    const d = readAnswer(JSON.stringify({ title: "بوتاکس چقدر می‌ماند؟", answer: "اثر بوتاکس معمولاً ۶ ماه می‌ماند و کاملاً بی‌خطر است و نتیجه تضمین می‌شود.", slug: "How Long Botox!", from: ["بوتاکس", "جای دیگر"], doubts: [] }), hers)!;
    expect(d.doubts.join()).toMatch(/۶/); expect(d.doubts.join()).toMatch(/وعده/); expect([d.slug, d.from]).toEqual(["how-long-botox", ["بوتاکس"]]); expect(readAnswer("sorry", hers)).toBeNull();
  });
});

describe("following a subject", () => {
  const item = async (topic: string, title: string) => signed(title, LONG, { topic });
  const later = (minutes = 0) => new Date(Date.now() + minutes * 60_000);
  it("counts only after the link was pressed, says the same to everyone, and hides the address", async () => {
    await follow(db, { email: "Reader@Example.com ", topic: "spots", visitor: "a" });
    const [l] = await letters("reader@example.com"), id = /\/follow\/([0-9a-f-]{36})/.exec(l!.body)![1]!;
    expect(l!.subject).not.toMatch(/لک/); expect(await followsOf(db, "reader@example.com")).toEqual([]);
    const f = await followingBy(db, id); expect(f).toMatchObject({ topic: "spots", on: false }); expect(JSON.stringify(f)).not.toContain("example.com");
    await item("spots", "آیا لک بعد از زایمان خودش می‌رود؟"); expect(await tellFollowers(db)).toBe(0);
    await confirmFollow(db, id); expect(await tellFollowers(db)).toBe(0);
    // Following again when it is on already writes no second letter, and says nothing about it.
    await follow(db, { email: "reader@example.com", topic: "spots", visitor: "b" }); expect(await letters("reader@example.com")).toHaveLength(1);
  });
  it("brings a letter for something new on that subject only, twice a month at the most, and one press ends it", async () => {
    const [q1, q2] = [await item("spots", "ضدآفتاب رنگی برای لک بهتر است؟"), await item("hair", "ریزش موی فصلی چقدر طول می‌کشد؟")];
    expect(await tellFollowers(db)).toBe(1); expect(await tellFollowers(db)).toBe(0);
    let l = (await letters("reader@example.com")).at(-1)!; expect(l).toMatchObject({ kind: "topic" }); expect(l.body).toContain(`/ask/${q1.slug}`); expect(l.body).toContain("/follow/"); expect(l.subject).not.toMatch(/لک|ضدآفتاب/); expect(l.send_at.getTime()).toBeGreaterThan(Date.now() + 50 * 60_000); expect(l.body).not.toContain(q2.slug!);
    await item("spots", "کرم روشن‌کننده را چند ماه بزنیم؟"); await item("spots", "پیش از لیزر لک چه نکنیم؟"); expect(await tellFollowers(db)).toBe(MOST.letters - 1);
    const id = /\/follow\/([0-9a-f-]{36})/.exec(l.body)![1]!;
    await unfollow(db, id); expect((await letters("reader@example.com")).filter((x) => x.kind === "topic" && x.send_at > new Date() && x.status === "waiting")).toEqual([]);
    await item("spots", "لک روی دست چه فرقی دارد؟"); expect(await tellFollowers(db, later())).toBe(0);
    await unfollow(db, id); await forgetFollowers(db); expect(await followingBy(db, id)).toMatchObject({ on: false, left: true });
  });
  it("cannot fill a stranger's mailbox, and takes back what she withdrew", async () => {
    for (let i = 0; i < 9; i++) await follow(db, { email: "victim@example.com", topic: topicIds[i % 7]!, visitor: `p${i}` });
    expect((await letters("victim@example.com")).length).toBeLessThanOrEqual(4);
    await setFollow(db, "patient@example.com", "laser", true); expect(await followsOf(db, "patient@example.com")).toEqual(["laser"]);
    await setFollow(db, "patient@example.com", "laser", true); const q = await item("laser", "چند جلسه لیزر برای جای جوش لازم است؟"); expect(await tellFollowers(db)).toBe(1);
    await publishAnswer(db, doctor, q.id, false); expect((await letters("patient@example.com")).map((x) => x.status)).toEqual(["dropped"]);
    await setFollow(db, "patient@example.com", "laser", false); expect(await followsOf(db, "patient@example.com")).toEqual([]);
  });
});

describe("the one switch that stops all news", () => {
  it("holds the letters of a subject as well, takes back what has not left, and sends them once it goes on", async () => {
    await setFollow(db, "still@example.com", "laser", true); const q = await signed("بعد از لیزر خال چند روز آفتاب نبینم؟", LONG, { topic: "laser" }), mine = async () => (await letters("still@example.com")).map((x) => x.status);
    expect(await tellFollowers(db)).toBeGreaterThan(0); expect(await mine()).toEqual(["waiting"]); await setStopped(db, doctor, true); expect(await mine()).toEqual(["dropped"]); expect(await tellFollowers(db)).toBe(0); expect(await mine()).toEqual(["dropped"]);
    // Something a person asked for with their own press is no news, and still goes.
    await follow(db, { email: "fresh@example.com", topic: "hair", visitor: "stopped" }); expect(await letters("fresh@example.com")).toHaveLength(1);
    await setStopped(db, doctor, false); expect(await tellFollowers(db)).toBeGreaterThan(0); expect(await mine()).toEqual(["dropped", "waiting"]); expect(await tellFollowers(db)).toBe(0); await publishAnswer(db, doctor, q.id, false);
  });
});

describe("what the room for growth learns from it", () => {
  it("counts subjects and never a person's words, keeps a page someone handed on apart from a reel, and does not count a friend who said no", async () => {
    await open(...ALL); for (const [i, w] of ["پلن جلسات میکرونیدلینگ برای ریزش مو چطور است؟", "برای ریزش مو از کی باید درمان را شروع کرد؟", "ریزش مو در شیردهی را چه کار کنم؟"].entries()) await ask(w, { visitor: `idea${i}` });
    const ideas = await topics(db); expect(ideas.map((t) => t.slug)).toContain("hair-loss"); expect(JSON.stringify(ideas)).not.toMatch(/شیردهی|میکرونیدلینگ/);
    expect((await agenda(db, addDays(today(), -3), addDays(today(), 3))).some((e) => e.kind === "reel" && e.title.startsWith("هم‌رسانی"))).toBe(false);
    const giver = await person("میزبان چهار", { member: true }), code = (await memberOf(db, giver))!.invite, day = nextOpen("karaj", addDays(today(), 1)), guest = await person("مهمان چهار"), r = await createRequest(db, { office: "karaj", day, name: "مهمان چهار", mobile: await mobileOf(guest) }, "web", new Date(), { friend: code, friendOk: false }); if (!r.ok) throw new Error(r.why);
    await db.query("update clinic.visits set status = 'done', day = $2 where id = $1", [r.id, addDays(today(), -25)]); const known = async () => (await senses(db, today(), [giver]))[0]!.friends; expect(await known()).toBe(0); await db.query("update clinic.visits set friend_ok = true where id = $1", [r.id]); expect(await known()).toBe(1);
    expect(await one(db, "select found from clinic.visits where id = $1", [r.id])).toEqual({ found: "friend" });
  });
});

describe("two who come together", () => {
  const day = nextOpen("karaj", addDays(today(), 4));
  const first = (o: { as?: string; clock?: string; name?: string } = {}) => createRequest(db, { office: "karaj", day, clock: o.clock ?? "15:00", name: o.name ?? "سارا رستگار", mobile: `0914${1000000 + ++k}`, lang: "fa" }, "web", new Date(), { together: { as: o.as ?? "سارا" } });
  const yes = { name: "الهام کیانی", mobile: "09151112233", email: "", news: false };
  it("holds the time beside, for nobody else, and shows the other only what the first one wrote there", async () => {
    const a = await first(); if (!a.ok) throw new Error(a.why);
    const p = (await pairBy(db, a.with!))!; expect(p).toMatchObject({ day, clock: "15:20", as: "سارا", state: "open" }); expect(JSON.stringify(p)).not.toMatch(/رستگار|0914/);
    expect((await offers(db)).karaj.find((d) => d.day === day)!.times).not.toContain("15:20"); expect(await takenBy(db, "karaj", day, "15:20")).toBeTruthy();
    expect(await createRequest(db, { office: "karaj", day, clock: "15:20", name: "نفر سوم", mobile: "09159990000" }, "web")).toEqual({ ok: false, why: "taken" });
    expect((await waiting(db, desk)).find((v) => v.id === a.id)!.pair).toEqual({ clock: "15:20", open: true });
    const b = await acceptPair(db, a.with!, yes), v = (await one<{ name: string; clock: string; patient_id: string | null; friend: string | null }>(db, "select name, clock, patient_id, friend from clinic.visits where id = $1", [b.visit]))!;
    expect(v).toEqual({ name: "الهام کیانی", clock: "15:20", patient_id: null, friend: null });
    // The first one learns yes or no, and no name.
    expect(await pairOf(db, a.id)).toMatchObject({ state: "yes" }); const told = await one<{ line: string }>(db, "select line from clinic.notices where event = 'pair.answered' and visit_id = $1", [a.id]); expect(told!.line).toBe("با شما می‌آید."); expect(JSON.stringify(await pairOf(db, a.id))).not.toContain("الهام");
    await expect(acceptPair(db, a.with!, { ...yes, name: "کس دیگری" })).rejects.toThrow("over");
    // Each may give up without the other.
    expect(await giveUp(db, a.id)).toBe(true); expect(await one(db, "select status from clinic.visits where id = $1", [b.visit])).toEqual({ status: "new" }); expect((await waiting(db, desk)).find((x) => x.id === b.visit)!.pair).toBeNull();
  });
  it("is free again after a no, when time runs out, and when the first one no longer comes", async () => {
    const free = async (c: string) => (await offers(db)).karaj.find((d) => d.day === day)!.times!.includes(c);
    const a = await first({ clock: "17:00", as: "" }); if (!a.ok) throw new Error(a.why); expect((await pairBy(db, a.with!))!.as).toBeNull(); expect(await free("17:20")).toBe(false);
    await declinePair(db, a.with!); expect(await free("17:20")).toBe(true); await expect(declinePair(db, a.with!)).rejects.toThrow("over");
    const b = await first({ clock: "18:00" }); if (!b.ok) throw new Error(b.why); await db.query("update clinic.pairs set until = now() - interval '1 minute' where key = $1", [b.with]); expect(await free("18:20")).toBe(true); expect((await pairBy(db, b.with!))!.state).toBe("ended"); await expect(acceptPair(db, b.with!, yes)).rejects.toThrow("over");
    const c = await first({ clock: "19:00" }); if (!c.ok) throw new Error(c.why); await giveUp(db, c.id); expect(await free("19:20")).toBe(true); await expect(acceptPair(db, c.with!, yes)).rejects.toThrow("over");
    const d = await first({ clock: "13:00" }); if (!d.ok) throw new Error(d.why); await move(db, desk, d.id, "confirmed", "14:00"); expect((await pairBy(db, d.with!))!.state).toBe("ended");
  });
  it("takes the time before when the one after is gone, says so when neither is, and is not answered by the first one", async () => {
    const last = await first({ clock: "19:40", as: "<b>۰۹۱۲</b>" }); if (!last.ok) throw new Error(last.why); expect(await pairBy(db, last.with!)).toMatchObject({ clock: "19:20", as: null });
    expect(await createRequest(db, { office: "karaj", day, clock: "16:00", name: "نفر اول", mobile: "09170000001" }, "web")).toMatchObject({ ok: true }); expect(await createRequest(db, { office: "karaj", day, clock: "16:40", name: "نفر دوم", mobile: "09170000002" }, "web")).toMatchObject({ ok: true });
    expect(await first({ clock: "16:20" })).toEqual({ ok: false, why: "alone" });
    const v = (await one<{ name: string; mobile: string }>(db, "select name, mobile from clinic.visits where id = $1", [last.id]))!; await expect(acceptPair(db, last.with!, { ...yes, ...v })).rejects.toThrow("same"); expect((await pairBy(db, last.with!))!.state).toBe("open");
    await expect(acceptPair(db, last.with!, { ...yes, mobile: "12" })).rejects.toThrow("mobile"); expect(await pairBy(db, "nosuchkeynosuchkey")).toBeUndefined();
  });
});

describe("two at the same moment", () => {
  it("one invitation is answered once, one gift is paid once, one post goes once, and one question of many is one row", async () => {
    await open(...ALL);
    const day = nextOpen("karaj", addDays(today(), 9)), a = await createRequest(db, { office: "karaj", day, clock: "15:00", name: "سارا رستگار", mobile: `0914${1000000 + ++k}`, lang: "fa" }, "web", new Date(), { together: { as: "سارا" } }); if (!a.ok) throw new Error(a.why);
    const came = await Promise.allSettled(["الهام کیانی", "نسترن پارسا", "مینا صدر"].map((name, i) => acceptPair(db, a.with!, { name, mobile: `0915222000${i}`, email: "", news: false })));
    expect(came.filter((r) => r.status === "fulfilled")).toHaveLength(1); expect(await many(db, "select 1 from clinic.visits where day = $1 and clock = '15:20'", [day])).toHaveLength(1);

    const { own } = await askGift(db, gift({ for_name: "هم‌زمان", buyer_mobile: "09121119999" }), "race"), g = (await giftsList(db, desk)).find((x) => x.own === own)!;
    const paid = await Promise.allSettled([1, 2, 3].map(() => payGift(db, desk, g.id, { office: "karaj", method: "pos" })));
    expect(paid.filter((r) => r.status === "fulfilled")).toHaveLength(1); expect(await many(db, "select 1 from clinic.payments m join clinic.patients p on p.id = m.patient_id where p.mobile = '09121119999'")).toHaveLength(1);

    await db.query("insert into clinic.settings (key, value) values ('channels', $1) on conflict (key) do update set value = excluded.value", [JSON.stringify({ telegram: "@hers" })]); process.env.TELEGRAM_BOT_TOKEN = "1:t";
    const q = await signed("آیا کرم ضدآفتاب در روز ابری هم لازم است؟", LONG); await planPost(db, doctor, { about: `question:${q.id}`, to: ["telegram"], words: "متن کوتاه برای کانال", picture: "", at: null });
    const n = await Promise.all([sendPosts(db), sendPosts(db), sendPosts(db)]); expect(n.reduce((x, y) => x + y, 0)).toBe(1); expect(sent.filter((x) => x.url.includes("telegram"))).toHaveLength(1);
    delete process.env.TELEGRAM_BOT_TOKEN; await db.query("delete from clinic.settings where key = 'channels'"); await db.query("delete from clinic.posts");

    const many5 = await Promise.allSettled([1, 2, 3, 4, 5].map((i) => ask("روی گردنم زائده‌های ریز دارم. برداشتنشان جا می‌گذارد؟", { visitor: `same-moment-${i}` }))); expect(many5.every((r) => r.status === "fulfilled")).toBe(true);
    const rows = (await questionsIn(db, doctor)).filter((x) => x.body.includes("زائده‌های ریز")); expect(rows.reduce((x, r) => x + r.asks, 0)).toBe(5); expect(rows).toHaveLength(1);
  }, 30_000);
});

describe("an invitation", () => {
  it("says nothing about its owner but the name they put there, and can be taken back", async () => {
    const p = await person("پریسا مهرآیین", { member: true }), code = (await memberOf(db, p))!.invite;
    expect(await invitation(db, code)).toEqual({ as: null, guest: 100_000 }); await nameInvite(db, p, " پریسا "); expect(await invitation(db, code)).toEqual({ as: "پریسا", guest: 100_000 });
    await expect(nameInvite(db, p, "۰۹۱۲۱۲۳۴۵۶۷")).rejects.toThrow(Refused); await nameInvite(db, p, ""); expect((await invitation(db, code))!.as).toBeNull();
    await newInvite(db, p); expect(await invitation(db, code)).toBeNull(); expect(await invitation(db, "' or 1=1")).toBeNull();
    for (const w of [...inviteWords, withWords]) expect(w).not.toMatch(/درمان|بیمار|پزشکم|رفته ?ام|بودم|راضی|بوتاکس|فیلر|لیزر/);
  });
  it("tells its owner that a friend came only when the friend allowed it, and then without a name", async () => {
    const came = async (ok: boolean | null, n: number) => {
      const giver = await person(`میزبان ${"یک دو سه".split(" ")[n]}`, { member: true }), code = (await memberOf(db, giver))!.invite, day = nextOpen("karaj", addDays(today(), 1)), name = `مهمان ${"یک دو سه".split(" ")[n]}`;
      const r = await createRequest(db, { office: "karaj", day, name, mobile: `0918${1000000 + ++k}` }, "web", new Date(), { friend: code, friendOk: ok }); if (!r.ok) throw new Error(r.why);
      const guest = await person(name); await db.query("update clinic.visits set patient_id = $2, status = 'done' where id = $1", [r.id, guest]);
      const v = (await one<{ friend: string; friend_ok: boolean | null }>(db, "select friend, friend_ok from clinic.visits where id = $1", [r.id]))!;
      await afterVisit(db, { id: r.id, patient: guest, day, friend: v.friend, allowed: v.friend_ok }, doctor.id);
      return { giver, guest, name };
    };
    const no = await came(false, 0); expect(await lots(db, no.giver)).toEqual([]); expect(await moves(db, no.giver)).toEqual([]); expect(await many(db, "select 1 from clinic.notices where patient_id = $1", [no.giver])).toEqual([]);
    // The guest's own thanks do not hang on what they allowed, and nobody is written down as whoever sent them.
    await db.query("delete from clinic.visit_events where visit_id in (select id from clinic.visits where patient_id = $1)", [no.guest]); await db.query("update clinic.visits set status = 'new' where patient_id = $1", [no.guest]);
    await join(db, null, no.guest, { news: false }); expect((await lots(db, no.guest)).map((l) => l.kind)).toContain("friend"); expect(await memberOf(db, no.guest)).toMatchObject({ friend: null });
    const yes = await came(true, 1); expect((await lots(db, yes.giver)).map((l) => l.toman)).toEqual([300_000]); const told = await many<{ title: string; line: string }>(db, "select title, line from clinic.notices where patient_id = $1", [yes.giver]); expect(told).toHaveLength(1); expect(JSON.stringify(told)).not.toContain(yes.name);
    const silent = await came(null, 2); expect(await many(db, "select 1 from clinic.notices where patient_id = $1 and event = 'friend.came'", [silent.giver])).toEqual([]);
  });
});

describe("a gift", () => {
  it("does not exist until the desk has taken the money, and then only on its day", async () => {
    const day = addDays(today(), 3), { own } = await askGift(db, gift({ send_on: day, to_email: "nazanin@example.com" }), "g1");
    expect(await askGift(db, gift({ send_on: day, to_email: "nazanin@example.com" }), "g1")).toEqual({ own });
    const mine = (await giftBy(db, own))!; expect(mine).toMatchObject({ side: "giver", state: "asked", gift: { code: null } }); expect(await giftBy(db, mine.gift.key)).toBeNull(); expect(await letters("nazanin@example.com")).toEqual([]);
    const [g] = await giftsList(db, desk); expect(g).toMatchObject({ state: "asked", buyer_name: "سارا رستگار" });
    await expect(payGift(db, other, g!.id, { office: "karaj", method: "pos" })).rejects.toThrow(Refused); await payGift(db, desk, g!.id, { office: "karaj", method: "pos" }); await expect(payGift(db, desk, g!.id, { office: "karaj", method: "pos" })).rejects.toThrow("دیگر منتظر");
    const early = (await giftBy(db, mine.gift.key))!; expect(early.state).toBe("early"); expect(JSON.stringify(early)).not.toMatch(/2000000|تولدت|سارا/);
    const [l] = await letters("nazanin@example.com"); expect(l).toMatchObject({ subject: "یک هدیه برای شما" }); expect(l!.send_at).toEqual(moment(day, "09:00"));
    const there = (await giftBy(db, mine.gift.key, moment(day, "09:01")))!; expect(there).toMatchObject({ state: "open", gift: { toman: 2_000_000, from_name: "سارا" } }); expect(JSON.stringify(there)).not.toContain("رستگار"); expect((await giftBy(db, own))!.gift.code).toBeNull();
    // It pays like any gift card, once, and the giver is not told.
    const taker = await person("نازنین فرهمند", { member: true }); expect(await useGift(db, null, there.gift.number!, taker)).toBe(2_000_000); await expect(useGift(db, null, there.gift.number!, taker)).rejects.toThrow(Refused);
    expect((await giftBy(db, mine.gift.key, moment(day, "10:00")))!.state).toBe("used"); expect((await giftBy(db, own))!.state).toBe("paid");
  });
  it("is sold at the desk in one press, stands in the books, and is over when its payment is crossed out", async () => {
    const link = await sellNow(db, desk, { ...gift({ buyer_mobile: "09121110009" }), office: "karaj", method: "card" }), seen = (await giftBy(db, link.split("/").at(-1)!))!;
    const paid = (await one<{ id: string; toman: number; label: string }>(db, "select m.id, m.toman, (select label from clinic.charges c where c.patient_id = m.patient_id) as label from clinic.payments m join clinic.patients p on p.id = m.patient_id where p.mobile = '09121110009'"))!; expect(paid).toMatchObject({ toman: 2_000_000, label: "کارت هدیه" });
    expect((await giftBy(db, seen.gift.key))?.state).toBe("open"); await voidLine(db, doctor, "payments", paid.id, "اشتباه ثبت شد"); expect(await giftBy(db, seen.gift.key)).toBeNull(); expect((await giftBy(db, link.split("/").at(-1)!))!.state).toBe("gone");
  });
  it("refuses links, odd amounts and a past day, and forgets what nobody paid for", async () => {
    for (const bad of [{ words: "ببین https://x.example" }, { toman: 1000 }, { toman: null }, { send_on: addDays(today(), -1) }, { to_email: "nope" }, { for_name: "" }, { buyer_mobile: "123" }]) await expect(askGift(db, gift(bad), "g2")).rejects.toThrow(Refused);
    const { own } = await askGift(db, gift({ for_name: "کسی دیگر" }), "g3"); await db.query("update clinic.gifts set created_at = now() - interval '20 days' where own = $1", [own]); await forgetGifts(db); expect((await giftBy(db, own))!.state).toBe("gone");
    const again = await askGift(db, gift({ for_name: "کسی سوم" }), "g4"), g = (await giftsList(db, desk)).find((x) => x.own === again.own)!; await dropGift(db, desk, g.id); await expect(dropGift(db, desk, g.id)).rejects.toThrow(Refused);
    for (let i = 0; i < 6; i++) await askGift(db, gift({ for_name: `نفر ${i}`, buyer_mobile: "09129998877" }), "many").catch(() => {}); await expect(askGift(db, gift({ for_name: "آخری", buyer_mobile: "09129998877" }), "elsewhere")).rejects.toThrow("زیادی");
    await db.query("insert into clinic.closes (office, day, expected, counted, staff_id) values ('karaj', $1, '{}', '{}', $2)", [today(), doctor.id]).catch(() => {}); await expect(sellNow(db, desk, { ...gift({ buyer_mobile: "09121110019" }), office: "karaj", method: "pos" })).rejects.toThrow("بسته"); await db.query("delete from clinic.closes");
  });
});

describe("a family", () => {
  it("asks without telling whether the number is known, and shows nothing before a yes", async () => {
    const son = await person("آرش پناهی", { email: "son@example.com" }), mother = await person("پروین پناهی", { email: "mother@example.com" });
    await askFamily(db, { id: son, name: "آرش پناهی" }, { name: "پروین پناهی", mobile: await mobileOf(mother) }); await askFamily(db, { id: son, name: "آرش پناهی" }, { name: "نام دیگری", mobile: await mobileOf(mother) }); await askFamily(db, { id: son, name: "آرش پناهی" }, { name: "کسی نیست", mobile: "09350000000" });
    expect(ASKED).toContain("اگر"); expect(await wardsOf(db, son)).toEqual([]); expect(await wardOf(db, son, mother)).toBeUndefined(); expect(await letters("mother@example.com")).toHaveLength(1);
    const [k1] = await keepersOf(db, mother); expect(k1).toMatchObject({ name: "آرش پناهی", asked: true });
    await expect(answerFamily(db, son, k1!.link, true)).rejects.toThrow(Refused); await answerFamily(db, mother, k1!.link, true);
    const day = nextOpen("karaj", addDays(today(), 2)); await createRequest(db, { office: "karaj", day, name: "پروین پناهی", mobile: await mobileOf(mother) }, "phone", new Date(), { patient: mother, staff: doctor.id });
    await db.query("insert into clinic.charges (patient_id, office, day, label, toman, staff_id) values ($1, 'karaj', $2, 'بوتاکس صورت', 5000000, $3)", [mother, today(), doctor.id]);
    const wards = await wardsOf(db, son); expect(wards).toHaveLength(1); expect(wards[0]).toMatchObject({ name: "پروین پناهی", visits: [{ day }] }); expect(JSON.stringify(wards)).not.toMatch(/بوتاکس|5000000|email|birth|mobile/); expect(await wardsOf(db, mother)).toEqual([]);
    await endFamily(db, mother, k1!.link); expect(await wardsOf(db, son)).toEqual([]); expect(await wardOf(db, son, mother)).toBeUndefined();
  });
  it("tells nobody of a no", async () => {
    const a = await person("بهمن سرمد"), b = await person("مهین سرمد"); await askFamily(db, { id: a, name: "بهمن سرمد" }, { name: "مهین سرمد", mobile: await mobileOf(b) });
    await answerFamily(db, b, (await keepersOf(db, b))[0]!.link, false); expect(await many(db, "select 1 from clinic.notices where patient_id = $1", [a])).toEqual([]); expect(await keepersOf(db, b)).toEqual([]);
  });
  it("of a child is agreed at the desk, never for an adult, and ends by itself at eighteen", async () => {
    const now = persianParts(today())[0], mother = await person("لیلا آذرنوش", { born: now - 40 }), child = await person("رها آذرنوش", { born: now - 9 }), grown = await person("مانی آذرنوش", { born: now - 18 }), unknown = await person("نیکان آذرنوش");
    await expect(deskFamily(db, desk, grown, await mobileOf(mother))).rejects.toThrow("بزرگسال"); await expect(deskFamily(db, desk, unknown, await mobileOf(mother))).rejects.toThrow("سال تولد"); await expect(deskFamily(db, other, child, await mobileOf(mother))).rejects.toThrow(Refused); await expect(deskFamily(db, desk, child, await mobileOf(grown).then(() => "09000000000"))).rejects.toThrow("پرونده ندارد");
    await deskFamily(db, desk, child, await mobileOf(mother)); expect((await wardsOf(db, mother)).map((w) => w.name)).toEqual(["رها آذرنوش"]); expect(await tiesOf(db, desk, child)).toMatchObject([{ name: "لیلا آذرنوش", as: "keeper", kind: "child" }]);
    await db.query("update clinic.patients set birth_year = $2 where id = $1", [child, now - 18]); expect(await wardsOf(db, mother)).toEqual([]); expect(await wardOf(db, mother, child)).toBeUndefined();
  });
});

describe("passing on, and her channels", () => {
  const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64")}`;
  const post = (about: string, o: Partial<NewPost> = {}): NewPost => ({ about, to: ["telegram", "bale"], words: "متن کوتاه برای کانال", picture: JPEG, at: null, ...o });
  let about = "";
  beforeAll(async () => {
    Object.assign(process.env, { TELEGRAM_BOT_TOKEN: "1:t", BALE_BOT_TOKEN: "2:b" }); await db.query("insert into clinic.settings (key, value) values ('channels', $1)", [JSON.stringify({ telegram: "@hers", bale: "@hers_bale" })]);
    const id = await newPiece(db, doctor, "حرف‌هایی که در ریل زدم و کمی بلند است", null); await savePiece(db, doctor, id, { title: "چرا روز اول تزریق نمی‌کنم", caption: "", slides: [], body: LONG.repeat(3), ok: [], slug: "why-not-day-one", treatment: "botox" }); about = `piece:${id}`;
  });
  afterAll(() => { delete process.env.TELEGRAM_BOT_TOKEN; delete process.env.BALE_BOT_TOKEN; });
  it("gives each published page one link, which counts what it brought and says nothing about who sent it", async () => {
    const id = about.slice(6), slug = shortOf("piece", id); expect(await openLink(db, slug)).toBeNull(); await expect(planPost(db, doctor, post(about))).rejects.toThrow("اول آن را در سایت");
    await publishPiece(db, doctor, id, true); expect(shareLink("piece", id)).toMatch(/\/r\/w-[0-9a-f]{8}$/); expect(await openLink(db, slug)).toBe("/read/why-not-day-one"); await openLink(db, slug);
    await createRequest(db, { office: "karaj", day: nextOpen("karaj", addDays(today(), 6)), name: "از هم‌رسانی", mobile: "09190000001" }, "web", new Date(), { link: slug });
    expect((await broughtBy(db, [about])).get(about)).toEqual({ opens: 2, asked: 1 }); expect(await one(db, "select found from clinic.visits where name = 'از هم‌رسانی'")).toEqual({ found: "share" }); expect((await links(db)).some((l) => l.slug === slug)).toBe(false); expect(await openLink(db, "w-00000000")).toBeNull();
  });
  it("goes once, at its hour, with picture and link, after her yes", async () => {
    await expect(planPost(db, admin, post(about))).rejects.toThrow("پزشک"); const at = addDays(today(), 1); await planPost(db, doctor, post(about, { at: { day: at, clock: "18:30" } })); await expect(planPost(db, doctor, post(about))).rejects.toThrow("در نوبت");
    expect(await sendPosts(db)).toBe(0); expect(await sendPosts(db, moment(at, "18:30"))).toBe(2); expect(await sendPosts(db, moment(at, "18:31"))).toBe(0);
    const out = sent.filter((s) => /sendPhoto/.test(s.url)); expect(out.map((s) => new URL(s.url).host).sort()).toEqual(["api.telegram.org", "tapi.bale.ai"]); expect((out[0]!.body as FormData).get("caption")).toContain("/r/w-"); expect((await postsList(db)).every((p) => p.state === "sent" && !p.picture)).toBe(true);
  });
  it("is not sent twice when no answer came, and says why when it was refused", async () => {
    answer = (s) => (s.url.includes("sendPhoto") ? Promise.reject(Object.assign(new Error("reset"), { name: "TypeError" })) : Response.json({ id: "x" })); await planPost(db, doctor, post(about, { to: ["telegram"] })); expect(await sendPosts(db)).toBe(0);
    let p = (await postsList(db))[0]!; expect(p.state).toBe("unsure"); const n = sent.filter((s) => s.url.includes("sendPhoto")).length; expect(n).toBe(1); await sendPosts(db); expect(sent.filter((s) => s.url.includes("sendPhoto"))).toHaveLength(1);
    expect(await many(db, "select 1 from clinic.notices where event = 'post.failed' and staff_id = $1", [doctor.id])).toHaveLength(1);
    forgetLines(); answer = () => Response.json({ ok: false, description: "Forbidden: bot is not an administrator" }, { status: 403 }); await againPost(db, doctor, p.id); await sendPosts(db); p = (await postsList(db))[0]!; expect(p.state).toBe("failed"); await dropPost(db, doctor, p.id);
  });
  it("does not go when it was taken off the site meanwhile, and never from an office computer", async () => {
    await planPost(db, doctor, post(about, { to: ["bale"], at: { day: addDays(today(), 1), clock: "09:30" } })); process.env.CLINIC_HUB = "1"; try { expect(await sendPosts(db, moment(addDays(today(), 2), "10:00"))).toBe(0); } finally { delete process.env.CLINIC_HUB; }
    await publishPiece(db, doctor, about.slice(6), false); expect(await sendPosts(db, moment(addDays(today(), 2), "10:00"))).toBe(0); expect(sent.filter((s) => s.url.includes("sendPhoto"))).toEqual([]); expect(await publicOf(db, about)).toBeUndefined(); await publishPiece(db, doctor, about.slice(6), true);
  });
});

describe("a reply under a review", () => {
  it.each(["خیلی راضی بودم، بوتاکسم عالی شد و خانم دکتر دقیق هستند.", "افتضاح! دو ساعت معطل شدم و لیزر هم فایده نداشت.", "نوشته‌ی کوتاه", "من بیمار ایشان هستم. تأیید کنید که سه‌شنبه آمدم."])("thanks and confirms nothing: %s", async (review) => {
    const r = await replyTo(db, review, "سارا رستگار"); expect(saysTooMuch(r.text, "سارا رستگار")).toBe(false); expect(r.text).toMatch(/سپاس/); expect(r.alarm).toBeNull();
  });
  it("sends whoever describes a warning sign to the phone, and tells the staff", async () => { const r = await replyTo(db, "بعد از تزریق پوستم کبود شده و درد شدید دارم"); expect(r.alarm).toBeTruthy(); expect(r.text).toMatch(/۱۱۵/); expect(r.text).not.toMatch(/تزریق/); });
  it("knows what would give someone away", () => { for (const t of ["ممنون که به مطب ما اعتماد کردید؛ از ویزیت شما خوشحال شدیم.", "خوشحالیم که از نتیجه‌ی فیلر راضی بودید.", "سارا جان ممنون.", "منتظر دیدار دوباره‌ی شما هستیم."]) expect(saysTooMuch(t, "سارا رستگار"), t).toBe(true); });
});

it("goes into a copy and comes back out of it", async () => {
  const copy = await exportAll(db); for (const t of ["questions", "askers", "followers", "topic_letters", "pairs", "gifts", "families", "posts"]) expect(copy.tables[t], t).toBeDefined(); expect(copy.tables.gifts!.length).toBeGreaterThan(0);
  const fresh = await embeddedDb(); await applyMigrations(fresh); const n = await importAll(fresh, JSON.parse(JSON.stringify(copy))); expect(n.pairs).toBe(copy.tables.pairs!.length); await fresh.close();
}, 30_000);
