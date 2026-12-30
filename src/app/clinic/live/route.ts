import { pool } from "@/lib/db";
import { demo } from "@/lib/mode";
import { openLine, pulseOf } from "@/lib/live";
import { markOf } from "@/lib/notice-room";
import { staffOf } from "@/lib/staff";
import { me, token } from "../session";

export const maxDuration = 300;
/** The open line of a screen of the clinic app. It carries numbers that say "look again", never what there is to see. */
export async function GET(req: Request) {
  const s = await me();
  if (!s) return new Response(null, { status: 401 });
  const db = pool(), t = await token(), ref = `staff:${s.id}`, [p, mark] = await Promise.all([pulseOf(db), markOf(db, ref)]);
  return openLine({ ref, all: true, t: mark, n: p.n, still: async () => demo() || Boolean(t && (await staffOf(db, t))), signal: req.signal });
}
