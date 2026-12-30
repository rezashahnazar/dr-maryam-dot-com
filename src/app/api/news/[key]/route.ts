import { stopNews } from "@/lib/campaigns";
import { hasDb, pool } from "@/lib/db";
import { unfollow } from "@/lib/follow";

/** The one-press button that mail programs show beside a letter. */
export async function POST(_: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  // The same button stands beside a letter on a subject someone follows; each kind of key opens only its own.
  if (hasDb() && !(await stopNews(pool(), key))) await unfollow(pool(), key);
  return new Response(null, { status: 200, headers: { "Cache-Control": "no-store" } });
}
