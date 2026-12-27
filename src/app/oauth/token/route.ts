import { exchange } from "@/lib/agents";
import { hasDb, pool } from "@/lib/db";
import { demo } from "@/lib/mode";
import { allow, visitorKey } from "@/lib/staff";

const open = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store", Pragma: "no-cache" };
export const OPTIONS = () => new Response(null, { status: 204, headers: { ...open, "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "POST" } });
export async function POST(req: Request) {
  if (!hasDb() || demo()) return Response.json({ error: "temporarily_unavailable" }, { status: 503, headers: open });
  const f = Object.fromEntries(new URLSearchParams((await req.text()).slice(0, 8000)));
  if (!(await allow(pool(), `agent-token:${visitorKey(req.headers)}`, 120, 15))) return Response.json({ error: "slow_down" }, { status: 429, headers: open });
  const out = await exchange(pool(), f);
  return Response.json(out, { status: "error" in out ? 400 : 200, headers: open });
}
