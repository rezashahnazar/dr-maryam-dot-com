import { indexNowKey } from "@/lib/indexnow";

/** The key file IndexNow asks for. next.config.ts serves it at /<key>.txt; without a key there is nothing here. */
export const dynamic = "force-dynamic";
export function GET() {
  const key = indexNowKey();
  return key ? new Response(key, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600", "X-Robots-Tag": "noindex" } }) : new Response(null, { status: 404 });
}
