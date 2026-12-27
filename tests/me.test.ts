/** The patient's own door: what opens it, what does not, and what each way in may see. */
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handCard, join, makeCards, cardsIn, saveRules, clubRules } from "@/lib/club";
import { one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { askErase, askMyCode, chooseMine, choosable, comingOf, enterByCard, mineBy, passMyCode, receiptsOf } from "@/lib/me";
import { applyMigrations } from "@/lib/migrate";
import { endPass } from "@/lib/passes";
import { addPatient } from "@/lib/patients";
import type { Staff } from "@/lib/staff";

describe("the patient's own page", () => {
  let db: Db, doctor: Staff, mail: Server; const sent: { to: string[]; subject: string }[] = [];
  const codeTo = (to: string) => /\d{6}/.exec(sent.filter((x) => x.to[0] === to).at(-1)!.subject)![0];
  let n = 100;
  const person = async (name: string, email: string | null, mobile = `09120000${n++}`) => { const id = await addPatient(db, doctor, "karaj", { name, mobile, birth_year: null }); if (email) await db.query("update clinic.patients set email = $2 where id = $1", [id, email]); return { id, mobile }; };
  beforeAll(async () => {
    process.env.CLINICAL_RECORDS = "on";
    mail = createServer((q, r) => { let b = ""; q.on("data", (x) => (b += x)).on("end", () => { sent.push(JSON.parse(b)); r.end('{"id":"x"}'); }); }).listen(0);
    process.env.RESEND_API_KEY = "x"; process.env.MAIL_FROM = "a@b.c";
    const f = globalThis.fetch, port = (mail.address() as { port: number }).port;
    globalThis.fetch = ((u: string, i: RequestInit) => f(String(u).replace("https://api.resend.com", `http://127.0.0.1:${port}`), i)) as typeof fetch;
    db = await embeddedDb(); await applyMigrations(db);
    doctor = { id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password) values ('دکتر آزمایشی', '09120000001', 'doctor', '{karaj,tehran}', 'x') returning id"))!.id, name: "دکتر آزمایشی", role: "doctor", offices: ["karaj", "tehran"] };
  }, 60_000);
  afterAll(() => { mail.close(); delete process.env.RESEND_API_KEY; delete process.env.MAIL_FROM; });

  it("opens with the mobile and the mailbox together", async () => {
    const p = await person("مینا صدر", "mina@mail.example");
    await askMyCode(db, p.mobile, "t1");
    await expect(passMyCode(db, "t1", "000000")).rejects.toThrow("کد درست نیست");
    await expect(passMyCode(db, "other", codeTo("mina@mail.example"))).rejects.toThrow("کد درست نیست");
    const got = await passMyCode(db, "t1", codeTo("mina@mail.example"));
    if (!("session" in got)) throw new Error("no session");
    expect(await mineBy(db, got.session)).toMatchObject({ id: p.id, scope: "full" });
    await expect(passMyCode(db, "t1", codeTo("mina@mail.example")), "a code works once").rejects.toThrow();
    await endPass(db, doctor, p.id);
    expect(await mineBy(db, got.session), "the clinic can close it everywhere").toBeUndefined();
  });
  it("tells nobody whether a number is a patient's", async () => {
    const before = sent.length, p = await person("بی ایمیل", null);
    await askMyCode(db, "09129999999", "t2"); await askMyCode(db, p.mobile, "t2");
    expect(sent.length).toBe(before);
    await expect(passMyCode(db, "t2", "123456")).rejects.toThrow("کد درست نیست");
  });
  it("stops after five wrong codes, even when the sixth is right", async () => {
    const p = await person("سارا نمونه", "sara@mail.example");
    await askMyCode(db, p.mobile, "t3"); const right = codeTo("sara@mail.example");
    for (let i = 0; i < 5; i++) await expect(passMyCode(db, "t3", String((Number(right) + 1 + i) % 1_000_000).padStart(6, "0"))).rejects.toThrow();
    await expect(passMyCode(db, "t3", right)).rejects.toThrow();
  });
  it("asks who it is when a family shares both", async () => {
    const a = await person("مادر نمونه", "home@mail.example"), b = await person("دختر نمونه", "home@mail.example", a.mobile);
    await askMyCode(db, a.mobile, "t4");
    const got = await passMyCode(db, "t4", codeTo("home@mail.example"));
    expect("people" in got && got.people.map((x) => x.name)).toEqual(["مادر نمونه", "دختر نمونه"]);
    expect(await choosable(db, "t4")).toHaveLength(2); expect(await choosable(db, "wrong")).toEqual([]);
    const c = await person("کس دیگر", "else@mail.example");
    await expect(chooseMine(db, "t4", c.id)).rejects.toThrow();
    expect(await mineBy(db, await chooseMine(db, "t4", b.id))).toMatchObject({ id: b.id });
  });
  it("opens the club, and only the club, with a card and the end of the number", async () => {
    await saveRules(db, doctor, { ...(await clubRules(db)), on: true });
    const p = await person("نرگس نمونه", null); await join(db, null, p.id, { news: false });
    const [card] = await cardsIn(db, await makeCards(db, doctor, { kind: "member", design: "wine", n: 1, note: "" }));
    await expect(enterByCard(db, card!.number, p.mobile.slice(-4)), "a blank card").rejects.toThrow("درست نیست");
    await handCard(db, doctor, card!.code, p.id);
    await expect(enterByCard(db, card!.number, "0000")).rejects.toThrow("درست نیست");
    expect(await mineBy(db, await enterByCard(db, card!.number, p.mobile.slice(-4)))).toMatchObject({ id: p.id, scope: "club" });
    for (let i = 0; i < 6; i++) await enterByCard(db, card!.code, "0000").catch(() => {});
    await expect(enterByCard(db, card!.code, p.mobile.slice(-4)), "guessing closes it for an hour").rejects.toThrow("تلاش‌های زیادی");
  });
  it("shows visits ahead and one line for each paid day, and passes on a wish to be forgotten once", async () => {
    const p = await person("پروین نمونه", null);
    await db.query("insert into clinic.charges (patient_id, office, day, label, toman, staff_id) values ($1, 'karaj', '2026-01-05', 'ویزیت', 500000, $2), ($1, 'karaj', '2026-01-05', 'فیلر', 4000000, $2)", [p.id, doctor.id]);
    await db.query("insert into clinic.payments (patient_id, office, day, method, toman, staff_id) values ($1, 'karaj', '2026-01-05', 'pos', 4000000, $2), ($1, 'karaj', '2026-01-05', 'credit', 500000, $2)", [p.id, doctor.id]);
    expect(await receiptsOf(db, p.id)).toMatchObject([{ billed: 4_500_000, paid: 4_000_000, credit: 500_000 }]);
    expect(await comingOf(db, p.id)).toEqual([]);
    const m = { id: p.id, name: "پروین نمونه", mobile: p.mobile, email: null, office: "karaj" as const, news: false, scope: "full" as const };
    await askErase(db, m); await askErase(db, m);
    expect(await one(db, "select count(*)::int as n, min(need) as need from clinic.messages where patient_id = $1", [p.id])).toEqual({ n: 1, need: "doctor" });
  });
});
