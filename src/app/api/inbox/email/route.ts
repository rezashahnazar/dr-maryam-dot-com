import { hasDb, pool } from "@/lib/db";
import { fromResend, isMailbox } from "@/lib/inbound";
import { turn } from "@/app/turn";

export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 500_000 || !hasDb() || !(await isMailbox(pool(), raw, req.headers))) return new Response(null, { status: 403 });
  try { await fromResend(pool(), JSON.parse(raw)); } catch (e) {
    console.error("A letter was not saved", e instanceof Error ? e.message : e);
    // Resend tries again after an error.
    return new Response(null, { status: 500 });
  }
  turn();
  return new Response("ok");
}
