import { opened } from "@/lib/campaigns";
import { hasDb, pool } from "@/lib/db";

/** The link in a campaign's letter. */
export async function GET(_: Request, { params }: { params: Promise<{ key: string }> }) {
  const to = hasDb() ? await opened(pool(), (await params).key).catch(() => "/book") : "/book";
  return new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" } });
}
