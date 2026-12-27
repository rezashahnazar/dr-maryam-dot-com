import { register } from "@/lib/agents";
import { hasDb, pool } from "@/lib/db";
import { demo } from "@/lib/mode";
import { visitorKey } from "@/lib/staff";

const open = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };
export const OPTIONS = () => new Response(null, { status: 204, headers: { ...open, "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "POST" } });
/** For clients that do not yet have a public address of their own. It gives nothing but a name to ask with. */
export async function POST(req: Request) {
  if (!hasDb() || demo()) return Response.json({ error: "temporarily_unavailable" }, { status: 503, headers: open });
  const text = await req.text(); let body: unknown = null;
  try { body = text.length < 20_000 ? JSON.parse(text) : null; } catch { /* said below */ }
  const out = body ? await register(pool(), body, visitorKey(req.headers)) : ({ error: "invalid_client_metadata" } as const);
  return Response.json(out, { status: "error" in out ? 400 : 201, headers: open });
}
