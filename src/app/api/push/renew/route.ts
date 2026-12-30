import { hasDb, pool } from "@/lib/db";
import { pushOn, readSub, renewPush } from "@/lib/push";

/** A browser that was given a new address says so with the old one. Whoever knows the old one is that browser. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { old?: unknown; sub?: unknown } | null, sub = readSub(b?.sub);
  if (!hasDb() || !pushOn() || !sub || typeof b?.old !== "string") return new Response(null, { status: 422 });
  return new Response(null, { status: (await renewPush(pool(), b.old, sub)) ? 204 : 404, headers: { "Cache-Control": "no-store" } });
}
