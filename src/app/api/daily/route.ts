import { hasDb, pool } from "@/lib/db";
import { renewInstagram } from "@/lib/inbound";
import { digest, flush } from "@/lib/mail";

/**
 * Vercel calls this each morning. It writes the day's summary once, and hands over letters that failed or were too far
 * ahead. Calling it again does nothing new, so it needs no password.
 */
export async function GET() {
  if (!hasDb()) return Response.json({ ok: true });
  const db = pool();
  await renewInstagram(db);
  await digest(db);
  const out = await flush(db);
  await db.query("delete from clinic.attempts where at < now() - interval '1 day'");
  await db.query("delete from clinic.outbox where created_at < now() - interval '120 days'");
  return Response.json({ ok: true, ...out }, { headers: { "Cache-Control": "no-store" } });
}
