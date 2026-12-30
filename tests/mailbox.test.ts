/** Letters people write back: what is read from them, who is believed, and how they are answered. */
import { createHmac } from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { many, one, type Db } from "@/lib/db";
import { connect, fromResend, isMailbox, sweepLetters, takeLetter } from "@/lib/inbound";
import { closeMessage, letterOf, messages } from "@/lib/inbox";
import { byMachine, enclosures, forUs, nameIn, ownWords, plain, readable, type Letter } from "@/lib/mailbox";
import { forgetLines } from "@/lib/line";
import { followupLetter } from "@/lib/mail";
import { addPatient } from "@/lib/patients";
import { embeddedDb } from "@/lib/embedded";
import { applyMigrations } from "@/lib/migrate";
import { Refused } from "@/lib/refused";
import type { Staff } from "@/lib/staff";

const refused = (p: Promise<unknown>) => expect(p).rejects.toBeInstanceOf(Refused);
async function practice(): Promise<{ db: Db; doctor: Staff; desk: Staff }> {
  const db = await embeddedDb();
  await applyMigrations(db);
  const add = async (name: string, mobile: string, role: Staff["role"], where: Staff["offices"]): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password) values ($1, $2, $3, $4, 'x') returning id", [name, mobile, role, where]))!.id, name, role, offices: where });
  return { db, doctor: await add("دکتر آزمایشی", "09120000001", "doctor", ["karaj", "tehran"]), desk: await add("دستیار کرج", "09120000002", "assistant", ["karaj"]) };
}

const ME = "clinic@example.com";
const letter = (o: Partial<Letter> = {}): Letter => ({ id: "l1", from: "mina@mail.example", to: [ME], cc: [], subject: "Re: نوبت شما", text: "سلام", html: null, headers: { from: "Mina Sadr <mina@mail.example>" }, message_id: "<m1@mail.example>", created_at: new Date().toISOString(), authentication: { spf: "pass", dkim: "pass", dmarc: "pass" }, attachments: [], ...o });

type Sent = { url: string; method: string; body: Record<string, never>; headers: Record<string, string> };
let sent: Sent[] = [], box: Record<string, Letter> = {}, down = false;
beforeEach(() => {
  sent = []; box = {}; down = false; forgetLines();
  Object.assign(process.env, { RESEND_API_KEY: "k", MAIL_FROM: `مطب <${ME}>`, CLINICAL_RECORDS: "on" });
  vi.stubGlobal("fetch", async (u: string, init: RequestInit = {}) => {
    const url = String(u), s = { url, method: init.method ?? "GET", body: typeof init.body === "string" ? JSON.parse(init.body) : {}, headers: (init.headers ?? {}) as Record<string, string> };
    sent.push(s);
    if (down) return new Response("{}", { status: 503 });
    if (url.includes("/emails/receiving?")) return Response.json({ data: Object.values(box) });
    const got = /\/emails\/receiving\/([^/?]+)$/.exec(url);
    if (got) return box[got[1]!] ? Response.json(box[got[1]!]) : new Response("{}", { status: 404 });
    if (url.endsWith("/webhooks")) return Response.json({ id: `w${sent.length}`, signing_secret: `whsec_${Buffer.from("top secret").toString("base64")}` });
    return Response.json({ id: `e${sent.length}` });
  });
});
afterEach(() => { vi.unstubAllGlobals(); for (const k of ["RESEND_API_KEY", "MAIL_FROM"]) delete process.env[k]; });

describe("reading a letter", () => {
  it("keeps what the person wrote and leaves out the letter they answer", () => {
    const quoted = `> سلام مینا،\n> اگر یکی از این‌ها را دارید، منتظر جواب نمانید: درد شدید، تاری دید.`;
    expect(ownWords(letter({ text: `ممنون، خوبم.\n\nOn Sun, Dec 27, 2026 at 4:00 PM مطب <${ME}> wrote:\n\n${quoted}` }))).toBe("ممنون، خوبم.");
    expect(ownWords(letter({ text: `ممنون، خوبم.\r\n\r\nOn Sun, Dec 27, 2026 at 4:00 PM مطب دکتر مریم\r\n<${ME}> wrote:\r\n${quoted}` }))).toBe("ممنون، خوبم.");
    expect(ownWords(letter({ text: `ممنون.\n\nدر تاریخ یکشنبه ۲۷ دسامبر، مطب <${ME}> نوشت:\n${quoted}` }))).toBe("ممنون.");
    expect(ownWords(letter({ text: `ممنون.\n\n________________________________\nFrom: مطب <${ME}>\nSent: Sunday\nسلام مینا،` }))).toBe("ممنون.");
    expect(ownWords(letter({ text: `ممنون.\n\nFrom: مطب <${ME}>\nSubject: x\n\nدرد شدید` }))).toBe("ممنون.");
  });
  it("never loses a sentence of theirs that only looks like ours", () => {
    expect(ownWords(letter({ text: `در ناحیه‌ی لب درد دارم\nOn Sun, Dec 27, 2026 مطب <${ME}> wrote:\n> سلام` }))).toBe("در ناحیه‌ی لب درد دارم");
    expect(ownWords(letter({ text: `> سؤال شما\nجواب من زیر آن است` }))).toBe("جواب من زیر آن است");
    expect(ownWords(letter({ text: `به ${ME} نوشتم و جواب نگرفتم` }))).toContain("جواب نگرفتم");
  });
  it("drops our own warning sentence even when nothing marks it as a quotation", () => {
    expect(ownWords(letter({ text: "خوبم\nاگر یکی از این‌ها را دارید، منتظر جواب نمانید و همین حالا تماس بگیرید: درد شدید، تاری دید." }))).toBe("خوبم");
  });
  it("puts a new subject before the words, and not one that only repeats ours", () => {
    expect(ownWords(letter({ subject: "سؤال درباره‌ی لیزر", text: "چند جلسه؟" }))).toBe("سؤال درباره‌ی لیزر\nچند جلسه؟");
    expect(ownWords(letter({ subject: "RE: نوبت شما", text: "چند جلسه؟" }))).toBe("چند جلسه؟");
  });
  it("reads letters that have only a page", () => {
    expect(plain("<style>p{}</style><p>سلام&nbsp;دکتر</p><div>خط&zwnj;ها &lt;۲&gt; &#1605;</div><blockquote>درد شدید</blockquote>")).toBe("سلام دکتر\nخط\u200cها <۲> م");
    expect(ownWords(letter({ text: null, html: `<div dir="rtl">خوبم</div><div class="gmail_quote"><div>On Sun, Dec 27 2026 مطب &lt;${ME}&gt; wrote:<br></div><blockquote><p>تاری دید</p></blockquote></div>` }))).toBe("خوبم");
  });
  it("reads names written the old way", () => {
    const b = Buffer.from("مینا صدر").toString("base64");
    expect(readable(`=?UTF-8?B?${b}?=`)).toBe("مینا صدر");
    expect(readable("=?utf-8?Q?=D9=85=DB=8C?= =?utf-8?Q?=D9=86=D8=A7_a?=")).toBe("مینا a");
    expect(nameIn(letter({ headers: { From: `=?UTF-8?B?${b}?= <mina@mail.example>` } }))).toBe("مینا صدر، mina@mail.example");
    expect(nameIn(letter({ headers: { from: "doctor@other.example <mina@mail.example>" } }))).toBe("mina@mail.example");
  });
  it("tells people from machines, and our address from others", () => {
    expect(byMachine(letter())).toBe(false);
    expect(byMachine(letter({ headers: { "auto-submitted": "no" } }))).toBe(false);
    for (const l of [letter({ from: "MAILER-DAEMON@x.example" }), letter({ from: "no-reply@shop.example" }), letter({ from: ME }), letter({ headers: { "Auto-Submitted": "auto-replied" } }), letter({ headers: { "List-Unsubscribe": "<x>" } }), letter({ headers: { precedence: "bulk" } }), letter({ from: "" })]) expect(byMachine(l)).toBe(true);
    expect([forUs(letter()), forUs(letter({ to: [`Clinic <${ME.toUpperCase()}>`] })), forUs(letter({ to: ["info@example.com"] })), forUs(letter({ to: [], received_for: [ME] }))]).toEqual([true, true, false, true]);
  });
  it("shows pictures and papers, not signatures or anything that runs", () => {
    const a = (id: string, content_type: string, size = 90_000, content_disposition = "attachment") => ({ id, filename: id, content_type, size, content_disposition });
    expect(enclosures(letter({ attachments: [a("a", "image/jpeg"), a("b", "application/pdf"), a("c", "image/svg+xml"), a("d", "text/html"), a("e", "image/png", 4000, "inline"), a("f", "image/png", 90_000, "inline")] })).map((x) => x.id)).toEqual(["a", "b", "f"]);
  });
});

describe("letters in the list", () => {
  let db: Db, doctor: Staff, desk: Staff, patient: string;
  beforeAll(async () => {
    ({ db, doctor, desk } = await practice());
    patient = await addPatient(db, doctor, "karaj", { name: "مینا صدر", mobile: "09120000051", birth_year: null });
    await db.query("update clinic.patients set email = 'Mina@mail.example' where id = $1", [patient]);
  }, 60_000);
  const inbox = () => messages(db, doctor, "open");

  it("believes only calls signed with the secret Resend gave", async () => {
    await refused(connect(db, desk, "email"));
    await connect(db, doctor, "email");
    expect(sent.find((s) => s.url.endsWith("/webhooks"))!.body).toEqual({ endpoint: expect.stringMatching(/\/api\/inbox\/email$/), events: ["email.received", "email.bounced", "email.complained"] });
    const at = String(Math.floor(Date.now() / 1000)), raw = "{}", sign = (t: string, body = raw, key = "top secret") => `v1,${createHmac("sha256", key).update(`msg.${t}.${body}`).digest("base64")}`;
    const h = (sig: string, t = at) => new Headers({ "svix-id": "msg", "svix-timestamp": t, "svix-signature": sig }), old = String(Number(at) - 900);
    expect(await Promise.all([isMailbox(db, raw, h(`v1,AAAA ${sign(at)}`)), isMailbox(db, `${raw} `, h(sign(at))), isMailbox(db, raw, h(sign(at, raw, "other"))), isMailbox(db, raw, h(sign(old), old)), isMailbox(db, raw, new Headers())])).toEqual([true, false, false, false, false]);
    sent = [];
    await connect(db, doctor, "email");
    expect(sent.filter((s) => s.method === "DELETE")).toHaveLength(1);
  });
  it("keeps a letter once, ties it to the record, and answers in the same conversation", async () => {
    box.a1 = letter({ id: "a1", text: "می‌شود نوبتم را عوض کنید؟", headers: { from: "Mina <mina@mail.example>", references: "<ours@example.com>" }, attachments: [{ id: "f", filename: "x.jpg", content_type: "image/jpeg", size: 50_000 }] });
    const event = { type: "email.received", data: { email_id: "a1" } };
    await fromResend(db, event); await fromResend(db, event); await sweepLetters(db);
    await fromResend(db, { type: "email.delivered", data: { email_id: "zz" } });
    const [m, ...more] = await inbox();
    expect([m!.channel, m!.who, m!.body, m!.patient_id, m!.need, more.length]).toEqual(["email", "Mina، mina@mail.example", "می‌شود نوبتم را عوض کنید؟\n۱ پیوست دارد.", patient, "assistant", 0]);
    expect(await letterOf(db, desk, m!.id)).toBe("a1");
    sent = [];
    expect(await closeMessage(db, desk, m!.id, "بله، شنبه ساعت ۱۷ خوب است؟")).toBe(true);
    const out = sent.find((s) => s.method === "POST" && s.url.endsWith("/emails"))!;
    expect(out.body).toMatchObject({ to: ["mina@mail.example"], subject: "Re: نوبت شما", text: "بله، شنبه ساعت ۱۷ خوب است؟", headers: { "In-Reply-To": "<m1@mail.example>", References: "<ours@example.com> <m1@mail.example>" } });
    expect((out.body as unknown as { headers: object }).headers).not.toHaveProperty("Auto-Submitted");
    expect(await inbox()).toHaveLength(0);
  });
  it("answers a warning sign at once, but not to an address that is not the sender's", async () => {
    box.w1 = letter({ id: "w1", text: "بعد از فیلر لبم سفید شده و درد دارم" });
    await takeLetter(db, "w1");
    const auto = sent.find((s) => s.method === "POST" && s.url.endsWith("/emails"))!;
    expect(auto.body).toMatchObject({ to: ["mina@mail.example"], headers: { "Auto-Submitted": "auto-replied" } });
    expect((await inbox())[0]).toMatchObject({ need: "doctor", delivered_at: expect.any(Date) });
    sent = [];
    box.w3 = letter({ id: "w3", text: "هنوز درد شدید دارم" });
    await takeLetter(db, "w3");
    expect(sent.filter((s) => s.method === "POST" && s.url.endsWith("/emails"))).toHaveLength(0);
    box.w2 = letter({ id: "w2", from: "sara@mail.example", text: "نفسم تنگ شده", authentication: { dmarc: "fail" } });
    await takeLetter(db, "w2");
    expect(sent.filter((s) => s.method === "POST" && s.url.endsWith("/emails"))).toHaveLength(0);
    expect((await inbox()).find((m) => m.thread === "sara@mail.example")).toMatchObject({ need: "doctor", delivered_at: null });
    await db.query("update clinic.messages set status = 'done'");
  });
  it("does not take a borrowed address for the patient", async () => {
    box.b1 = letter({ id: "b1", text: "پرونده‌ام را بفرستید", authentication: { dmarc: "unknown" } });
    await takeLetter(db, "b1");
    expect((await inbox()).map((m) => m.patient_id)).toEqual([null]);
    await db.query("update clinic.messages set status = 'done'");
  });
  it("is not alarmed by our own letter coming back", async () => {
    await followupLetter(db, { id: "x", name: "مینا", email: "mina@mail.example" });
    const ours = (await one<{ body: string }>(db, "select body from clinic.outbox where kind = 'followup' order by created_at desc limit 1"))!.body;
    for (const [i, text] of [`خوبم، ممنون.\n\nOn Sun, Dec 27, 2026 مطب <${ME}> wrote:\n${ours.split("\n").map((x) => `> ${x}`).join("\n")}`, `خوبم، ممنون.\n\n${ours}`].entries()) {
      box[`q${i}`] = letter({ id: `q${i}`, text });
      await takeLetter(db, `q${i}`);
    }
    expect((await inbox()).map((m) => m.need)).toEqual(["assistant", "assistant"]);
    await db.query("update clinic.messages set status = 'done'");
  });
  it("leaves machines, other names on the domain and floods alone", async () => {
    box.n1 = letter({ id: "n1", headers: { "Auto-Submitted": "auto-replied" } });
    box.n2 = letter({ id: "n2", to: ["info@example.com"] });
    expect([await takeLetter(db, "n1"), await takeLetter(db, "n2"), await takeLetter(db, "gone")]).toEqual([false, false, false]);
    for (let i = 0; i < 25; i++) { box[`f${i}`] = letter({ id: `f${i}`, from: "flood@mail.example" }); await takeLetter(db, `f${i}`); }
    expect(await many(db, "select 1 from clinic.messages where thread = 'flood@mail.example'")).toHaveLength(20);
    await db.query("update clinic.messages set status = 'done'");
  });
  it("is told again when Resend could not be read", async () => {
    down = true;
    await expect(takeLetter(db, "a9")).rejects.toThrow();
    await sweepLetters(db);
  });
  it("keeps no words where health records may not be kept", async () => {
    delete process.env.CLINICAL_RECORDS;
    box.h1 = letter({ id: "h1", from: "nora@mail.example", text: "بعد از بوتاکس سردرد دارم", headers: {} });
    await takeLetter(db, "h1");
    const [m] = await inbox();
    expect(m!.body).toBe("متن این ایمیل اینجا نگه داشته نمی‌شود.");
    expect(JSON.stringify(await many(db, "select * from clinic.messages where id = $1", [m!.id]))).not.toContain("سردرد");
    await closeMessage(db, doctor, m!.id, "تماس می‌گیریم.");
    expect(await one(db, "select reply from clinic.messages where id = $1", [m!.id])).toEqual({ reply: "پاسخ فرستاده شد." });
  });
});
