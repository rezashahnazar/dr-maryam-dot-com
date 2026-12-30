/**
 * The public site, counted by the day: which page, from what kind of place, and how far people went towards a visit. A hit
 * is added to a sum and is gone. No cookie, no mark on the visitor, no address, no browser's name, nothing that could be
 * laid beside another table to find a person.
 */
import { isSource, isStep, type Source, type Step } from "@/content/found";
import { isOfficeId } from "@/content/practice";
import { bySlug } from "@/content/treatments";
import { today } from "./days";
import type { Q } from "./db";

/** Programs that look at pages: search engines, previews in messengers, tests. They say so in their name. */
const BOT = /bot\b|bot[/ ;]|crawl|spider|slurp|scrap|preview|externalhit|facebookcatalog|whatsapp\/|telegrambot|headless|lighthouse|pagespeed|monitor|uptime|curl|wget|python|okhttp|axios|undici|node-fetch|go-http|java\/|libwww|phantom|puppeteer|playwright/i;
export const isBot = (agent: string | null) => !agent || agent.length < 20 || BOT.test(agent);

export type Hit = { page: string; source: Source; step: Step };
const PLAIN = new Set(["/", "/book", "/prices", "/before-after", "/privacy", "/treatments", "/read", "/ask", "/gift"]);
/** One page, whichever language it was read in. Anything that is not a page of this site is nobody's business and is dropped. */
export function pageOf(path: unknown): string | null {
  if (typeof path !== "string" || path.length > 90) return null;
  const p = path.replace(/[?#].*$/, "").replace(/^\/en(?=\/|$)/, "").replace(/(?<=.)\/$/, "") || "/", [, part, slug, more] = p.split("/");
  if (PLAIN.has(p)) return p;
  if (more !== undefined || !slug) return null;
  if (part === "treatments") return bySlug(slug) ? p : null;
  if (part === "offices") return isOfficeId(slug) ? p : null;
  // Whether there is such an article is looked at when the sums are written.
  return (part === "read" || part === "ask") && /^[a-z0-9][a-z0-9-]{2,60}$/.test(slug) ? p : null;
}
/** Only what is known is read, whatever a browser sends, and no more than a page could ever send at once. */
export function readHits(raw: unknown): Hit[] {
  const o = raw as { from?: unknown; hits?: unknown } | null, source = isSource(o?.from) ? o.from : null;
  if (!source || !Array.isArray(o?.hits)) return [];
  return o.hits.slice(0, 12).flatMap((h) => { const [step, path] = Array.isArray(h) ? h : [], page = pageOf(path); return isStep(step) && page ? [{ page, source, step }] : []; });
}

/* The sums of a few seconds are kept here and written together, so a busy evening does not keep the database awake for each page. */
const waiting = new Map<string, number>();
export function add(hits: readonly Hit[]): boolean {
  const first = !waiting.size;
  for (const h of hits) { const k = `${h.page} ${h.source} ${h.step}`; waiting.set(k, (waiting.get(k) ?? 0) + 1); }
  return first && waiting.size > 0;
}
export async function flushSeen(q: Q, day = today()) {
  const rows = [...waiting].map(([k, n]) => { const [page, source, step] = k.split(" "); return { page, source, step, n }; });
  waiting.clear();
  if (!rows.length) return;
  await q.query(`insert into clinic.site_days (day, page, source, step, n) select $2, r.page, r.source, r.step, r.n from jsonb_to_recordset($1::jsonb) as r(page text, source text, step text, n int)
    where r.page !~ '^/(read|ask)/' or exists (select 1 from clinic.pieces p where p.published_at is not null and '/read/' || p.slug = r.page) or exists (select 1 from clinic.questions p where p.published_at is not null and '/ask/' || p.slug = r.page) order by 2, 3, 4
    on conflict (day, page, source, step) do update set n = clinic.site_days.n + excluded.n`, [JSON.stringify(rows), day]);
}
/* Someone who wants to spoil the numbers is slowed down by a count in memory that is never written anywhere. */
const busy = new Map<string, { n: number; at: number }>();
export function tooMany(key: string, now = Date.now(), most = 90) {
  if (busy.size > 5000) busy.clear();
  const b = busy.get(key);
  if (!b || now - b.at > 600_000) { busy.set(key, { n: 1, at: now }); return false; }
  return ++b.n > most;
}
/** Two years of daily sums are enough to compare a season with the last one. */
export const forgetSeen = (q: Q) => q.query("delete from clinic.site_days where day < $1::date - 800", [today()]);
