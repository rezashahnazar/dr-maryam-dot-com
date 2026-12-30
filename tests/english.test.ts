/** The English pages: every one has its Persian pair, nothing in them is left in Persian, and a visit asked for in English is answered in English. */
import { execFileSync } from "node:child_process";
import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

process.env.CLINIC_DEMO = "1"; // invented prices and hours, so every part of a page shows
const later: (() => unknown)[] = [];
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: (work: () => unknown) => void later.push(work) }));
vi.mock("site-fonts", () => ({ fontClass: "", licensed: false }));

import { exportAll, importAll } from "@/lib/backup";
import { AllTreatments, treatmentsMeta } from "@/components/pages/Treatments";
import { Book, bookMeta } from "@/components/pages/Book";
import { Home, homeMeta } from "@/components/pages/Home";
import { Lost } from "@/components/pages/Lost";
import { Office, officeMeta } from "@/components/pages/Office";
import { One, oneMeta } from "@/components/pages/One";
import { PriceList, pricesMeta } from "@/components/pages/PriceList";
import { Privacy, privacyMeta } from "@/components/pages/Privacy";
import { Sooner } from "@/components/pages/Sooner";
import { Visit } from "@/components/pages/Visit";
import { Root } from "@/components/Root";
import { careEn, fillerWarningEn, groupsEn, priceGroupsEn, priceItemsEn, treatmentsEn } from "@/content/en";
import { faq } from "@/content/faq";
import { at, langs, paired, twin, type Lang } from "@/content/lang";
import { problems } from "@/content/messages";
import { doctor, officeIds, offices } from "@/content/practice";
import { priceGroups } from "@/content/price-list";
import { listOf, pricesIn } from "@/content/said";
import { care, groups, treatments } from "@/content/treatments";
import { words } from "@/content/words";
import { dayIn } from "@/lib/days";
import { many, one, pool, type Db } from "@/lib/db";
import { embeddedDb } from "@/lib/embedded";
import { flush } from "@/lib/mail";
import { applyMigrations } from "@/lib/migrate";
import { ORIGIN } from "@/lib/origin";
import { hoursText, offers } from "@/lib/schedule";
import { person } from "@/lib/schema";
import { useSiteTool } from "@/lib/site-tools";
import type { Staff } from "@/lib/staff";
import { wait } from "@/lib/sooner";
import { createRequest, giveUp, move } from "@/lib/visits";
import { POST } from "@/app/api/visits/route";
import { GET as llms } from "@/app/llms.txt/route";
import sitemap from "@/app/sitemap";

const PERSIAN = /[\u0600-\u06ff\ufb50-\ufdff\ufe70-\ufefc]/;
const page = async (node: ReactNode) => { const s = await renderToReadableStream(node, { onError: (e) => { throw e; } }); await s.allReady; return new Response(s).text(); };
/** Every page that exists in both languages, by its Persian address. */
type Pair = readonly [path: string, view: (lang: Lang) => ReactNode, meta: (lang: Lang) => unknown];
const PAGES: readonly Pair[] = [
  ["/", (lang) => createElement(Home, { lang }), homeMeta],
  ["/treatments", (lang) => createElement(AllTreatments, { lang }), treatmentsMeta],
  ...treatments.map((t): Pair => [`/treatments/${t.slug}`, (lang) => createElement(One, { lang, slug: t.slug }), (lang) => oneMeta(lang, t.slug)]),
  ["/prices", (lang) => createElement(PriceList, { lang }), pricesMeta],
  ...officeIds.map((o): Pair => [`/offices/${o}`, (lang) => createElement(Office, { lang, office: o }), (lang) => officeMeta(lang, o)]),
  ["/book", (lang) => createElement(Book, { lang, query: Promise.resolve({}) }), bookMeta],
  ["/privacy", (lang) => createElement(Privacy, { lang }), privacyMeta],
];
type Meta = { title: string | { absolute: string }; description: string; alternates: { canonical: string; languages: Record<string, string> }; openGraph: { locale: string; alternateLocale: string } };
const strings = (x: unknown): string[] => (typeof x === "string" ? [x] : typeof x === "function" ? strings((x as (s: string) => unknown)("Karaj")) : x && typeof x === "object" ? Object.values(x).flatMap(strings) : []);

// The invented practice is made once, on first use.
beforeAll(() => one(pool(), "select 1"), 60_000);

describe("the English text", () => {
  it("has a word for everything the Persian has", () => {
    expect(Object.keys(treatmentsEn).sort()).toEqual(treatments.map((t) => t.slug).sort());
    expect(Object.keys(groupsEn).sort()).toEqual(groups.map((g) => g.id).sort());
    for (const k of Object.keys(care) as (keyof typeof care)[]) expect(careEn[k].before, k).toHaveLength(care[k].before.length);
    for (const open of [true, false]) expect(faq(open, {}, "en")).toHaveLength(faq(open).length);
    expect(Object.keys(problems.en).sort()).toEqual(Object.keys(problems.fa).sort());
  });
  it("names every row of the price list, with its note", () => {
    const items = priceGroups.flatMap((g) => g.items);
    expect(items.filter((i) => !priceItemsEn[i.id]).map((i) => i.id)).toEqual([]);
    expect(items.filter((i) => Boolean(i.note) !== Boolean(priceItemsEn[i.id]?.note)).map((i) => i.id)).toEqual([]);
    expect(Object.keys(priceItemsEn).filter((id) => !items.some((i) => i.id === id))).toEqual([]);
    expect(priceGroups.map((g) => g.id).filter((id) => !priceGroupsEn[id])).toEqual([]);
    expect(pricesIn("en", priceGroups).map((g) => g.items.length)).toEqual(priceGroups.map((g) => g.items.length));
  });
  it("never shows a row in Persian when its English is missing", () => {
    const out = pricesIn("en", [{ id: "laser", name: "لیزر", items: [{ id: "co2-face", name: "لیزر CO2 فول فیس" }, { id: "not-yet", name: "ردیف تازه" }] }]);
    expect(out[0]!.items.map((i) => i.id)).toEqual(["co2-face"]);
  });
  it("is English, and plain", () => {
    const { other, ...own } = words.en, all = strings([treatmentsEn, groupsEn, careEn, fillerWarningEn, priceGroupsEn, priceItemsEn, own, problems.en, faq(true, {}, "en"), faq(false, {}, "en"), listOf("en")]);
    expect(other).toBe("فارسی");
    expect(all.filter((s) => PERSIAN.test(s) || /[—–!→]/.test(s))).toEqual([]);
  });
  it("says how to pay in both languages", () => {
    expect(faq(true).at(-1)!.a).toBe("در مطب، با کارت‌خوان، کارت به کارت یا نقد. در سایت پرداختی گرفته نمی‌شود.");
    expect(faq(true, {}, "en").at(-1)!.a).toContain("Nothing is paid on this website.");
  });
  it("writes hours and days for its reader", () => {
    const h = { karaj: { Sat: { opens: "13:00", closes: "20:00" }, Sun: { opens: "13:00", closes: "20:00" }, Tue: { opens: "09:30", closes: "14:00" } }, tehran: {} };
    expect(hoursText("karaj", h, "en")).toBe("Saturday 13:00 to 20:00, Sunday 13:00 to 20:00, Tuesday 09:30 to 14:00");
    expect(hoursText("karaj", { ...h, karaj: { ...h.karaj, Tue: h.karaj.Sat } }, "en")).toBe("13:00 to 20:00");
    expect(hoursText("tehran", h, "en")).toBeNull();
    expect(dayIn.long("en", "2026-12-29")).toBe("Tuesday, December 29");
  });
});

describe("pages in two languages", () => {
  const files = (dir: string) => execFileSync("git", ["ls-files", "-co", "--exclude-standard", dir], { encoding: "utf8" }).split("\n").filter((f) => f.endsWith("page.tsx")).map((f) => f.slice(dir.length).replace(/^\/|\/?page\.tsx$/g, "")).sort();
  it("leaves only her own writing and pictures without a pair", () => {
    const fa = files("src/app/(site)"), en = files("src/app/en");
    expect(fa.filter((f) => !en.includes(f))).toEqual(["ask", "ask/[slug]", "before-after", "gift", "read", "read/[slug]"]);
    expect(en.filter((f) => !fa.includes(f))).toEqual(["[...lost]"]);
  });
  it("knows where each switch leads", () => {
    for (const [path] of PAGES) { expect(paired(path), path).toBe(true); expect(twin("fa", path)).toBe(at("en", path)); expect(twin("en", path)).toBe(path); }
    for (const path of ["/read", "/read/first", "/before-after", "/ask", "/ask/first", "/gift", "/404"]) expect(twin("fa", path)).toBe("/en");
    expect(at("en", "/#offices")).toBe("/en#offices");
    expect(twin("en", "/book?office=tehran")).toBe("/book?office=tehran");
  });
  it.each(PAGES)("%s names its pair, both ways", async (path, _, meta) => {
    const [fa, en] = (await Promise.all(langs.map(meta))) as [Meta, Meta];
    expect(fa.alternates.canonical).toBe(`${ORIGIN}${path}`);
    expect(en.alternates.canonical).toBe(`${ORIGIN}${at("en", path)}`);
    expect(fa.alternates.languages).toEqual({ fa: fa.alternates.canonical, en: en.alternates.canonical, "x-default": en.alternates.canonical });
    expect(en.alternates.languages).toEqual(fa.alternates.languages);
    expect([fa.openGraph.locale, fa.openGraph.alternateLocale, en.openGraph.locale, en.openGraph.alternateLocale]).toEqual(["fa_IR", "en_US", "en_US", "fa_IR"]);
    expect(strings(en).filter((s) => PERSIAN.test(s) || /[—–!]/.test(s))).toEqual([]);
    expect(en.description.length).toBeLessThan(220);
  });
  it("has no title twice", async () => {
    const titles = await Promise.all(PAGES.map(async ([, , meta]) => strings(((await meta("en")) as Meta).title)[0]));
    expect(new Set(titles).size).toBe(titles.length);
  });
  it("lists both in the sitemap, each with the other", async () => {
    const list = await sitemap(), of = (url: string) => list.find((x) => x.url.replace(/\/$/, "") === url.replace(/\/$/, ""));
    for (const [path] of PAGES) for (const lang of langs) expect(of(`${ORIGIN}${at(lang, path)}`)?.alternates?.languages, path).toEqual({ fa: `${ORIGIN}${path}`, en: `${ORIGIN}${at("en", path)}`, "x-default": `${ORIGIN}${at("en", path)}` });
    expect(new Set(list.map((x) => x.url)).size).toBe(list.length);
    expect(list.some((x) => /\/(?:visit|sooner|me)\b|\/en\/(?:read|before|ask|gift)/.test(x.url))).toBe(false);
  });
  it("tells assistants about both", async () => {
    const text = await (await llms()).text();
    for (const [path] of PAGES.slice(1)) expect(text, path).toContain(`${ORIGIN}${at("en", path)}`.replace(/\/en\/(?:treatments|privacy)$/, ""));
    expect(text).toContain("in English");
  });
});

/** What a reader or a search engine is given, without the parts marked as Persian. */
const unmarked = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<(\w+)[^>]*\slang="fa"[^>]*>[\s\S]*?<\/\1>/g, "");
const known = (path: string) => PAGES.some(([p]) => at("en", p) === path);
describe("what an English page holds", () => {
  it.each(PAGES)("%s", async (path, view) => {
    const html = await page(view("en")), text = unmarked(html);
    expect(text.match(/[^<>"]*[\u0600-\u06ff\ufb50-\ufdff\ufe70-\ufefc][^<>"]*/g) ?? []).toEqual([]);
    expect(text.replace(/<[^>]*>/g, " ")).not.toMatch(/[—–!→]/);
    // One heading at the top, and none that skips a level.
    const levels = [...html.matchAll(/<h([1-6])/g)].map((m) => Number(m[1]));
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    expect(levels.every((l, i) => i === 0 || l <= levels[i - 1]! + 1)).toBe(true);
    // It leads to English pages only, apart from the switch and one's own page, which is marked.
    const links = [...html.matchAll(/<a\b[^>]*>/g)].map((m) => ({ tag: m[0], href: /href="([^"]*)"/.exec(m[0])?.[1] ?? "" })).filter((a) => a.href.startsWith("/"));
    for (const a of links) if (!/hrefLang="fa"/i.test(a.tag)) expect(known(a.href.split(/[?#]/)[0]!), a.href).toBe(true);
    const across = links.filter((a) => /\slang="fa"/.test(a.tag)).map((a) => a.href);
    expect(across.length).toBeGreaterThan(0);
    expect(new Set(across)).toEqual(new Set([path]));
    // Persian in the data for search engines is only ever another name of the same thing.
    for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1]!, function (k, v) { if (typeof v === "string" && PERSIAN.test(v)) expect(k === "alternateName" || Array.isArray(this), v).toBe(true); return v; });
  });
  it.each(PAGES)("%s in Persian leads to it", async (path, view) => {
    const html = await page(view("fa")), across = [...html.matchAll(/<a\b[^>]*\slang="en"[^>]*>/g)].map((m) => /href="([^"]*)"/.exec(m[0])![1]);
    expect(new Set(across)).toEqual(new Set([at("en", path)]));
    expect([...html.matchAll(/href="(\/en[^"]*)"/g)].map((m) => m[1]).filter((h) => h !== at("en", path))).toEqual([]);
  });
  it.each(PAGES)("%s says once that she is board certified, in both languages", async (_, view) => {
    for (const [lang, board, school] of [["fa", doctor.board, doctor.training], ["en", doctor.boardEn, doctor.trainingEn]] as const) {
      const text = (await page(view(lang))).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<!--.*?-->/g, "").toLowerCase();
      expect([text.split(board.toLowerCase()).length - 1, text.split(school.toLowerCase()).length - 1], lang).toEqual([1, 1]);
    }
  });
  it("describes the same doctor and offices in both", async () => {
    const ids = async (lang: Lang) => { const html = await page(createElement(Home, { lang })); return (JSON.parse(/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1]!)["@graph"] as { "@id"?: string; "@type": string }[]).map((n) => n["@id"] ?? n["@type"]); };
    expect(await ids("en")).toEqual(await ids("fa"));
    expect(person("en")).toMatchObject({ jobTitle: "Dermatologist", hasCredential: { credentialCategory: "Board certification" }, alumniOf: [{ name: doctor.schoolEn }, { name: doctor.hospitalEn }] });
  });
  it("says 'not found' in the language of the address", async () => {
    const { default: En } = await import("@/app/en/not-found"), { default: All } = await import("@/app/global-not-found"), { default: Rest } = await import("@/app/en/[...lost]/page");
    expect(await page(createElement(En))).toContain("This page was not found");
    const fa = await page(createElement(All));
    expect(fa).toContain('<html lang="fa" dir="rtl"');
    expect(fa).toContain("این صفحه پیدا نشد");
    expect(() => Rest()).toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
    await expect(One({ lang: "en", slug: "nope" })).rejects.toThrow(/404/);
    await expect(Office({ lang: "en", office: "nope" })).rejects.toThrow(/404/);
    expect(unmarked(await page(createElement(Root, { lang: "en", children: createElement(Lost, { lang: "en" }) })))).toMatch(/<html lang="en" dir="ltr"/);
  });
  it("keeps one person's pages out of search in both languages", async () => {
    const { default: config } = await import("../next.config"), { default: robots } = await import("@/app/robots");
    const own = (await config.headers!()).filter((h) => h.headers.some((x) => x.key === "X-Robots-Tag" && x.value.includes("nofollow"))).map((h) => h.source);
    expect(own).toContain("/en/:private(visit|sooner)/:path*");
    // robots.txt must not keep crawlers from these: whoever may not open an address never reads that it says "noindex".
    expect(JSON.stringify(robots().rules)).not.toMatch(/visit|sooner/);
  });
});

describe("booking in English", () => {
  let db: Db;
  let sent: Record<string, unknown>[] = [];
  const post = (body: unknown, form = false) => POST(new Request("http://localhost/api/visits", { method: "POST", headers: { host: "localhost", ...(form ? {} : { "content-type": "application/json" }) }, body: form ? new URLSearchParams(body as Record<string, string>) : JSON.stringify(body) }));
  const free = async (office: "karaj" | "tehran", n = 0) => { const o = (await offers(db))[office].at(-1)!; return { office, day: o.day, clock: o.times![n]! }; };
  beforeAll(() => { db = pool(); });
  beforeEach(() => {
    sent = []; later.length = 0;
    vi.stubGlobal("fetch", async (_: string, init: RequestInit = {}) => { sent.push(JSON.parse(String(init.body ?? "{}"))); return Response.json({ id: `e${sent.length}` }); });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("answers with keys, which the form says in English", async () => {
    const ok = await free("karaj"), r = await post({ ...ok, name: "Jane Doe", mobile: "+44 7700 900123", lang: "en" });
    expect(r.status).toBe(422);
    const { why } = (await r.json()) as { why: string };
    expect(problems.en[why]).toMatch(/Iranian mobile/);
    expect(((await (await post({ ...ok, clock: "", name: "Jane Doe", mobile: "09121110001", lang: "en" })).json()) as { why: string }).why).toBe("clock");
  });
  it("reaches the clinic as the Persian form does, and remembers the language", async () => {
    const slot = await free("karaj"), r = await post({ ...slot, name: "Jane Doe", mobile: "+98 912 111 0001", email: "jane@example.com", lang: "en", sooner: "1" });
    expect(r.status).toBe(201);
    const { code } = (await r.json()) as { code: string };
    expect(await one(db, "select office, day, clock, name, mobile, status, source, lang from clinic.visits where code = $1", [code])).toEqual({ ...slot, name: "Jane Doe", mobile: "09121110001", status: "new", source: "web", lang: "en" });
    const fa = (await (await post({ ...(await free("tehran")), name: "سارا رستگار", mobile: "09121110002" })).json()) as { code: string };
    expect(await one(db, "select lang from clinic.visits where code = $1", [fa.code])).toEqual({ lang: "fa" });
  });
  it("goes back to the English page when scripts are off", async () => {
    const slot = await free("karaj", 1), done = await post({ office: slot.office, day: slot.day, name: "John Smith", mobile: "09121110003", lang: "en" }, true);
    expect(done.status).toBe(303);
    expect(done.headers.get("location")).toMatch(/^\/en\/book\?done=[A-Z0-9]{6}&day=/);
    expect((await post({ office: "karaj", day: slot.day, name: "", mobile: "", lang: "en" }, true)).headers.get("location")).toBe("/en/book?error=name&office=karaj");
    expect((await post({ office: "karaj", day: slot.day, name: "", mobile: "" }, true)).headers.get("location")).toBe("/book?error=name&office=karaj");
    const q = Object.fromEntries(new URL(done.headers.get("location")!, "http://x").searchParams), html = unmarked(await page(createElement(Book, { lang: "en", query: Promise.resolve(q) })));
    expect(html).toContain("Your request has been received");
    expect(html).toContain(dayIn.long("en", slot.day));
    const wrong = await page(createElement(Book, { lang: "en", query: Promise.resolve({ error: "mobile" }) }));
    expect(wrong).toContain("Write a complete Iranian mobile number");
    expect(wrong).toContain('name="lang" value="en"');
  });
  it("lets an agent ask for letters in English", async () => {
    const slot = await free("tehran", 2), use = (n: string, x: unknown) => useSiteTool(db, n, x, "v9", () => {});
    expect(await use("request_visit", { office: slot.office, day: slot.day, time: slot.clock, name: "Ann Lee", mobile: "09121110004", language: "en" })).toMatchObject({ ok: true });
    expect(await one(db, "select lang from clinic.visits where mobile = '09121110004'")).toEqual({ lang: "en" });
    expect(await use("prices", { words: "underarms" })).toMatchObject({ ok: true, value: { items: [{ name_en: "Botox, underarms" }] } });
    expect(await use("treatments", { slug: "filler" })).toMatchObject({ ok: true, value: { english: { should_not_wait: [careEn.injection.urgent, fillerWarningEn] } } });
  });

  describe("letters", () => {
    let own: Db, desk: Staff, visit: string, day: string;
    const letters = () => many<{ kind: string; lang: string; subject: string; body: string }>(own, "select kind, lang, subject, body from clinic.outbox where status <> 'dropped' order by created_at, kind");
    beforeAll(async () => {
      own = await embeddedDb(); await applyMigrations(own);
      desk = { id: (await one<{ id: string }>(own, "insert into clinic.staff (name, mobile, role, offices, password) values ('دستیار', '09120000002', 'assistant', '{karaj}', 'x') returning id"))!.id, name: "دستیار", role: "assistant", offices: ["karaj"] };
      for (const d of offices.karaj.days) await own.query("insert into clinic.hours (office, weekday, opens, closes) values ('karaj', $1, '15:00', '18:00')", [d]);
      day = (await offers(own)).karaj[3]!.day;
    }, 60_000);
    // The demo never sends anything, so these run as the real site does.
    beforeEach(() => { delete process.env.CLINIC_DEMO; Object.assign(process.env, { RESEND_API_KEY: "test", MAIL_FROM: "clinic@example.com" }); });
    afterEach(() => { process.env.CLINIC_DEMO = "1"; delete process.env.RESEND_API_KEY; delete process.env.MAIL_FROM; });

    it("confirms and reminds in English, from left to right, with an English calendar entry", async () => {
      const v = await createRequest(own, { office: "karaj", day, clock: "16:00", name: "Jane Doe", mobile: "09121110001", email: "jane@example.com", lang: "en" });
      visit = v.ok ? v.id : "";
      await move(own, desk, visit, "confirmed");
      const out = await letters();
      expect(out.map((l) => [l.kind, l.lang])).toEqual([["confirm", "en"], ["remind", "en"]]);
      expect(out[0]!.subject).toBe(`Your visit: ${dayIn.long("en", day)}, 16:00`);
      expect(out[0]!.body).toContain(`${ORIGIN}/en/visit/${visit}`);
      expect(out[0]!.body).toContain(offices.karaj.phoneEn);
      expect(out.filter((l) => PERSIAN.test(l.subject + l.body) || /[—–!]/.test(l.subject + l.body))).toEqual([]);
      await flush(own);
      const confirm = sent.find((s) => !s.scheduled_at)!, ics = Buffer.from((confirm.attachments as { content: string }[])[0]!.content, "base64").toString();
      expect(confirm.html).toContain('<html lang="en" dir="ltr">');
      expect(confirm.html).toContain(doctor.latin);
      expect(confirm.html).not.toMatch(/rtl|text-align:right/);
      expect(ics).toContain(`SUMMARY:Visit to ${doctor.latin}`);
      expect(PERSIAN.test(String(confirm.html) + ics)).toBe(false);
    });
    it("offers an earlier time, and says a visit was cancelled, in English", async () => {
      const soon = (await offers(own)).karaj[2]!;
      await wait(own, { office: "karaj", name: "Jane Doe", mobile: "09121110001", email: "jane@example.com", visit });
      const other = await createRequest(own, { office: "karaj", day: soon.day, clock: "15:00", name: "بیمار دیگر", mobile: "09121110009", email: "o@example.com", lang: "fa" });
      expect(await giveUp(own, other.ok ? other.id : "")).toBe(true);
      const l = (await letters()).find((x) => x.kind === "sooner")!;
      expect(l).toMatchObject({ lang: "en", subject: `An earlier time has opened: ${dayIn.long("en", soon.day)}` });
      expect(l.body).toMatch(new RegExp(`${ORIGIN}/en/sooner/[0-9a-f-]{36}\\?time=`));
      await giveUp(own, visit);
      const last = (await letters()).find((x) => x.kind === "cancel")!;
      expect(last.subject).toBe(`Your visit is cancelled: ${dayIn.long("en", day)}, 16:00`);
      expect(last.body).toContain(`${ORIGIN}/en/book?office=karaj`);
    });
    it("keeps writing Persian to everyone else, and English to someone the desk books again", async () => {
      const p = (await one<{ id: string }>(own, "insert into clinic.patients (name, mobile, office) values ('Jane Doe', '09121110001', 'karaj') returning id"))!.id;
      await own.query("update clinic.visits set patient_id = $1 where id = $2", [p, visit]);
      const again = await createRequest(own, { office: "karaj", day, name: "Jane Doe", mobile: "09121110001" }, "phone", new Date(), { patient: p, staff: desk.id });
      const fresh = await createRequest(own, { office: "karaj", day, name: "نفر تازه", mobile: "09121110008" }, "phone", new Date(), { staff: desk.id });
      const lang = async (v: typeof again) => (await one<{ lang: string }>(own, "select lang from clinic.visits where id = $1", [v.ok ? v.id : ""]))!.lang;
      expect([await lang(again), await lang(fresh)]).toEqual(["en", "fa"]);
    });
    it("tells the office that the form was in English, and nothing else", async () => {
      await own.query("insert into clinic.staff (name, mobile, role, offices, password, email, email_ok, alerts) values ('خبر', '09120000093', 'assistant', '{karaj}', 'x', 'office@example.com', now(), '{karaj}')");
      const { tellOffice } = await import("@/lib/mail");
      await tellOffice(own, "karaj", day, "en"); await tellOffice(own, "karaj", day);
      const [a, b] = await many<{ body: string }>(own, "select body from clinic.outbox where kind = 'office' order by created_at");
      expect(a!.body).toContain("انگلیسی"); expect(b!.body).not.toContain("انگلیسی");
    });
    it("puts back a backup made before visits had a language", async () => {
      const old = JSON.parse(JSON.stringify(await exportAll(own))), two = await embeddedDb();
      for (const t of ["visits", "outbox"]) for (const row of old.tables[t]) delete row.lang;
      await applyMigrations(two); await importAll(two, old);
      expect(await one(two, "select count(*)::int as n, min(lang) as lang, max(lang) as last from clinic.visits")).toEqual({ n: old.tables.visits.length, lang: "fa", last: "fa" });
    });
  });

  it("shows the visit and the earlier time in English", async () => {
    const slot = await free("karaj", 3), r = (await (await post({ ...slot, name: "Jane Roe", mobile: "09121110005", lang: "en" })).json()) as { code: string };
    const { id } = (await one<{ id: string }>(db, "select id from clinic.visits where code = $1", [r.code]))!;
    const html = await page(createElement(Visit, { lang: "en", id })), text = unmarked(html);
    expect(text).toContain("Your visit"); expect(text).toContain(slot.clock); expect(text).toContain("not confirmed yet"); expect(PERSIAN.test(text)).toBe(false);
    expect(html).toContain(`href="/visit/${id}"`);
    expect(await page(createElement(Visit, { lang: "fa", id }))).toContain(`href="/en/visit/${id}"`);
    const early = (await offers(db)).karaj[1]!, f = (await one<{ id: string }>(db, "insert into clinic.freed (office, day, clock) values ('karaj', $1, $2) returning id", [early.day, early.times![0]]))!.id;
    await wait(db, { office: "karaj", name: "Jane Roe", mobile: "09121110005", visit: id });
    const w = (await one<{ id: string }>(db, "select id from clinic.waitlist where visit_id = $1", [id]))!.id;
    const sooner = unmarked(await page(createElement(Sooner, { lang: "en", id: w, time: f })));
    expect(sooner).toContain("An earlier time"); expect(sooner).toContain(dayIn.long("en", early.day)); expect(PERSIAN.test(sooner)).toBe(false);
    expect(unmarked(await page(createElement(Sooner, { lang: "en", id: w, time: id })))).toContain("This time is taken");
  });
  it("asks people to phone, and nothing else, while booking is closed", async () => {
    await db.query("insert into clinic.settings (key, value) values ('online', '{\"on\":false}') on conflict (key) do update set value = excluded.value");
    const html = await page(createElement(Book, { lang: "en", query: Promise.resolve({}) }));
    expect(html).toContain("To make an appointment, phone the office.");
    for (const o of officeIds) expect(html).toContain(offices[o].phoneEn);
    expect(html).not.toContain("<form");
    expect((await post({ name: "Jane Doe", lang: "en" }, true)).headers.get("location")).toBe("/en/book?error=closed");
    expect(((await homeMeta("en")) as unknown as Meta).description).toMatch(/Book by phone\.$/);
  });
});
