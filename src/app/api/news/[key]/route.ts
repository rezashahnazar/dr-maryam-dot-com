import { stopNews } from "@/lib/campaigns";
import { hasDb, pool } from "@/lib/db";

/** The one-press button that mail programs show beside a letter. */
export async function POST(_: Request, { params }: { params: Promise<{ key: string }> }) {
  if (hasDb()) await stopNews(pool(), (await params).key);
  return new Response(null, { status: 200, headers: { "Cache-Control": "no-store" } });
}
