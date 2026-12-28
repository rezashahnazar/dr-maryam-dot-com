/** What the models did and what it cost, without a word of what was said. Once the day's money is spent they rest until tomorrow. */
import { hasDb, many, one, pool, type Q } from "./db";
import { today } from "./days";
import type { Why } from "./line";
import { demo } from "./mode";

export type Ended = Why | "empty" | "cut" | "limit";
export type Run = { kind: string; model: string; ok: boolean; why?: Ended | null; ms: number; tokens?: number | null; usd?: number | null };
/** In dollars, for one day, unless AI_DAILY_USD says otherwise. A mistake or an attack can cost no more than this. */
export const dailyLimit = () => { const n = Number(process.env.AI_DAILY_USD); return Number.isFinite(n) && n > 0 ? n : 4; };

const shared = globalThis as unknown as { clinicSpent?: { day: string; usd: number; at: number } };
/** Written after the work, and never in its way. */
export async function keepRun(r: Run, q?: Q) {
  if (shared.clinicSpent?.day === today()) shared.clinicSpent.usd += r.usd ?? 0;
  if (!q && (!hasDb() || demo())) return;
  // A slow database must not hold up an answer that is already here.
  await Promise.race([new Promise((r) => { const t = setTimeout(r, 800); (t as { unref?: () => void }).unref?.(); }), (q ?? pool()).query("insert into clinic.runs (kind, model, ok, why, ms, tokens, usd) values ($1, $2, $3, $4, $5, $6, $7)", [r.kind, r.model.slice(0, 80), r.ok, r.why ?? null, Math.round(r.ms), r.tokens ?? null, r.usd ?? 0]).catch((e: Error) => console.error("A run was not written down", e.name))]);
}
export const spentToday = async (q: Q) => Number((await one<{ usd: number }>(q, "select coalesce(sum(usd), 0) as usd from clinic.runs where at >= $1::date", [today()]))!.usd);
/** Looked up once a minute. If the book cannot be read, work goes on: the pieces of work have their own limits. */
export async function moneyLeft(q?: Q): Promise<boolean> {
  if (!q && (!hasDb() || demo())) return true;
  const s = shared.clinicSpent;
  if (s && s.day === today() && Date.now() - s.at < 60_000) return s.usd < dailyLimit();
  const usd = await spentToday(q ?? pool()).catch(() => null);
  if (usd === null) return true;
  shared.clinicSpent = { day: today(), usd, at: Date.now() };
  return usd < dailyLimit();
}
export const forgetSpent = () => { delete shared.clinicSpent; };
export const forgetRuns = (q: Q) => q.query("delete from clinic.runs where at < now() - interval '90 days'");
/** For the settings page: the last thirty days, by kind of work. */
export const runsOf = (q: Q) => many<{ kind: string; n: number; failed: number; ms: number }>(q, "select kind, count(*)::int as n, count(*) filter (where not ok)::int as failed, coalesce(percentile_cont(0.5) within group (order by ms) filter (where ok), 0)::int as ms from clinic.runs where at > now() - interval '30 days' group by 1 order by 2 desc");
