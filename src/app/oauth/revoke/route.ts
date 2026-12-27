import { revokeToken } from "@/lib/agents";
import { hasDb, pool } from "@/lib/db";

const open = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };
export const OPTIONS = () => new Response(null, { status: 204, headers: { ...open, "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "POST" } });
export async function POST(req: Request) {
  const token = new URLSearchParams((await req.text()).slice(0, 4000)).get("token");
  if (token && hasDb()) await revokeToken(pool(), token);
  return new Response(null, { status: 200, headers: open });
}
