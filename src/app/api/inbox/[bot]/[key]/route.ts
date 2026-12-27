import { hasDb, pool } from "@/lib/db";
import { fromBot, isHook } from "@/lib/inbound";

export async function POST(req: Request, { params }: { params: Promise<{ bot: string; key: string }> }) {
  const { bot, key } = await params;
  if ((bot !== "telegram" && bot !== "bale") || !isHook(bot, key) || !hasDb()) return new Response(null, { status: 404 });
  const u = await req.json().catch(() => null);
  if (!u) return new Response(null, { status: 400 });
  try { await fromBot(pool(), bot, u); } catch (e) {
    console.error("A bot message was not saved", e instanceof Error ? e.message : e);
    return new Response(null, { status: 500 });
  }
  return new Response("ok");
}
