import { pool } from "@/lib/db";
import { changes, cursor } from "@/lib/hub";
import { clinicalOn } from "@/lib/mode";
import { forHub } from "../caller";

export const POST = (req: Request) => forHub(req, async (hub) => {
  const b = (await req.json().catch(() => null)) as { after?: string; next?: { i: number; k: string } } | null;
  if (!b || typeof b.after !== "string" || !/^\d{1,20}$/.test(b.after) || !Number.isInteger(b.next?.i) || typeof b.next?.k !== "string") return new Response(null, { status: 400 });
  // Asked before the rows are read, so a change made meanwhile is sent twice and never missed.
  const upTo = await cursor(pool());
  return Response.json({ ...(await changes(pool(), b.after, hub.id, clinicalOn(), { i: Math.max(0, b.next!.i), k: b.next!.k })), upTo });
});
