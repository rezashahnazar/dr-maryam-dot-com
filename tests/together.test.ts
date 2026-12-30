/** The doors of what people do together with the site: what an address answers to a stranger, to a program and to the wrong person, and what the pages behind private links show. */
import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: () => {} }));
vi.mock("server-only", () => ({}));
vi.mock("site-fonts", () => ({ fontClass: "", licensed: false }));
vi.mock("next/navigation", async (real) => ({ ...(await real<object>()), useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
const jar = new Map<string, { value: string; options: Record<string, unknown> }>();
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: (n: string) => jar.get(n), set: (n: string, value: string, options: Record<string, unknown>) => void jar.set(n, { value, options }) }) }));

import { POST as following } from "@/app/api/news/[key]/route";
import { POST as question } from "@/app/api/question/route";
import { POST as follow } from "@/app/api/follow/route";
import { POST as gift } from "@/app/api/gift/route";
import { POST as visits } from "@/app/api/visits/route";
import FollowPage from "@/app/follow/[id]/page";
import { comeIn } from "@/app/f/actions";
import Invited from "@/app/f/[invite]/page";
import GiftPage from "@/app/gift/[key]/page";
import With from "@/app/with/[key]/page";
import { comeAlong } from "@/app/with/actions";
import { START } from "@/content/club";
import { partIds } from "@/content/community";
import { join, memberOf, nameInvite, saveRules } from "@/lib/club";
import { communityTools } from "@/lib/community-tools";
import { setPart } from "@/lib/community";
import { addDays, nextOpen, today } from "@/lib/days";
import { many, one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { giftsList, payGift } from "@/lib/gifts";
import { applyMigrations } from "@/lib/migrate";
import { publishAnswer, questionsIn, saveAnswer } from "@/lib/questions";
import { setOnline } from "@/lib/schedule";
import type { Staff } from "@/lib/staff";
import { toolsHere } from "@/lib/tools";

const shared = globalThis as unknown as { clinicDb?: Db };
let db: Db, doctor: Staff, desk: Staff, admin: Staff, n = 0;
/** Exactly these are open. */
const only = async (...on: string[]) => { for (const p of partIds) await setPart(db, doctor, p, on.includes(p)); };
const page = async (node: ReactNode) => { const s = await renderToReadableStream(node, { onError: (e) => { throw e; } }); await s.allReady; return (await new Response(s).text()).replace(/<script[\s\S]*?<\/script>|<!--.*?-->/g, ""); };
const post = (to: (r: Request) => Promise<Response>, body: unknown, head: Record<string, string> = {}) => to(new Request("https://www.dr-maryam.com/api/x", { method: "POST", headers: { "content-type": "application/json", host: "www.dr-maryam.com", "x-forwarded-for": `10.0.0.${++n}`, "user-agent": "t", ...head }, body: JSON.stringify(body) }));
const key = (k: string) => ({ params: Promise.resolve({ key: k }) });
const rows = async (table: string) => (await one<{ n: number }>(db, `select count(*)::int as n from clinic.${table}`))!.n;
const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const wentTo = async (work: Promise<unknown>) => { const e = await work.then(() => null, (x: { digest?: string }) => x); return e?.digest?.split(";")[2]; };

beforeAll(async () => {
  Object.assign(process.env, { CLINICAL_RECORDS: "on", RESEND_API_KEY: "k", MAIL_FROM: "clinic@example.com", DATABASE_URL: "postgres://nowhere" });
  db = await embeddedDb(); await applyMigrations(db); shared.clinicDb = db;
  const staff = async (name: string, role: Staff["role"]): Promise<Staff> => ({ id: (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password) values ($1, $2, $3, '{karaj,tehran}', 'x') returning id", [name, `0912900000${++n}`, role]))!.id, name, role, offices: ["karaj", "tehran"] }) as Staff;
  doctor = await staff("دکتر آزمایشی", "doctor"); desk = await staff("دستیار", "assistant"); admin = await staff("مدیر", "admin");
  for (const [o, days] of [["karaj", ["Sat", "Sun", "Tue"]], ["tehran", ["Mon", "Wed"]]] as const) for (const d of days) await db.query("insert into clinic.hours (office, weekday, opens, closes) values ($1, $2, '13:00', '20:00')", [o, d]);
  await db.query("update clinic.staff set email_ok = now()"); await setOnline(db, doctor, true);
  await saveRules(db, doctor, { ...START, on: true, friend: { giver: 300_000, guest: 100_000 } });
}, 60_000);
afterAll(async () => { delete shared.clinicDb; delete process.env.DATABASE_URL; });
beforeEach(async () => { jar.clear(); await only("ask", "topics", "pair", "invite", "gifts", "family", "posts", "reviews"); vi.stubGlobal("fetch", async () => Response.json({ id: "m" })); });

describe("asking the doctor, over the wire", () => {
  it("answers a warning sign with the phone before anything else, even when closed, and keeps nothing", async () => {
    await only(); const before = await rows("questions");
    for (const body of ["بعد از فیلر لبم سفید شده و خیلی درد دارد", "نمی‌تونم نفس بکشم صورتم باد کرده"]) { const r = await post(question, { body, email: "x@example.com" }), j = (await r.json()) as { kind: string; text: string }; expect(r.status).toBe(200); expect(j.kind).toBe("warning"); expect(j.text).toMatch(/۱۱۵|تماس/); }
    expect(await rows("questions")).toBe(before); expect(await rows("askers")).toBe(0);
    const shut = await post(question, { body: "برای خشکی دست در زمستان چه کار کنم؟" }); expect(shut.status).toBe(422);
  });
  it("lets no other site and no program in, and tells the program nothing", async () => {
    const before = await rows("questions"), body = "برای خشکی دست در زمستان چه کار کنم؟";
    expect((await post(question, { body }, { "sec-fetch-site": "cross-site" })).status).toBe(403); expect(await (await post(question, { body, website: "x" })).json()).toEqual({ kind: "saved", mail: false });
    for (const junk of [null, [], "x", { body: 5 }, { body: "" }]) expect((await post(question, junk)).status).toBe(422);
    expect(await rows("questions")).toBe(before);
  });
  it("answers with nothing but that it was kept, and an answer page names nobody who asked", async () => {
    const r = await post(question, { body: "من سارا رستگار هستم، ۰۹۱۲۳۴۵۶۷۸۹. برای خشکی دست در زمستان چه کار کنم؟", email: "sara@example.com" }), said = await r.text(); expect(JSON.parse(said)).toEqual({ kind: "saved", mail: true }); expect(r.headers.get("cache-control")).toBe("no-store");
    const [q] = await questionsIn(db, doctor); expect(JSON.stringify(q)).not.toMatch(/رستگار|0912|۰۹۱۲|sara@/);
    await saveAnswer(db, doctor, q!.id, { title: "برای خشکی دست در زمستان چه کار کنم؟", answer: "دست را با آب ولرم بشویید و بلافاصله مرطوب‌کننده بزنید. اگر ترک خورد یا خارش داشت، معاینه لازم است.", topic: "skin", treatment: "", slug: "dry-hands", ok: [] }); await publishAnswer(db, doctor, q!.id, true);
    const { default: Answer } = await import("@/app/(site)/ask/[slug]/page"), html = await page(createElement(Answer, { params: Promise.resolve({ slug: "dry-hands" }) }));
    expect(html).toContain("آب ولرم"); expect(html).not.toMatch(/رستگار|sara@|نفر پرسیده/);
  });
});

describe("following, over the wire", () => {
  it("says the same to a known and an unknown address, and the way out needs a press", async () => {
    const a = await (await post(follow, { email: "f@example.com", topic: "acne" })).text(), id = (await one<{ id: string }>(db, "select id from clinic.followers where email = 'f@example.com'"))!.id;
    await db.query("update clinic.followers set confirmed_at = now() where id = $1", [id]); expect(await (await post(follow, { email: "f@example.com", topic: "acne" })).text()).toBe(a);
    expect((await post(follow, { email: "f@example.com", topic: "acne" }, { "sec-fetch-site": "cross-site" })).status).toBe(403); expect((await post(follow, { email: "nope", topic: "acne" })).status).toBe(422);
    // Mail programs open links by themselves, so opening changes nothing; their own button is a POST.
    const html = await page(createElement(FollowPage, { params: Promise.resolve({ id }), searchParams: Promise.resolve({}) } as never)); expect(html).toContain("جوش"); expect(html).not.toContain("f@example.com");
    expect(await one(db, "select left_at from clinic.followers where id = $1", [id])).toEqual({ left_at: null });
    await following(new Request(`https://www.dr-maryam.com/api/news/${id}`, { method: "POST" }), key(id)); expect((await one<{ left_at: Date | null }>(db, "select left_at from clinic.followers where id = $1", [id]))!.left_at).not.toBeNull();
  });
});

describe("a booking for two, over the wire", () => {
  const day = nextOpen("karaj", addDays(today(), 5));
  it("gives a link only to whoever booked, and after an answer the page shows nothing any more", async () => {
    const r = await post(visits, { office: "karaj", day, clock: "15:00", name: "سارا رستگار", mobile: "09121112233", together: "1", as: "سارا" }), made = (await r.json()) as { with: string; visit: string }; expect(r.status).toBe(201); expect(made.with).toMatch(/^[a-z0-9]{16,32}$/);
    const open = await page(createElement(With, key(made.with))); expect(open).toContain("سارا"); expect(open).toContain("۱۵:۲۰"); expect(open).not.toMatch(/رستگار|1112233|۱۱۱۲۲۳۳/); expect(open).not.toContain(made.visit);
    const to = await wentTo(comeAlong({}, form({ key: made.with, name: "الهام کیانی", mobile: "09123334455", email: "", lang: "fa" }))), second = (await one<{ id: string }>(db, "select id from clinic.visits where name = 'الهام کیانی'"))!.id; expect(to).toBe(`/visit/${second}`);
    const after = await page(createElement(With, key(made.with))); expect(after).not.toMatch(/الهام|کیانی|سارا|۱۵:۲۰/); expect(after).not.toContain(second);
  });
  it("is an ordinary booking where it is switched off", async () => {
    await only(); const r = await post(visits, { office: "karaj", day, clock: "17:00", name: "مینا صدر", mobile: "09121112244", together: "1", as: "مینا" }); expect(r.status).toBe(201); expect(await r.json()).not.toHaveProperty("with");
  });
});

describe("an invitation, over the wire", () => {
  it("names only what its owner wrote, remembers the friend's own choice, and hands it to the booking alone", async () => {
    const id = (await one<{ id: string }>(db, "insert into clinic.patients (name, mobile, office, created_by) values ('پریسا مهرآیین', '09135550001', 'karaj', $1) returning id", [doctor.id]))!.id; await join(db, doctor, id, { news: false }); const code = (await memberOf(db, id))!.invite;
    const bare = await page(createElement(Invited, { params: Promise.resolve({ invite: code }) })); expect(bare).not.toMatch(/پریسا|مهرآیین|0913/); await nameInvite(db, id, "پریسا"); expect(await page(createElement(Invited, { params: Promise.resolve({ invite: code }) }))).toMatch(/پریسا(?!.*مهرآیین)/s);
    // Someone who guesses reads the same page as someone whose invitation was taken back.
    expect(await page(createElement(Invited, { params: Promise.resolve({ invite: "zzzzzz" }) }))).not.toContain("زودتر از موعد");
    expect(await wentTo(comeIn(form({ code })))).toBe("/book#from=friend"); expect(jar.get("friend")).toMatchObject({ value: `${code}.0`, options: { httpOnly: true, path: "/api/visits", sameSite: "lax" } }); await wentTo(comeIn(form({ code, tell: "1" }))); expect(jar.get("friend")!.value).toBe(`${code}.1`);
    jar.clear(); expect(await wentTo(comeIn(form({ code: "zzzzzz", tell: "1" })))).toBe("/book"); expect(jar.has("friend")).toBe(false);
    const day = nextOpen("karaj", addDays(today(), 8)), ok = async (cookie: string, mobile: string, clock: string) => { const r = await post(visits, { office: "karaj", day, clock, name: "مهمان تازه", mobile }, { cookie }), { visit } = (await r.json()) as { visit: string }; return one(db, "select friend, friend_ok from clinic.visits where id = $1", [visit]); };
    expect(await ok(`friend=${code}.1`, "09136660001", "14:00")).toEqual({ friend: id, friend_ok: true }); expect(await ok(`friend=${code}.0`, "09136660002", "15:00")).toEqual({ friend: id, friend_ok: false }); expect(await ok(`friend=${code}`, "09136660003", "16:00")).toEqual({ friend: id, friend_ok: null });
  });
});

describe("a gift, over the wire", () => {
  const body = { toman: "۲٬۰۰۰٬۰۰۰", design: "wine", for_name: "نازنین", from_name: "بهاره", words: "تولدت مبارک", send_on: today(), to_email: "", buyer_name: "بهاره شکیبا", buyer_mobile: "09124440001" };
  it("gives the giver an address, and the one it is for nothing before it was paid", async () => {
    const { design } = (await one<{ design: string }>(db, "select design from clinic.gift_cards limit 1").catch(() => undefined)) ?? { design: body.design }, r = await post(gift, { ...body, design }), { own } = (await r.json()) as { own: string }; expect(r.status, JSON.stringify(own)).toBe(200);
    const [g] = await giftsList(db, desk), mine = await page(createElement(GiftPage, key(own))); expect(mine).toContain("نازنین"); expect(mine).not.toContain(g!.key);
    await expect(page(createElement(GiftPage, key(g!.key)))).resolves.not.toMatch(/نازنین|بهاره|تولدت/);
    await payGift(db, desk, g!.id, { office: "karaj", method: "pos" }); const open = await page(createElement(GiftPage, key(g!.key))); expect(open).toContain("تولدت مبارک"); expect(open).not.toMatch(/شکیبا|4440001|۴۴۴۰۰۰۱/); expect(open).not.toContain(own);
  });
  it("lets no other site and no program in", async () => { const before = await rows("gifts"); expect((await post(gift, body, { "sec-fetch-site": "cross-site" })).status).toBe(403); expect(await (await post(gift, { ...body, website: "x" })).json()).toEqual({ own: "" }); expect((await post(gift, null)).status).toBe(422); expect(await rows("gifts")).toBe(before); });
});

describe("the same through tools", () => {
  const run = (name: string, x: object, s = doctor) => (communityTools.find((t) => t.name === name)!.run as (c: object, x: object) => Promise<Record<string, unknown>>)({ db, s }, x);
  it("gives each person what the buttons give them", () => {
    const has = (s: Staff) => toolsHere(s).map((t) => t.name);
    expect(has(desk)).not.toContain("list_questions"); expect(has(desk)).toContain("list_gifts"); expect(has(admin)).toContain("list_questions"); expect(has(admin)).not.toContain("publish_answer"); expect(has(doctor)).toEqual(expect.arrayContaining(["publish_answer", "plan_post", "set_site_parts"]));
    // Whatever becomes public or goes to someone waits for a yes.
    for (const t of ["publish_answer", "plan_post", "set_site_parts", "family_link"]) expect(communityTools.find((x) => x.name === t)!.kind, t).toBe("ask");
  });
  it("writes, signs and switches, and shows no address, no key and no private words", async () => {
    await post(question, { body: "بعد از پیلینگ کی می‌توانم ورزش کنم؟", email: "ask@example.com" }); const all = await run("list_questions", {}), q = (all.subjects as { questions: { question_id: string }[] }[])[0]!.questions[0]!; expect(JSON.stringify(all)).not.toContain("ask@example.com");
    await run("write_answer", { question_id: q.question_id, title: "بعد از پیلینگ کی می‌توانم ورزش کنم؟", answer: "معمولاً تا وقتی قرمزی و سوزش هست، ورزش سنگین نکنید. زمان دقیق را در معاینه می‌گویم." }); await expect(run("publish_answer", { question_id: q.question_id, on: true }, admin)).rejects.toThrow("پزشک"); expect(await run("publish_answer", { question_id: q.question_id, on: true })).toMatchObject({ published: true });
    await expect(run("write_answer", { question_id: q.question_id, answer: "چیز دیگر" })).rejects.toThrow("در سایت است");
    await expect(run("plan_post", { question_id: q.question_id, to: "telegram" })).rejects.toThrow("وصل نیست"); await expect(run("plan_post", { question_id: q.question_id, to: "telegram", day: today(), time: "18:10" })).rejects.toThrow("half past"); await expect(run("plan_post", { question_id: q.question_id, to: "telegram" }, admin)).rejects.toThrow("پزشک");
    const gifts = JSON.stringify(await run("list_gifts", {}, desk)), keys = await many<{ key: string; own: string }>(db, "select key, own from clinic.gifts"); for (const g of keys) { expect(gifts).not.toContain(g.key); expect(gifts).not.toContain(g.own); } expect(gifts).not.toContain("تولدت");
    await run("set_site_parts", { part: "ask", on: false }); expect((await run("list_questions", {})).open_on_site).toBe(false); await expect(run("set_site_parts", { part: "ask", on: true }, desk)).rejects.toThrow("پزشک و مدیر");
    expect(await run("review_reply", { review: "خیلی راضی بودم، ممنون" }, desk)).toMatchObject({ reply: expect.stringContaining("سپاس") });
  });
});
