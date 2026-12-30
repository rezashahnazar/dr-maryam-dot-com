import { pool } from "@/lib/db";
import { openLine } from "@/lib/live";
import { mineBy } from "@/lib/me";
import { demo } from "@/lib/mode";
import { markOf } from "@/lib/notice-room";
import { mine, mineToken } from "../session";

export const maxDuration = 300;
/** The open line of a patient's own page. It hears only about them, and only that there is something. */
export async function GET(req: Request) {
  const m = await mine();
  if (!m) return new Response(null, { status: 401 });
  const db = pool(), t = await mineToken(), ref = `patient:${m.id}`;
  return openLine({ ref, all: false, n: "", t: await markOf(db, ref), still: async () => demo() || Boolean(await mineBy(db, t)), signal: req.signal });
}
