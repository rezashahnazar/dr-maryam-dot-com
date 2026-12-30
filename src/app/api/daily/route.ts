import { after } from "next/server";
import { readAhead } from "@/lib/ai";
import { clockNow } from "@/lib/days";
import { hasDb, pool } from "@/lib/db";
import { sendFollowups } from "@/lib/followups";
import { renewInstagram, sweepLetters } from "@/lib/inbound";
import { campaignsMorning } from "@/lib/campaigns";
import { announceQuietly } from "@/lib/indexnow";
import { morning } from "@/lib/club";
import { digest } from "@/lib/mail";
import { deliver, deliverAll, forgetNotices } from "@/lib/notify";
import { forgetOnce } from "@/lib/once";
import { askReviews } from "@/lib/reviews";
import { forgetRuns } from "@/lib/runs";
import { forgetOld } from "@/lib/turns";

export const maxDuration = 300;

/**
 * Vercel calls this each morning. It writes the day's summary once, and hands over letters that failed or were too far
 * ahead. Calling it again does nothing new, and before eight it does nothing at all, so nobody else can choose the hour
 * patients hear from the clinic. With CRON_SECRET set, only Vercel may call it.
 */
export async function GET(req: Request) {
  const key = process.env.CRON_SECRET;
  if (key ? req.headers.get("authorization") !== `Bearer ${key}` : clockNow() < "08:00") return new Response(null, { status: key ? 401 : 204 });
  if (!hasDb()) return Response.json({ ok: true });
  const db = pool();
  await renewInstagram(db);
  await sweepLetters(db);
  await sendFollowups(db);
  await askReviews(db);
  await morning(db);
  await campaignsMorning(db);
  await digest(db);
  const out = await deliver(db);
  after(() => deliverAll(db));
  await db.query("delete from clinic.attempts where at < now() - interval '1 day'");
  await db.query("delete from clinic.challenges where until < now()");
  await db.query("delete from clinic.outbox where created_at < now() - interval '120 days' and status <> 'waiting'");
  await forgetNotices(db);
  await forgetOnce(db);
  await forgetOld(db);
  await forgetRuns(db);
  // Words that changed with a new version of the site are told here, once. What is saved in the app is told when it is saved.
  after(() => announceQuietly(db));
  // Reading records ahead takes longer than the answer has to.
  after(() => readAhead(db).then(() => {}, (e: Error) => console.error("Records were not read ahead", e.message)));
  return Response.json({ ok: true, ...out }, { headers: { "Cache-Control": "no-store" } });
}
