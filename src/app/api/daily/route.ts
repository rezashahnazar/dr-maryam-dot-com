import { after } from "next/server";
import { readAhead } from "@/lib/ai";
import { hasDb, pool } from "@/lib/db";
import { sendFollowups } from "@/lib/followups";
import { renewInstagram, sweepLetters } from "@/lib/inbound";
import { campaignsMorning } from "@/lib/campaigns";
import { morning } from "@/lib/club";
import { digest, flush, flushAll } from "@/lib/mail";
import { forgetOnce } from "@/lib/once";
import { askReviews } from "@/lib/reviews";

export const maxDuration = 300;

/**
 * Vercel calls this each morning. It writes the day's summary once, and hands over letters that failed or were too far
 * ahead. Calling it again does nothing new, so it needs no password.
 */
export async function GET() {
  if (!hasDb()) return Response.json({ ok: true });
  const db = pool();
  await renewInstagram(db);
  await sweepLetters(db);
  await sendFollowups(db);
  await askReviews(db);
  await morning(db);
  await campaignsMorning(db);
  await digest(db);
  const out = await flush(db);
  after(() => flushAll(db));
  await db.query("delete from clinic.attempts where at < now() - interval '1 day'");
  await db.query("delete from clinic.challenges where until < now()");
  await db.query("delete from clinic.outbox where created_at < now() - interval '120 days' and status <> 'waiting'");
  await forgetOnce(db);
  // Reading records ahead takes longer than the answer has to.
  after(() => readAhead(db).then(() => {}, (e: Error) => console.error("Records were not read ahead", e.message)));
  return Response.json({ ok: true, ...out }, { headers: { "Cache-Control": "no-store" } });
}
