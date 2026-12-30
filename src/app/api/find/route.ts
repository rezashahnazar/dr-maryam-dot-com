import { faq } from "@/content/faq";
import { asLang, type Lang } from "@/content/lang";
import { officeIds, type OfficeId } from "@/content/practice";
import { pricesIn } from "@/content/said";
import { chosen } from "@/lib/chosen";
import { siteParts } from "@/lib/community";
import type { Found } from "@/lib/concierge";
import { hasDb, one, pool } from "@/lib/db";
import { publicFacts, visitFee } from "@/lib/facts";
import { askGuide, roomToday, stageOf } from "@/lib/guide";
import { aiOn } from "@/lib/model";
import { askPage, firstWords } from "@/lib/questions";
import { currentPrices } from "@/lib/pricebook";
import { priced } from "@/lib/prices";
import type { Site } from "@/lib/reply";
import { hoursText } from "@/lib/schedule";
import { bookingOpen, publicHours } from "@/lib/site";
import { allow, visitorKey } from "@/lib/staff";
import { alarmIn } from "@/lib/warning";

/** Everything the field needs to answer by itself. The same for everyone, so it waits close to each reader. */
export async function GET(req: Request) {
  const lang = asLang(new URL(req.url).searchParams.get("lang")), [prices, open, hours, facts, ask, parts, guide] = await Promise.all([currentPrices(), bookingOpen(), publicHours(), publicFacts(), askPage(), siteParts(), hasDb() ? stageOf(pool()).catch(() => "off") : "off"]);
  const text = Object.fromEntries(officeIds.map((o) => [o, hoursText(o, hours, lang)])) as Record<OfficeId, string | null>;
  const site: Site = {
    prices: prices && { asOf: prices.asOf, rows: pricesIn(lang, priced(prices)).flatMap((g) => g.items.map((i) => ({ id: i.id, name: i.name, note: i.note, for: i.for, at: prices.figures[i.id]! }))) },
    faq: [...faq(open, text, lang, { unit: facts.unit, fee: visitFee(facts, lang) })], open, hours: text, fee: visitFee(facts, lang), ...(lang === "fa" && { guide: guide === "patients", gift: parts.gifts, ask: ask.open, asked: ask.all.slice(0, 80).map((a) => ({ q: a.title, a: firstWords(a.answer, 90), href: `/ask/${a.slug}` })) }),
  };
  // What was put together while the database was away knows no booking and no fee. It must not be handed out for the rest of the day.
  if (hasDb() && !(await one(pool(), "select 1 as up").catch(() => null))) return Response.json(site, { headers: { "Cache-Control": "no-store" } });
  return Response.json(site, { headers: { "Cache-Control": "public, max-age=60, s-maxage=600, stale-while-revalidate=86400" } });
}

/** Asked only when the field was not sure. Whatever fails here, the visitor still gets what their own browser found. */
export async function POST(req: Request) {
  if ((req.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return new Response(null, { status: 403 });
  const body = (await req.json().catch(() => null)) as { q?: unknown; lang?: unknown } | null, q = typeof body?.q === "string" ? body.q.trim().slice(0, 300) : "", lang: Lang = asLang(body?.lang);
  const say = (x: { /** Null when a model read it and it is about nothing here. Left out when nobody could be asked. */ found?: Found | null; said?: { text: string; page?: { title: string; href: string } }; warning?: string }) => Response.json(x, { headers: { "Cache-Control": "no-store" } });
  // The browser has already answered a warning sign in the fixed words. It never reaches a model.
  if (q.length < 3 || alarmIn(q) || !aiOn() || !hasDb()) return say({});
  try {
    const db = pool(), who = visitorKey(req.headers);
    if (!(await allow(db, `find:${who}`, 30, 60)) || !(await allow(db, "find", 1500, 1440))) return say({});
    // The guide writes only once the doctor has opened it, and only in Persian. It reads warning signs a second time.
    const writes = lang === "fa" && (await stageOf(db)) === "patients" && (await roomToday(db)) && (await allow(db, `ask:${who}`, 12, 60));
    const [found, said] = await Promise.all([chosen(q), writes ? askGuide(db, "patients", q).catch(() => null) : null]);
    if (said?.kind === "warning") return say({ warning: said.text });
    return say({ found, ...(said?.kind === "answer" && { said: { text: said.text, page: said.page } }) });
  } catch (e) {
    console.error("The site's field got no help", e instanceof Error ? e.name : "unknown");
    return say({});
  }
}
