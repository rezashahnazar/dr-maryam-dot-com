import { turn } from "@/app/turn";
import { hasDb, pool } from "@/lib/db";
import { receipt } from "@/lib/notify";

/** A notification says that it was shown or touched, and hears whether its matter still stands. The id is known only to the device it was sent to. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, b = (await req.json().catch(() => null)) as { did?: unknown } | null;
  if (!hasDb() || (b?.did !== "shown" && b?.did !== "opened")) return new Response(null, { status: 422 });
  const still = await receipt(pool(), id, b.did);
  turn();
  return Response.json({ still }, { headers: { "Cache-Control": "no-store" } });
}
