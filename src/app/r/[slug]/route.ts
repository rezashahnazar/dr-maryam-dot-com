import { hasDb, pool } from "@/lib/db";
import { openLink } from "@/lib/inbox";
import { note } from "@/lib/note";
import { isShared } from "@/lib/passon";
import { isBot } from "@/lib/seen";

/** A short link from a reel, or of a page that someone handed on. It remembers which one for a month, so a later booking can say where it came from. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug.toLowerCase();
  const target = hasDb() ? await openLink(pool(), slug, !isBot(req.headers.get("user-agent"))).catch((e) => (note("A link was not counted", e), null)) : null;
  const headers = new Headers({ Location: target ? `${target}#from=${isShared(slug) ? "share" : "reel"}` : "/", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
  if (target) headers.append("Set-Cookie", `from=${slug}; Path=/api/visits; Max-Age=2592000; HttpOnly; SameSite=Lax${new URL(req.url).protocol === "https:" || process.env.VERCEL ? "; Secure" : ""}`);
  return new Response(null, { status: 302, headers });
}
