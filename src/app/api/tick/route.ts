import { hasDb, pool } from "@/lib/db";
import { tick } from "@/lib/notify";

export const maxDuration = 60;
/** For a clock outside, such as a line in vercel.json that calls it every few minutes. It sends only what is due, so anyone may call it. */
export async function GET() {
  if (hasDb()) await tick(pool());
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
