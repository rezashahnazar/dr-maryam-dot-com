import { pool } from "@/lib/db";
import { present } from "@/lib/live";
import { markOf, seeAll, toldPatient } from "@/lib/notice-room";
import { openNotice } from "@/lib/notify";
import { turn } from "@/app/turn";
import { mine } from "../session";

/** A patient's own list, and what they have seen of it. A private link travels in the body, not in one more address. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { token?: unknown; open?: unknown; all?: unknown; ask?: unknown } | null;
  const m = await mine(typeof b?.token === "string" && b.token ? b.token : undefined);
  if (!m) return new Response(null, { status: 401 });
  const db = pool(), ref = `patient:${m.id}`;
  if (typeof b?.open === "string" && /^[0-9a-f-]{36}$/.test(b.open)) await openNotice(db, b.open, ref);
  else if (b?.all) await seeAll(db, ref);
  else if (b?.ask) { await present(db, [ref]); turn(); return Response.json({ t: await markOf(db, ref) }, { headers: { "Cache-Control": "no-store" } }); }
  else return Response.json(await toldPatient(db, m), { headers: { "Cache-Control": "no-store" } });
  return new Response(null, { status: 204 });
}
