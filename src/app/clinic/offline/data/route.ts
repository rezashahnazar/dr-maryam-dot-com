import { pool } from "@/lib/db";
import { snapshot, sync, type Sent } from "@/lib/offline";
import { me } from "../../session";

export async function GET() {
  const s = await me();
  return s ? Response.json(await snapshot(pool(), s), { headers: { "Cache-Control": "no-store" } }) : new Response(null, { status: 401 });
}
/** Entries made without internet, from the person this device was set up for. */
export async function POST(req: Request) {
  if ((req.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin" || !req.headers.get("content-type")?.includes("json")) return new Response(null, { status: 403 });
  const s = await me();
  if (!s) return new Response(null, { status: 401 });
  const body = (await req.json().catch(() => null)) as { staff?: string; ops?: Sent[]; now?: number } | null;
  if (body?.staff !== s.id || !Array.isArray(body.ops)) return new Response(null, { status: 409 });
  return Response.json({ results: await sync(pool(), s, body.ops, body.now) });
}
