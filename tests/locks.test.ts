/** The locks a review once opened: approvals, keys, office computers, closed accounts, tills, cards, and what a model is shown. */
import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { designs } from "@/content/club";
import { agentBy, answerAsk, asksFor, exchange, grant, readAsk, register, useTool, type Agent, type Asked } from "@/lib/agents";
import { anonymous, draftReply, sortMessage } from "@/lib/ai";
import { campaignOf, newCampaign } from "@/lib/campaigns";
import { cardBy, cardsIn, clubRules, handCard, join as joinClub, leave, loseCard, makeCards, memberOf, saveRules, sellGift } from "@/lib/club";
import { askReset, newPassword, passCode } from "@/lib/codes";
import { today } from "@/lib/days";
import { many, one, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { apply, changes, conflicts, conflictSeen, hubBy, makeHub, type Row } from "@/lib/hub";
import { sameId } from "@/lib/ids";
import { addMessage } from "@/lib/inbox";
import { askMyCode, enterByCard, mineBy, passMyCode } from "@/lib/me";
import { applyMigrations } from "@/lib/migrate";
import { closeDay } from "@/lib/money";
import { ORIGIN } from "@/lib/origin";
import { addPatient, patientOf } from "@/lib/patients";
import { newPiece, pieceOf, publishPiece, savePiece } from "@/lib/pieces";
import { hashPassword, invite, invited, join, knownBy, reinvite, renew, setActive, type Staff } from "@/lib/staff";

const verifier = "v".repeat(50), challenge = createHash("sha256").update(verifier).digest("base64url"), BACK = "https://claude.ai/api/mcp/auth_callback";
const PASSWORD = "a long password", NOTHING = { pos: 0, card: 0, cash: 0 };
describe("locks", () => {
  let db: Db, doctor: Staff, admin: Staff, desk: Staff, n = 0, mail: { to: string[]; subject: string }[] = [], asked: string[] = [];
  const person = (name: string, email: string | null = null) => addPatient(db, doctor, "karaj", { name, mobile: `0912${String(1000000 + ++n)}`, birth_year: null, email });
  const staff = async (name: string, role: Staff["role"], offices: Staff["offices"]): Promise<Staff> => {
    const email = `s${++n}@x.example`, { id } = (await one<{ id: string }>(db, "insert into clinic.staff (name, mobile, role, offices, password, email, email_ok) values ($1, $2, $3, $4, $5, $6, now()) returning id", [name, `0935${String(1000000 + n)}`, role, offices, await hashPassword(PASSWORD), email]))!;
    return { id, name, role, offices, email, verified: true };
  };
  const connect = async (s: Staff, areas: string[]) => {
    const c = await register(db, { client_name: "Claude", redirect_uris: [BACK] }, `k${++n}`); if ("error" in c) throw new Error(c.error);
    const ask = (await readAsk(db, { client_id: c.client_id, redirect_uri: BACK, response_type: "code", code_challenge: challenge, code_challenge_method: "S256" })) as Asked, code = new URL(await grant(db, s, ask, areas, true)).searchParams.get("code")!;
    const t = await exchange(db, { grant_type: "authorization_code", code, client_id: c.client_id, redirect_uri: BACK, code_verifier: verifier }); if ("error" in t) throw new Error(t.error);
    return { a: (await agentBy(db, t.access_token))!, access: t.access_token, refresh: t.refresh_token, client: c.client_id };
  };
  const value = async (r: ReturnType<typeof useTool>) => { const x = await r; if (!x.ok) throw new Error(x.why); return x.value as Record<string, unknown>; };
  const waitingFor = async (a: Agent, tool: string) => (await asksFor(db, a.s)).filter((k) => k.tool === tool).at(-1)!;
  const code = () => /\d{6}/.exec(mail.at(-1)!.subject)![0];

  beforeAll(async () => {
    Object.assign(process.env, { CLINICAL_RECORDS: "on", RESEND_API_KEY: "k", MAIL_FROM: "clinic@example.com", OPENROUTER_API_KEY: "k" });
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const b = JSON.parse(String(init.body));
      if (!String(url).includes("openrouter")) { mail.push(b); return Response.json({ id: "e" }); }
      asked.push(JSON.stringify(b.messages)); return Response.json({ choices: [{ finish_reason: "stop", message: { content: "{}" } }] });
    });
    db = await embeddedDb(); await applyMigrations(db);
    doctor = await staff("دکتر آزمایشی", "doctor", ["karaj", "tehran"]); admin = await staff("مدیر آزمایشی", "admin", ["karaj", "tehran"]); desk = await staff("دستیار کرج", "assistant", ["karaj"]);
    await saveRules(db, doctor, { ...(await clubRules(db)), on: true });
  }, 60_000);
  beforeEach(() => { mail = []; asked = []; });
  afterAll(() => { vi.unstubAllGlobals(); });

  describe("an approval", () => {
    const BODY = `${"مرطوب‌کننده را روی پوست نم‌دار بزنید و حمام را کوتاه کنید.\n\n".repeat(8)}این جمله آخر متن است.`;
    let a: Agent;
    const sent = () => many<{ subject: string; body: string }>(db, "select subject, body from clinic.outbox where kind = 'campaign'");
    const draft = async () => { const id = await newCampaign(db, doctor, "season", { season: "winter" }); await value(useTool(db, a, "write_campaign", { campaign_id: id, subject: "پوست خشک زمستان", body: BODY, gift_toman: 250_000, gift_days: 30, hold_percent: 0 })); return id; };
    beforeAll(async () => { a = (await connect(doctor, ["growth"])).a; await joinClub(db, doctor, await person("سارا رستگار", "sara@mail.example"), { news: true }); });

    it("for a campaign shows the whole text and the gift, and what is sent is what was shown", async () => {
      const id = await draft(); await value(useTool(db, a, "start_campaign", { campaign_id: id }));
      const k = await waitingFor(a, "start_campaign"), line = (what: string) => k.lines.find(([w]) => w.startsWith(what))?.[1];
      expect(line("متن")).toBe(BODY); expect(line("عنوان")).toBe("پوست خشک زمستان"); expect(line("هدیه")).toContain((250_000).toLocaleString("fa-IR"));
      expect(await sent()).toEqual([]);
      await answerAsk(db, doctor, k.id, true);
      expect(await sent()).toEqual([expect.objectContaining({ subject: "پوست خشک زمستان", body: expect.stringContaining(BODY) })]);
      await db.query("delete from clinic.outbox"); await db.query("delete from clinic.campaign_people");
    });
    it.each([["its text", { body: `${BODY} و جمله‌ای که پزشک ندیده است.` }], ["its title", { subject: "عنوانی که ندیده است" }], ["its gift", { gift_toman: 20_000_000 }], ["how long its gift lasts", { gift_toman: 250_000, gift_days: 365 }]])("is refused and sends nothing once the campaign has changed: %s", async (_, change) => {
      const id = await draft(); await value(useTool(db, a, "start_campaign", { campaign_id: id })); const shown = await waitingFor(a, "start_campaign");
      await value(useTool(db, a, "write_campaign", { campaign_id: id, ...change }));
      try {
        await expect(answerAsk(db, doctor, shown.id, true)).rejects.toThrow("عوض شده");
        expect(await sent()).toEqual([]); expect((await campaignOf(db, id))!.state).toBe("draft");
        expect(await useTool(db, a, "check_request", { request_id: shown.id })).toMatchObject({ value: { status: "approved_but_failed" } });
      } finally { await db.query("delete from clinic.outbox"); await db.query("delete from clinic.campaign_people"); }
    });
    it("of an older text never carries a newer one, even when the agent has asked again in between", async () => {
      const id = await newPiece(db, doctor, "حرف‌های دکتر درباره‌ی مراقبت از پوست در زمستان", null), old = "متن درست. ".repeat(40).trim();
      await savePiece(db, doctor, id, { title: "مراقبت زمستانی", caption: "", slides: [], body: old, ok: [], slug: "winter-care", treatment: "" });
      await value(useTool(db, a, "publish_article", { article_id: id, on: true })); const shown = await waitingFor(a, "publish_article"); expect(shown.lines).toContainEqual(["متن", old]);
      await value(useTool(db, a, "write_article", { article_id: id, body: "متن عوض‌شده. ".repeat(40) })); await value(useTool(db, a, "publish_article", { article_id: id, on: true }));
      // Her page still shows the first text, and its button carries the first request.
      await answerAsk(db, doctor, shown.id, true).catch(() => {});
      expect((await pieceOf(db, id))!.published_at, "a text she never saw is not on the site").toBeNull();
    });
    it("is needed before an agent changes a patient's email, and the log keeps the old one", async () => {
      const p = await person("نرگس نمونه", "narges@mail.example"), { mobile } = (await patientOf(db, p))!, b = (await connect(desk, ["desk"])).a;
      expect(await value(useTool(db, b, "edit_patient", { patient_id: p, email: "thief@evil.example" }))).toMatchObject({ not_done_yet: true });
      expect((await patientOf(db, p))!.email).toBe("narges@mail.example");
      await askMyCode(db, mobile, "browser"); expect(mail.map((m) => m.to)).toEqual([["narges@mail.example"]]);
      const k = await waitingFor(b, "edit_patient"); expect(k.lines.find(([w]) => w === "ایمیل")![1]).toMatch(/narges@mail\.example.*thief@evil\.example/);
      await answerAsk(db, desk, k.id, true); expect((await patientOf(db, p))!.email).toBe("thief@evil.example");
      expect((await one<{ detail: object }>(db, "select detail from clinic.audit where action = 'patient.edit' and patient_id = $1", [p]))!.detail).toMatchObject({ from: { email: "narges@mail.example", mobile }, through: "Claude" });
    });
  });

  describe("an office computer", () => {
    it("gets its key from the doctor and nobody else", async () => {
      for (const s of [admin, desk]) await expect(makeHub(db, s, "karaj")).rejects.toThrow("پزشک");
      expect(await many(db, "select 1 from clinic.hubs")).toEqual([]);
      expect(await hubBy(db, `Bearer ${await makeHub(db, doctor, "karaj")}`)).toMatchObject({ office: "karaj" });
    });
    it("cannot make an account, change what someone is or how they enter, or open a closed account", async () => {
      const hub = (await hubBy(db, `Bearer ${await makeHub(db, doctor, "karaj")}`))!, gone = await staff("دستیار رفته", "assistant", ["karaj"]); await setActive(db, doctor, gone.id, false);
      const at = new Date(Date.now() + 1000).toISOString(), theirs = await hashPassword("the thief's password"), push = (rows: Row[]) => apply(db, rows, { from: hub.id, unseen: "99999999", veiled: false, skew: 0 });
      const row = async (id: string): Promise<Row> => (await changes(db, "0", "none", true)).rows.find((r) => r.t === "staff" && r.k === id)!, id = sameId("staff", "09129999999");
      const mine = await row(admin.id), closed = await row(gone.id);
      await push([{ ...mine, k: id, at, r: { ...mine.r, id, name: "کس ناشناس", mobile: "09129999999", role: "doctor", password: theirs, email: "evil@x.example" } }]);
      expect(await one(db, "select 1 from clinic.staff where id = $1", [id])).toBeUndefined(); expect(await knownBy(db, "evil@x.example", "the thief's password")).toBeNull();
      await push([{ ...mine, at, r: { ...mine.r, name: "نام تازه", role: "doctor", password: theirs, email: "evil@x.example", invite_hash: "x", invite_until: at } }, { ...closed, at, r: { ...closed.r, active: true } }]);
      const now = (await row(admin.id)).r; for (const k of ["role", "password", "email", "email_ok", "invite_hash", "invite_until"]) expect(now[k], k).toEqual(mine.r[k]);
      expect(await knownBy(db, admin.email!, PASSWORD)).toMatchObject({ id: admin.id }); expect((await row(gone.id)).r.active).toBe(false);
    });
    it("has its conflicts put aside by the doctor or the administrator, not by an assistant", async () => {
      await db.query("insert into clinic.conflicts (tbl, key, why) values ('visits', 'x', 'both')"); const c = (await conflicts(db)).find((x) => x.key === "x")!;
      await expect(conflictSeen(db, desk, c.id)).rejects.toThrow("پزشک یا مدیر"); expect((await conflicts(db)).map((x) => x.id)).toContain(c.id);
      await conflictSeen(db, admin, c.id); expect((await conflicts(db)).map((x) => x.id)).not.toContain(c.id);
    });
  });

  describe("an account", () => {
    it.each<[string, (s: Staff) => Promise<unknown>]>([
      ["a new password by code", async (s) => { await askReset(db, s.email!, "tok"); await passCode(db, "tok", code()); await newPassword(db, "tok", "another long password"); }],
      ["a new password by link", async (s) => join(db, (await reinvite(db, doctor, s.id)).token, "a third long password")],
      ["closing it, even when it is opened again", async (s) => { await setActive(db, doctor, s.id, false); await setActive(db, doctor, s.id, true); }],
    ])("takes its agents' keys along: %s", async (_, change) => {
      const s = await staff("دستیار دیگر", "assistant", ["karaj"]), { access, refresh, client } = await connect(s, ["desk"]);
      expect(await agentBy(db, access)).toBeTruthy(); await change(s); expect(await agentBy(db, access)).toBeNull();
      expect(await exchange(db, { grant_type: "refresh_token", client_id: client, refresh_token: refresh })).toEqual({ error: "invalid_grant" });
    });
    it("that is closed ends the invitations it sent, and only those", async () => {
      const second = await staff("مدیر دوم", "admin", ["karaj", "tehran"]), bad = await invite(db, second, { email: "side@door.example", role: "admin", offices: [] }), good = await invite(db, doctor, { email: "friend@x.example", role: "assistant", offices: ["karaj"] });
      await setActive(db, doctor, second.id, false);
      expect(await invited(db, bad.token)).toBeUndefined(); expect(await renew(db, bad.token)).toBeUndefined(); await expect(join(db, bad.token, PASSWORD, { name: "نفر برگشته", mobile: "09120000010" })).rejects.toThrow("معتبر نیست");
      expect(await invited(db, good.token)).toMatchObject({ kind: "new", email: "friend@x.example" });
    });
    it("is not made from an invitation that ended more than thirty days ago", async () => {
      const i = await invite(db, doctor, { email: "late@x.example", role: "assistant", offices: ["karaj"] }), ended = (days: number) => db.query("update clinic.invites set until = now() - make_interval(days => $2) where id = $1", [i.id, days]);
      await ended(31); expect(await renew(db, i.token)).toBeUndefined();
      await ended(29); expect(await renew(db, i.token)).toMatchObject({ email: "late@x.example" }); expect(await invited(db, i.token), "the old link stays shut").toBeUndefined();
    });
  });

  it("a gift card is not sold for another office's till, nor by an assistant into a closed day", async () => {
    const buyer = await person("خریدار کارت"), [card] = await cardsIn(db, await makeCards(db, doctor, { kind: "gift", design: designs[0]!.id, n: 1, note: "" })), sell = (s: Staff, office: string) => sellGift(db, s, { raw: card!.number, buyer, toman: 5_000_000, method: "cash", office });
    await expect(sell(desk, "tehran")).rejects.toThrow("دسترسی");
    await closeDay(db, doctor, "karaj", today(), NOTHING, ""); await expect(sell(desk, "karaj")).rejects.toThrow("بسته");
    expect(await many(db, "select 1 from clinic.payments union all select 1 from clinic.charges")).toEqual([]); expect((await cardBy(db, card!.number))!.state).toBe("blank");
    await sell(doctor, "karaj"); expect((await cardBy(db, card!.number))!.state).toBe("active");
  });
  it("a published article is changed by the doctor alone, and by no agent", async () => {
    const body = "متن درست. ".repeat(40).trim(), d = { title: "مراقبت بهاری", caption: "", slides: [], body, ok: [], slug: "spring-care", treatment: "" }, id = await newPiece(db, admin, "حرف‌های دکتر درباره‌ی مراقبت از پوست در بهار", null);
    await savePiece(db, admin, id, d); await expect(publishPiece(db, admin, id, true)).rejects.toThrow("پزشک"); await publishPiece(db, doctor, id, true);
    await expect(savePiece(db, admin, id, { ...d, body: "ادعای تازه بدون امضا." })).rejects.toThrow("پزشک");
    for (const s of [admin, doctor]) expect(await useTool(db, (await connect(s, ["growth"])).a, "write_article", { article_id: id, body: "ادعای تازه بدون امضا." })).toMatchObject({ ok: false });
    expect((await pieceOf(db, id))!.body).toBe(body);
    await savePiece(db, doctor, id, { ...d, title: "مراقبت در بهار" }); expect(await pieceOf(db, id)).toMatchObject({ title: "مراقبت در بهار", published_at: expect.any(Date) });
  });
  it("a lost card and leaving the club end what the card had opened, and not what an email code opened", async () => {
    const p = await person("مینا نمونه", "mina@mail.example"), { mobile } = (await patientOf(db, p))!, cards = await cardsIn(db, await makeCards(db, doctor, { kind: "member", design: designs[0]!.id, n: 2, note: "" })); await joinClub(db, doctor, p, { news: false });
    const enter = async (i: number) => { await handCard(db, doctor, cards[i]!.number, p); return enterByCard(db, cards[i]!.number, mobile.slice(-4)); };
    await askMyCode(db, mobile, "phone"); const own = ((await passMyCode(db, "phone", code())) as { session: string }).session, one_ = await enter(0); expect(await mineBy(db, one_)).toMatchObject({ id: p, scope: "club" });
    await loseCard(db, desk, (await cardBy(db, cards[0]!.number))!.id); expect(await mineBy(db, one_)).toBeUndefined();
    const two = await enter(1); expect(await mineBy(db, two)).toBeTruthy(); await leave(db, desk, p); expect(await mineBy(db, two)).toBeUndefined(); expect(await mineBy(db, own)).toMatchObject({ scope: "full" });
  });
  it("names, emails and mobiles are covered before a text goes to a model, dots and Persian digits included", async () => {
    for (const m of ["0912.111.2233", "۰۹۱۲.۱۱۱.۲۲۳۳", "0912 111 22 33", "+989121112233", "09121112233", "0912/111/2233"]) expect(anonymous(`شماره‌ام ${m} است`), m).toBe("شماره‌ام [شماره] است");
    expect(anonymous("ایمیلم Sara.R+1@mail.example.com است")).toBe("ایمیلم [ایمیل] است"); expect(anonymous("۳۰ واحد، ۱۴ روز بعد"), "amounts stay").toBe("30 واحد، 14 روز بعد");
    const text = "سلام، سارا رستگار هستم، شماره‌ام ۰۹۱۲.۱۱۱.۲۲۳۳ و ایمیلم sara@mail.example است. قیمت لیزر چند است؟";
    await sortMessage(db, await addMessage(db, desk, { office: null, channel: "phone", who: "سارا رستگار", body: text, need: "assistant" })); await draftReply(db, desk, text, "سارا رستگار").catch(() => {});
    expect(asked).toHaveLength(2); for (const x of asked) { expect(x).toContain("قیمت لیزر"); expect(x).not.toMatch(/sara@|0912|۰۹۱۲|2233|۲۲۳۳|رستگار/); }
  });
  it("a mobile written with the country's code apart is covered to its last digit", () => {
    for (const m of ["+98 912 111 2233", "+98-912-111-2233", "0098 912 111 2233", "۹۸ ۹۱۲ ۱۱۱ ۲۲۳۳"]) expect(anonymous(`شماره‌ام ${m} است`), m).not.toMatch(/\d/);
  });
  it("only the desk hears that a friend's number is unknown, so the club's own form answers nobody's question", async () => {
    const p = await person("کنجکاو یکی"), q = await person("کنجکاو دو"), stranger = "09151112233";
    await expect(joinClub(db, desk, p, { news: false, friend: stranger })).rejects.toThrow("معرف پیدا نشد"); expect(await memberOf(db, p)).toBeNull();
    // Someone who is a patient but no member, and someone nobody knows, get the same answer.
    for (const [who, friend] of [[p, stranger], [q, (await patientOf(db, p))!.mobile]] as const) await expect(joinClub(db, null, who, { news: false, friend })).resolves.toBeUndefined();
    expect(await memberOf(db, p)).toMatchObject({ friend: null });
  });
});
