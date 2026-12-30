import { after } from "next/server";
import type { Why } from "@/content/assistant";
import { hasDb, pool } from "@/lib/db";
import type { Staff } from "@/lib/staff";
import { ask, follow, forget, goOn, snapshot, stop, type Asked } from "@/lib/turns";
import { me } from "../session";

/** An answer has a minute; the rest is for closing it properly. */
export const maxDuration = 100;
const HEAD = { "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" };
const no = (why: Why, status = 200, more: object = {}) => Response.json({ why, ...more }, { status, headers: HEAD });

/**
 * Hands over an answer piece by piece, each with its number, so a line that breaks is taken up again after the last one.
 * Closing it closes only this window onto the work, never the work itself.
 */
function pour(req: Request, s: Staff, turn: string, from: number, thread?: string) {
  const text = new TextEncoder(), gone = new AbortController(), signal = AbortSignal.any([req.signal, gone.signal]);
  return new Response(new ReadableStream({
    async start(c) {
      try {
        c.enqueue(text.encode(`event: turn\ndata: ${JSON.stringify({ turn, thread })}\n\n`));
        for await (const p of follow(pool(), s, turn, from, signal)) c.enqueue(text.encode(p ? `id: ${p.n}\ndata: ${JSON.stringify(p.part)}\n\n` : ": \n\n"));
      } catch (e) { if (!signal.aborted) console.error("An answer could not be handed over", e instanceof Error ? e.message : e); }
      finally { try { c.close(); } catch { /* whoever listened has gone */ } }
    },
    cancel: () => gone.abort(),
  }), { headers: { ...HEAD, "Content-Type": "text/event-stream; charset=utf-8" } });
}
const who = async () => (hasDb() ? me() : null);

/** With `turn`: everything after piece `after`, as it comes. Without: the conversation as it stands. */
export async function GET(req: Request) {
  const s = await who(), q = new URL(req.url).searchParams, turn = q.get("turn");
  if (!s) return no("out", 401);
  return turn ? pour(req, s, turn, Math.max(0, Number(q.get("after")) || 0)) : Response.json((await snapshot(pool(), s, q.get("thread"))) ?? {}, { headers: HEAD });
}
export async function POST(req: Request) {
  if ((req.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return new Response(null, { status: 403 });
  const s = await who(), x = (await req.json().catch(() => null)) as Record<string, unknown> | null, text = (k: string) => (typeof x?.[k] === "string" ? (x[k] as string) : "");
  if (!s) return no("out", 401);
  const db = pool(), turn = text("turn");
  if (text("do") === "stop") { await stop(db, s, turn); return new Response(null, { status: 204 }); }
  if (text("do") === "forget") { await forget(db, s, text("thread")); return new Response(null, { status: 204 }); }
  let got: Asked;
  try { got = text("do") === "on" ? await goOn(db, s, turn) : await ask(db, s, { id: turn, thread: text("thread") || null, text: text("text"), place: text("place") }); } catch (e) {
    console.error("A question was not taken", e instanceof Error ? e.message : e);
    return no("broken");
  }
  if ("why" in got) return no(got.why, 200, { turn: got.turn, thread: got.thread });
  // The work goes on when the browser has gone.
  if (got.work) after(got.work);
  return pour(req, s, got.turn, Math.max(0, Number(x?.after) || 0), got.thread);
}
