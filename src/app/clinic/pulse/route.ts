import { pool } from "@/lib/db";
import { present, pulseOf, version } from "@/lib/live";
import { markOf } from "@/lib/notice-room";
import { turn } from "@/app/turn";
import { me } from "../session";

const seen = new Map<string, number>();
/** The same as the open line, asked for: whether anything has changed, for this person too, and which version of the app is live. No name, no number of anything. */
export async function GET() {
  const s = await me();
  if (!s) return new Response(null, { status: 401 });
  const db = pool(), ref = `staff:${s.id}`, [row, t] = await Promise.all([pulseOf(db), markOf(db, ref)]);
  if (Date.now() - (seen.get(ref) ?? 0) > 30_000) { seen.set(ref, Date.now()); await present(db, [ref]); }
  if (row.due) turn();
  return Response.json({ n: row.n, v: version(), t }, { headers: { "Cache-Control": "no-store" } });
}
