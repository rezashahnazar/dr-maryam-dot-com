import { after } from "next/server";
import { hasDb, pool } from "@/lib/db";
import { note } from "@/lib/note";
import { add, flushSeen, isBot, readHits, tooMany } from "@/lib/seen";
import { visitorKey } from "@/lib/staff";

const none = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } }), SOME = 5_000;
/** One page of the site was read. It is added to today's sums, and nothing about whoever read it is kept. The answer is always the same. */
export async function POST(req: Request) {
  if (!hasDb() || req.headers.get("sec-fetch-site") !== "same-origin" || isBot(req.headers.get("user-agent")) || tooMany(visitorKey(req.headers))) return none();
  const text = await req.text().catch(() => "");
  let raw: unknown = null;
  try { raw = text.length < 2_000 ? JSON.parse(text) : null; } catch { /* not ours */ }
  if (add(readHits(raw))) after(async () => { await new Promise((r) => setTimeout(r, SOME)); await flushSeen(pool()).catch((e) => note("The day's sums were not written", e)); });
  return none();
}
