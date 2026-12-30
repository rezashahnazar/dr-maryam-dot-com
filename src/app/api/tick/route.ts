import { hasDb, pool } from "@/lib/db";
import { tick } from "@/lib/notify";

export const maxDuration = 60;
/** The clock: vercel.json calls it once an hour from half past eight to half past nine in the evening in Tehran, each hour a line of its own, so it works on every plan. It sends only what is due, so anyone may call it. */
export async function GET() {
  if (hasDb()) await tick(pool());
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
