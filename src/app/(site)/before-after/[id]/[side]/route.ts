import { hasDb, pool } from "@/lib/db";
import { pairBytes } from "@/lib/gallery";
import { note } from "@/lib/note";

/** Kept only briefly by browsers and servers in between, so a picture taken back is gone within minutes. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; side: string }> }) {
  const { id, side } = await params, bytes = hasDb() ? await pairBytes(pool(), id, side).catch((e) => (note("A picture could not be read", e), undefined)) : null;
  // Not gone, only out of reach: nobody may remember this answer.
  if (bytes === undefined) return new Response(null, { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "30" } });
  if (!bytes?.length) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(bytes, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=300, s-maxage=120", "X-Robots-Tag": "noindex", "Cross-Origin-Resource-Policy": "same-origin" } });
}
