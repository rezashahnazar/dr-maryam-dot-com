import { pool } from "@/lib/db";
import { seeAll, toldStaff } from "@/lib/notice-room";
import { openNotice } from "@/lib/notify";
import { me } from "../session";

const plain = { headers: { "Cache-Control": "no-store" } };
export async function GET() {
  const s = await me();
  return s ? Response.json(await toldStaff(pool(), s), plain) : new Response(null, { status: 401 });
}
/** Marks what was looked at. The cookie is sent only by our own pages, so nobody else can do it for them. */
export async function POST(req: Request) {
  const s = await me(), b = (await req.json().catch(() => null)) as { open?: unknown; all?: unknown } | null;
  if (!s) return new Response(null, { status: 401 });
  const ref = `staff:${s.id}`;
  if (typeof b?.open === "string" && /^[0-9a-f-]{36}$/.test(b.open)) await openNotice(pool(), b.open, ref);
  else if (b?.all) await seeAll(pool(), ref);
  return new Response(null, { status: 204 });
}
