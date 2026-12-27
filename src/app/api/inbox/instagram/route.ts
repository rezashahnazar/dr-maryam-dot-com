import { hasDb, pool } from "@/lib/db";
import { fromInstagram, isMeta, isVerify } from "@/lib/inbound";

/** Meta checks the address once, when it is typed into their settings. */
export function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  return q.get("hub.mode") === "subscribe" && isVerify("instagram", q.get("hub.verify_token")) ? new Response(q.get("hub.challenge") ?? "") : new Response(null, { status: 403 });
}
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 500_000 || !isMeta("instagram", raw, req.headers.get("x-hub-signature-256")) || !hasDb()) return new Response(null, { status: 403 });
  try { await fromInstagram(pool(), JSON.parse(raw)); } catch (e) {
    console.error("An Instagram message was not saved", e instanceof Error ? e.message : e);
    // Meta sends it again after an error.
    return new Response(null, { status: 500 });
  }
  return new Response("ok");
}
