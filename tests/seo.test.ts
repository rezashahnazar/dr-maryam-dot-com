/** What search engines, answer engines and messengers are given for every public page, in both languages. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

process.env.CLINIC_DEMO = "1"; // invented prices, hours, pictures and an article, so every part of a page shows
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: () => {} }));
vi.mock("site-fonts", () => ({ fontClass: "", licensed: false }));

import Ask, { metadata as askMeta } from "@/app/(site)/ask/page";
import Answer, { generateMetadata as answerMeta } from "@/app/(site)/ask/[slug]/page";
import BeforeAfter, { metadata as beforeAfterMeta } from "@/app/(site)/before-after/page";
import Gift, { metadata as giftMeta } from "@/app/(site)/gift/page";
import Piece, { generateMetadata as pieceMeta } from "@/app/(site)/read/[slug]/page";
import Read, { metadata as readMeta } from "@/app/(site)/read/page";
import { GET as keyFile } from "@/app/api/indexnow/route";
import { GET as full } from "@/app/llms-full.txt/route";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { Book, bookMeta } from "@/components/pages/Book";
import { Home, homeMeta } from "@/components/pages/Home";
import { Office, officeMeta } from "@/components/pages/Office";
import { One, oneMeta } from "@/components/pages/One";
import { PriceList, pricesMeta } from "@/components/pages/PriceList";
import { Privacy, privacyMeta } from "@/components/pages/Privacy";
import { AllTreatments, treatmentsMeta } from "@/components/pages/Treatments";
import { careEn, fillerWarningEn, treatmentsEn } from "@/content/en";
import { at, langs, type Lang } from "@/content/lang";
import { officeIds } from "@/content/practice";
import { treatmentIn } from "@/content/said";
import { care, fillerWarning, textChanged, textRead, treatments } from "@/content/treatments";
import { today } from "@/lib/days";
import { one, pool } from "@/lib/db";
import { announce, indexNowKey } from "@/lib/indexnow";
import { fitting, opening, ROOM, siteMeta, titled } from "@/lib/meta";
import { ORIGIN } from "@/lib/origin";
import { publicPages } from "@/lib/pages";
import { savedPrices } from "@/lib/pricebook";
import { rials } from "@/lib/schema";
import { SHARE } from "@/lib/share";
import { proxy } from "@/proxy";

type Image = { url: string; width: number; height: number; alt: string };
type Meta = { title: { absolute: string }; description: string; robots: Record<string, unknown>; alternates: { canonical: string; languages?: Record<string, string> }; openGraph: { title: string; description: string; url: string; locale: string; siteName: string; type: string; images: Image[] }; twitter: { card: string; title: string; images: Image[] } };
type Node = Record<string, unknown> & { "@type": string; "@id"?: string };
const html = async (node: ReactNode) => { const s = await renderToReadableStream(node, { onError: (e) => { throw e; } }); await s.allReady; return new Response(s).text(); };
const ARTICLE = "why-not-day-one", ANSWERS = ["before-first-injection", "where-to-start-with-spots", "when-to-see-a-doctor-for-hair", "why-laser-results-differ"], slug = (s: string) => ({ params: Promise.resolve({ slug: s }) });
const both = (path: string, view: (lang: Lang) => ReactNode, meta: (lang: Lang) => unknown) => langs.map((lang) => [at(lang, path), lang, path, () => view(lang), () => meta(lang)] as const);
/** Every public page there is, by its own address. */
const PAGES = [
  ...both("/", (lang) => createElement(Home, { lang }), homeMeta),
  ...both("/treatments", (lang) => createElement(AllTreatments, { lang }), treatmentsMeta),
  ...treatments.flatMap((t) => both(`/treatments/${t.slug}`, (lang) => createElement(One, { lang, slug: t.slug }), (lang) => oneMeta(lang, t.slug))),
  ...both("/prices", (lang) => createElement(PriceList, { lang }), pricesMeta),
  ...officeIds.flatMap((o) => both(`/offices/${o}`, (lang) => createElement(Office, { lang, office: o }), (lang) => officeMeta(lang, o))),
  ...both("/book", (lang) => createElement(Book, { lang, query: Promise.resolve({}) }), bookMeta),
  ...both("/privacy", (lang) => createElement(Privacy, { lang }), privacyMeta),
  ["/before-after", "fa", "/before-after", () => createElement(BeforeAfter), () => beforeAfterMeta] as const,
  ["/read", "fa", "/read", () => createElement(Read), () => readMeta] as const,
  [`/read/${ARTICLE}`, "fa", `/read/${ARTICLE}`, () => createElement(Piece, slug(ARTICLE)), () => pieceMeta(slug(ARTICLE))] as const,
  ["/ask", "fa", "/ask", () => createElement(Ask), () => askMeta] as const,
  ...ANSWERS.map((a) => [`/ask/${a}`, "fa", `/ask/${a}`, () => createElement(Answer, slug(a)), () => answerMeta(slug(a))] as const),
  ["/gift", "fa", "/gift", () => createElement(Gift), () => giftMeta] as const,
];
const url = (path: string) => `${ORIGIN}${path}`, same = (a: string, b: string) => a.replace(/\/$/, "") === b.replace(/\/$/, "");
const nodes = (page: string) => [...page.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => (JSON.parse(m[1]!) as { "@graph": Node[] })["@graph"]);
/** Width and height as the file itself says them. */
function jpegSize(file: string) {
  const b = readFileSync(file);
  for (let i = 2; i < b.length; ) { const mark = b[i + 1]!; if (mark >= 0xc0 && mark <= 0xc3) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) }; i += 2 + b.readUInt16BE(i + 2); }
  return null;
}

beforeAll(() => one(pool(), "select 1"), 60_000);

describe("titles and descriptions", () => {
  it.each(PAGES)("%s", async (path, lang, _p, _v, meta) => {
    const m = (await meta()) as Meta, title = m.title.absolute;
    expect(title.length, title).toBeGreaterThanOrEqual(45); expect(title.length, title).toBeLessThanOrEqual(ROOM.title);
    expect(m.description.length, m.description).toBeGreaterThanOrEqual(100); expect(m.description.length, m.description).toBeLessThanOrEqual(ROOM.description);
    expect(title).toMatch(lang === "fa" ? /حاجی‌بابایی/ : /Hajibabaei/);
    expect(`${title}${m.description}`).not.toMatch(/[—–]|undefined|null/);
    if (!/privacy|read|before|\/ask\//.test(path)) expect(title).toMatch(lang === "fa" ? /کرج|تهران/ : /Karaj|Tehran/);
  });
  it("are each used once", async () => {
    const all = (await Promise.all(PAGES.map(([, , , , meta]) => meta()))) as Meta[];
    for (const of of [(m: Meta) => m.title.absolute, (m: Meta) => m.description, (m: Meta) => m.alternates.canonical]) expect(new Set(all.map(of)).size).toBe(PAGES.length);
  });
  it("give way in the right order when room is short", () => {
    expect(titled("en", "Botox")).toBe("Botox | Dr. Maryam Hajibabaei");
    expect(titled("en", "x".repeat(42))).toBe(`${"x".repeat(42)} | Dr. Hajibabaei`);
    expect(titled("fa", "ن".repeat(80))).toBe("ن".repeat(80));
    expect(fitting("a", "b".repeat(200), "c")).toBe("a c");
    expect(opening(`${"واژه ".repeat(60)}`)).toMatch(/^(?:واژه ?)+…$/);
  });
});

describe("addresses", () => {
  it.each(PAGES)("%s names itself, and its pair names it back", async (path, lang, persian, _v, meta) => {
    const m = (await meta()) as Meta, pair = m.alternates.languages;
    expect(m.alternates.canonical).toBe(url(path)); expect(m.openGraph.url).toBe(url(path));
    expect(m.robots).toMatchObject({ index: true, follow: true, "max-image-preview": "large" });
    if (/^\/(?:read|before|ask|gift)/.test(persian)) return expect(pair).toBeUndefined();
    expect(pair).toEqual({ fa: url(persian), en: url(at("en", persian)), "x-default": url(at("en", persian)) });
    const other = PAGES.find(([, l, p]) => l !== lang && p === persian)!;
    expect(((await other[4]()) as Meta).alternates.languages).toEqual(pair);
  });
  it("lists every page in the sitemap, with its pictures and the day it changed", async () => {
    const list = await sitemap();
    expect(PAGES.filter(([p]) => !list.some((x) => same(x.url, url(p)))).map(([p]) => p)).toEqual([]);
    expect(list.filter((x) => !PAGES.some(([p]) => same(x.url, url(p)))).map((x) => x.url)).toEqual([]);
    for (const x of list) {
      expect(String(x.lastModified), x.url).toMatch(/^\d{4}-\d{2}-\d{2}$/); expect(String(x.lastModified) <= today(), x.url).toBe(true);
      expect(x.images!.length, x.url).toBeGreaterThan(0);
      for (const i of x.images!) if (/\.jpg$/.test(i)) expect(existsSync(`public${i.slice(ORIGIN.length)}`), i).toBe(true);
    }
    // Not one date for all of them.
    expect(new Set(list.map((x) => x.lastModified)).size).toBeGreaterThan(1);
  });
  it("has no public page file that is missing here", () => {
    const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "src/app/(site)"], { encoding: "utf8" }).split("\n").filter((f) => f.endsWith("page.tsx")).map((f) => `/${f.slice("src/app/(site)/".length).replace(/\/?page\.tsx$/, "")}`);
    const known = (f: string) => PAGES.some(([p]) => new RegExp(`^${f.replace(/\[\w+\]/g, "[^/]+")}$`).test(p));
    expect(files.filter((f) => !known(f)).sort()).toEqual(["/sooner/[id]", "/visit/[id]"]);
  });
  it("finds a page typed in capitals, and leaves people's own keys alone", async () => {
    const { NextRequest } = await import("next/server"), to = (p: string) => proxy(new NextRequest(url(p))).headers.get("location");
    expect(to("/Treatments/Botox")).toBe(url("/treatments/botox")); expect(to("/EN/book?office=karaj")).toBe(url("/en/book?office=karaj"));
    for (const p of ["/treatments/botox", "/my/AbC", "/c/K7X", "/Nothing/here"]) expect(to(p), p).toBeNull();
    const { config } = await import("@/proxy"), runs = new RegExp(`^${config.matcher[0]}$`);
    for (const p of ["/my/AbC", "/c/K7X", "/_next/static/Ab.js", "/api/Times", "/oauth/Authorize", "/treatments"]) expect(runs.test(p), p).toBe(false);
    expect(runs.test("/Treatments")).toBe(true);
  });
});

describe("pictures for shared links", () => {
  it.each(PAGES)("%s has its own", async (path, lang, persian, _v, meta) => {
    const m = (await meta()) as Meta, [i] = m.openGraph.images, file = `public${i!.url}`;
    expect(m.twitter).toMatchObject({ card: "summary_large_image", title: m.title.absolute, images: [i] });
    expect(m.openGraph).toMatchObject({ title: m.title.absolute, description: m.description, locale: lang === "fa" ? "fa_IR" : "en_US", type: persian === `/read/${ARTICLE}` || persian.startsWith("/ask/") ? "article" : "website" });
    expect({ width: i!.width, height: i!.height }).toEqual(SHARE);
    expect(jpegSize(file), file).toEqual(SHARE); expect(statSync(file).size, file).toBeLessThanOrEqual(92_000);
    expect(i!.alt.length).toBeGreaterThan(20);
    if (lang === "en") expect(i!.alt).not.toMatch(/[\u0600-\u06ff]/);
    const alone = PAGES.filter(([, , p]) => p !== "/privacy" && !p.startsWith("/read/") && !p.startsWith("/ask/"));
    if (alone.some(([p]) => p === path)) expect((await Promise.all(alone.map(async ([, , , , x]) => ((await x()) as Meta).openGraph.images[0]!.url))).filter((u) => u === i!.url)).toHaveLength(1);
  });
  it("keep no font in the repository", () => {
    expect(execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { encoding: "utf8" }).split("\n").filter((f) => /\.(?:woff2?|ttf|otf)$/i.test(f) && !/estedad/i.test(f))).toEqual([]);
  });
});

describe("structured data", () => {
  it.each(PAGES)("%s", async (path, lang, persian, view) => {
    const page = await html(view()), all = nodes(page), of = (type: string) => all.filter((n) => n["@type"] === type), text = page.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<!--.*?-->/g, "");
    // Who and where are the same everywhere, and everything a node points at is on the page.
    expect(of("WebSite")).toHaveLength(1); expect(of("Person")).toHaveLength(1); expect(of("MedicalClinic")).toHaveLength(2);
    const ids = all.flatMap((n) => n["@id"] ?? []), pointed: string[] = [];
    JSON.stringify(all, (k, v) => { if (v && typeof v === "object" && Object.keys(v).length === 1 && "@id" in v) pointed.push(v["@id"]); return v; });
    expect(pointed.filter((id) => !ids.includes(id) && !id.startsWith("https://schema.org/")), path).toEqual([]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of of("MedicalClinic")) for (const k of ["name", "address", "telephone", "geo", "hasMap", "image", "url", "openingHoursSpecification", "sameAs"]) expect(c[k], k).toBeTruthy();
    expect(of("Person")[0]).toMatchObject({ hasCredential: { "@type": "EducationalOccupationalCredential" }, alumniOf: [{}, {}] });
    // Nothing that nobody has said.
    expect(JSON.stringify(all)).not.toMatch(/aggregateRating|"review"|"award"|priceRange|undefined|null/);
    if (!textRead) expect(JSON.stringify(all)).not.toMatch(/reviewedBy|lastReviewed/);
    for (const m of page.match(/<img\b[^>]*>/g) ?? []) expect(m).toMatch(/ alt="/);
    expect(page.match(/<h1/g)).toHaveLength(1);
    if (persian === "/") return expect((of("FAQPage")[0]!.mainEntity as unknown[]).length).toBeGreaterThan(4);

    // The way above the heading is the way in the data.
    const crumbs = of("BreadcrumbList")[0]!.itemListElement as { name: string; item: string; position: number }[], shown = /<nav class="crumbs"[\s\S]*?<\/nav>/.exec(text)![0];
    expect(crumbs.map((c) => c.position)).toEqual(crumbs.map((_, i) => i + 1)); expect(crumbs.at(-1)!.item).toBe(url(path));
    expect([...shown.matchAll(/href="([^"]*)">([^<]*)</g)].map((m) => [url(m[1]!), m[2]])).toEqual(crumbs.slice(0, -1).map((c) => [c.item, c.name]));

    if (persian.startsWith("/ask/")) {
      // One question with one answer, signed, in the words that are read on the page. Nobody who asked is in it, not even how many they were.
      const about = all.find((n) => String(n["@type"]) === "MedicalWebPage,FAQPage") as Node, [q] = about.mainEntity as { name: string; acceptedAnswer: { text: string; author: { "@id": string } } }[];
      expect(text).toContain(q!.name); expect(text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).toContain(q!.acceptedAnswer.text.replace(/\s+/g, " ").slice(0, 60));
      expect(about.dateModified).toMatch(/^\d{4}-\d{2}-\d{2}/); expect(q!.acceptedAnswer.author["@id"]).toBe(of("Person")[0]!["@id"]); expect(about.mainEntity).toHaveLength(1); expect(JSON.stringify(all)).not.toMatch(/upvoteCount|answerCount|QAPage/);
    }
    const t = persian.startsWith("/treatments/") ? treatments.find((x) => persian.endsWith(x.slug)) : undefined;
    if (!t) return;
    const said = treatmentIn(lang, t), own = of("MedicalWebPage")[0]!, does = [...of("MedicalProcedure"), ...of("MedicalTherapy")];
    expect(does).toHaveLength(1);
    for (const k of ["description", "howPerformed", "preparation", "followup"]) expect(does[0]![k], k).toBeTruthy();
    for (const place of said.where ?? []) expect(said.line.toLowerCase(), place).toContain(place.toLowerCase());
    // The day in the data is the day on the page, and the one in the sitemap.
    expect(text).toContain(`<time dateTime="${own.dateModified as string}">`);
    expect((await publicPages()).find((p) => p.path === persian)!.changed).toBe(own.dateModified);
    expect(of("MedicalCondition")).toHaveLength(t.condition ? 1 : 0);
  }, 20_000);
  it("gives prices in rials, ten to a toman", async () => {
    expect(rials(3200)).toBe(32_000_000);
    const prices = (await savedPrices(pool()))!, [karaj] = nodes(await html(createElement(PriceList, { lang: "en" }))).filter((n) => n["@type"] === "MedicalClinic");
    const offers = (karaj!.hasOfferCatalog as { itemListElement: { itemListElement: { name: string; price: number; priceCurrency: string }[] }[] }).itemListElement.flatMap((g) => g.itemListElement);
    expect(offers).toHaveLength(Object.values(prices.figures).filter(([k]) => k !== null).length);
    expect(offers.find((o) => o.name === "CO2 laser, full face")).toMatchObject({ price: prices.figures["co2-face"]![0]! * 10_000, priceCurrency: "IRR" });
  });
  it("dates the treatment text by the day it changed", () => {
    // When this fails, the words of the treatments changed: put today in textChanged (content/treatments.ts), and the new print here.
    const print = createHash("sha256").update(JSON.stringify([treatments.map(({ name, line, steps }) => [name, line, steps]), care, fillerWarning, Object.values(treatmentsEn).map(({ name, line, steps }) => [name, line, steps]), careEn, fillerWarningEn])).digest("hex").slice(0, 16);
    expect([textChanged, print]).toEqual(["2026-12-28", "9799c5e7f1cdd859"]);
  });
});

describe("what crawlers may see", () => {
  it("welcomes them by name, and hides nothing by robots.txt that has to say noindex itself", () => {
    const rules = robots().rules as { userAgent: string | string[]; allow: string; disallow: string }[], named = rules.flatMap((r) => r.userAgent);
    for (const bot of ["*", "Googlebot", "Bingbot", "GPTBot", "OAI-SearchBot", "ClaudeBot", "PerplexityBot", "Google-Extended"]) expect(named).toContain(bot);
    expect(new Set(rules.flatMap((r) => r.disallow))).toEqual(new Set(["/api/"]));
  });
  it("keeps private pages out, by header and in the page", async () => {
    const { default: config } = await import("../next.config"), rules = (await config.headers!()).filter((h) => h.headers.some((x) => x.key === "X-Robots-Tag" && /noindex/.test(x.value)) && !h.has).map((h) => h.source);
    const covered = (p: string) => rules.some((r) => new RegExp(`^${r.replace(/\/:path\*$/, "(?:/.*)?").replace(/:\w+(?=\()/g, "")}$`).test(p));
    for (const p of ["/clinic", "/clinic/login", "/me", "/me/in", "/my/x", "/how/x", "/visit/x", "/sooner/x", "/en/visit/x", "/en/sooner/x", "/c/x", "/g/x", "/n/x", "/oauth/authorize", "/api/times", "/mcp", "/f/x", "/with/x", "/follow/x", "/gift/x"]) expect(covered(p), p).toBe(true);
    for (const [p] of PAGES) expect(covered(p), p).toBe(false);
    const silent = execFileSync("git", ["ls-files", "src/app"], { encoding: "utf8" }).split("\n").filter((f) => /^src\/app\/(?:my|how|c|n|oauth|f|with|follow|gift)\/.*page\.tsx$/.test(f) && !/robots: \{ index: false/.test(readFileSync(f, "utf8")));
    expect(silent).toEqual([]);
    for (const f of ["clinic", "me"]) expect(readFileSync(`src/app/${f}/layout.tsx`, "utf8")).toMatch(/robots: \{ index: false, follow: false \}/);
  });
  it("prints Google's and Bing's marks only once they are set, however they were pasted", () => {
    expect(siteMeta("fa").verification).toBeUndefined();
    vi.stubEnv("GOOGLE_SITE_VERIFICATION", '<meta name="google-site-verification" content="abc" />'); vi.stubEnv("BING_SITE_VERIFICATION", " DEF ");
    expect(siteMeta("en").verification).toEqual({ google: "abc", other: { "msvalidate.01": "DEF" } });
    vi.stubEnv("GOOGLE_SITE_VERIFICATION", "google-site-verification=xyz"); expect(siteMeta("fa").verification).toMatchObject({ google: "xyz" });
  });
  it("gives assistants every treatment in full, in both languages", async () => {
    const text = await (await full()).text();
    for (const t of treatments) for (const lang of langs) { const s = treatmentIn(lang, t); expect(text).toContain(s.line); for (const x of s.steps) expect(text).toContain(x); expect(text).toContain(url(at(lang, `/treatments/${t.slug}`))); }
    expect(text).not.toMatch(/undefined|null|NaN/);
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("telling search engines what changed", () => {
  const live = () => { vi.stubEnv("INDEXNOW_KEY", "a-key-for-tests"); vi.stubEnv("VERCEL_ENV", "production"); vi.stubEnv("DATABASE_URL", "postgres://in-this-process"); };
  const web = (status = 200) => { const sent: { host: string; key: string; keyLocation: string; urlList: string[] }[] = []; return { sent, send: (async (_: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return new Response(null, { status }); }) as unknown as typeof fetch }; };
  it("stays silent without a key, in the demo and on a preview", async () => {
    const w = web(); expect(await announce(pool(), w.send)).toBe(0);
    vi.stubEnv("INDEXNOW_KEY", "a-key-for-tests"); expect(await announce(pool(), w.send)).toBe(0);
    live(); vi.stubEnv("VERCEL_ENV", "preview"); expect(await announce(pool(), w.send)).toBe(0);
    live(); vi.stubEnv("INDEXNOW_KEY", "short"); expect(indexNowKey()).toBeNull(); expect(await announce(pool(), w.send)).toBe(0);
    expect(w.sent).toEqual([]);
  });
  it("sends every page once, then only what changed, and tries again after a refusal", async () => {
    live();
    const no = web(429); await expect(announce(pool(), no.send)).rejects.toThrow("429");
    const w = web(202); expect(await announce(pool(), w.send)).toBe(PAGES.length);
    expect(w.sent[0]).toMatchObject({ host: "www.dr-maryam.com", key: "a-key-for-tests", keyLocation: `${ORIGIN}/a-key-for-tests.txt` });
    expect(await announce(pool(), w.send)).toBe(0);
    await pool().query("update clinic.hours set closes = '21:00' where office = 'tehran'");
    await announce(pool(), w.send);
    expect(w.sent).toHaveLength(2);
    expect(w.sent[1]!.urlList.sort()).toEqual(["/", "/en", "/offices/tehran", "/en/offices/tehran", "/book", "/en/book"].map(url).sort());
  }, 20_000);
  it("serves the key at the site's own address, and nothing without one", async () => {
    const { default: config } = await import("../next.config"), rules = async () => (await config.rewrites!()) as { source: string; destination: string }[];
    expect(keyFile().status).toBe(404); expect(await rules()).toEqual([]);
    vi.stubEnv("INDEXNOW_KEY", "a-key-for-tests");
    expect(await keyFile().text()).toBe("a-key-for-tests"); expect(await rules()).toEqual([{ source: "/a-key-for-tests.txt", destination: "/api/indexnow" }]);
  });
});
