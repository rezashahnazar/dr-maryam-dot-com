import { pool } from "@/lib/db";
import { openLine } from "@/lib/live";
import { markOf } from "@/lib/notice-room";
import { holder } from "@/lib/passes";
import { mine } from "@/app/me/session";

export const maxDuration = 300;
/** The same line, for a page opened by its private link. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, m = await mine(token);
  if (!m) return new Response(null, { status: 401 });
  const db = pool(), ref = `patient:${m.id}`;
  return openLine({ ref, all: false, n: "", t: await markOf(db, ref), still: async () => Boolean(await holder(db, token)), signal: req.signal });
}
