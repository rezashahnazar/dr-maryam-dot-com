import { opened } from "@/lib/campaigns";
import { hasDb, pool } from "@/lib/db";

/** The link in a campaign's letter. */
export async function GET(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const to = hasDb() ? await opened(pool(), (await params).key, new URL(req.url).searchParams.get("t") ?? "").catch(() => "/book") : "/book";
  return new Response(null, { status: 302, headers: { Location: to === "/me" ? to : `${to}#from=letter`, "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" } });
}
