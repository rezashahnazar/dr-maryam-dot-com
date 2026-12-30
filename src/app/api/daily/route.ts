import { after } from "next/server";
import { readAhead } from "@/lib/ai";
import { clockNow } from "@/lib/days";
import { hasDb, pool } from "@/lib/db";
import { sendFollowups } from "@/lib/followups";
import { lookForLetters, renewInstagram } from "@/lib/inbound";
import { campaignsMorning } from "@/lib/campaigns";
import { announce } from "@/lib/indexnow";
import { morning } from "@/lib/club";
import { digest } from "@/lib/mail";
import { forgetFollowers, tellFollowers } from "@/lib/follow";
import { forgetGifts } from "@/lib/gifts";
import { forgetPosts, sendPosts } from "@/lib/posts";
import { forgetQuestions } from "@/lib/questions";
import { clinicalOn } from "@/lib/mode";
import { forgetMornings, mornings, type Step } from "@/lib/morning";
import { note } from "@/lib/note";
import { deliver, deliverAll, forgetNotices } from "@/lib/notify";
import { moneyMorning } from "@/lib/monthpack";
import { forgetOnce } from "@/lib/once";
import { dropRemoved } from "@/lib/photos";
import { askReviews } from "@/lib/reviews";
import { forgetRuns } from "@/lib/runs";
import { forgetSeen } from "@/lib/seen";
import { forgetOld } from "@/lib/turns";

export const maxDuration = 300;

/** What people wait for comes first, and what can wait another day comes last. */
const letters: Step[] = [
  { name: "followups", work: sendFollowups }, { name: "reviews", work: (db) => askReviews(db) }, { name: "club", work: (db) => morning(db) },
  { name: "campaigns", work: (db) => campaignsMorning(db), wait: 90_000 }, { name: "topics", work: (db) => tellFollowers(db), wait: 90_000 }, { name: "money", work: (db) => moneyMorning(db) }, { name: "digest", work: (db) => digest(db) },
];
const rest: Step[] = [
  { name: "mailbox", work: lookForLetters }, { name: "instagram", work: (db) => renewInstagram(db) },
  { name: "tries", work: (db) => db.query("delete from clinic.attempts where at < now() - interval '1 day'") }, { name: "challenges", work: (db) => db.query("delete from clinic.challenges where until < now()") },
  { name: "outbox", work: (db) => db.query("delete from clinic.outbox where created_at < now() - interval '120 days' and status <> 'waiting'") },
  { name: "notices", work: (db) => forgetNotices(db) }, { name: "presses", work: forgetOnce }, { name: "answers", work: forgetOld }, { name: "runs", work: forgetRuns }, { name: "sums", work: forgetSeen }, { name: "mornings", work: forgetMornings }, { name: "photos", work: dropRemoved },
  { name: "posts", work: (db) => sendPosts(db) }, { name: "questions", work: forgetQuestions }, { name: "followers", work: forgetFollowers }, { name: "gifts", work: forgetGifts }, { name: "oldposts", work: forgetPosts },
  // Words that changed with a new version of the site are told here, once. What is saved in the app is told when it is saved.
  { name: "engines", work: (db) => announce(db) },
];

/**
 * Vercel calls this each morning, and once more at noon for whatever was left. It writes the day's letters once, and hands
 * over those that failed or were too far ahead. Calling it again does nothing new, and before eight it does nothing at
 * all, so nobody else can choose the hour patients hear from the clinic. With CRON_SECRET set, only Vercel may call it.
 */
export async function GET(req: Request) {
  const key = process.env.CRON_SECRET;
  if (key ? req.headers.get("authorization") !== `Bearer ${key}` : clockNow() < "08:00") return new Response(null, { status: key ? 401 : 204 });
  if (!hasDb()) return Response.json({ ok: true });
  const db = pool(), none = { sent: 0, failed: 0 };
  const undone = await mornings(db, letters), out = await deliver(db).catch((e) => (note("Letters stayed behind", e), none)), left = undone + (await mornings(db, rest, { pause: 1_000 }));
  after(() => deliverAll(db).catch((e) => note("Letters stayed behind", e)));
  // Reading records ahead takes longer than the answer has to.
  if (clinicalOn()) after(() => mornings(db, [{ name: "records", work: (d) => readAhead(d), wait: 200_000 }]));
  // An error shows in Vercel's own list of runs. Only letters to people are worth one.
  return Response.json({ ok: !left, left, ...out }, { status: undone ? 500 : 200, headers: { "Cache-Control": "no-store" } });
}
