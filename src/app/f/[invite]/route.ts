import { inviter } from "@/lib/club";
import { hasDb, pool } from "@/lib/db";

/** A member's invitation. It remembers who sent the visitor for a month, and says nothing about either of them. */
export async function GET(req: Request, { params }: { params: Promise<{ invite: string }> }) {
  const invite = (await params).invite.toLowerCase(), known = hasDb() && /^[a-z0-9]{6}$/.test(invite) ? await inviter(pool(), invite).catch(() => null) : null;
  const headers = new Headers({ Location: known ? "/book#from=friend" : "/book", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
  if (known) headers.append("Set-Cookie", `friend=${invite}; Path=/api/visits; Max-Age=2592000; HttpOnly; SameSite=Lax${new URL(req.url).protocol === "https:" || process.env.VERCEL ? "; Secure" : ""}`);
  return new Response(null, { status: 302, headers });
}
