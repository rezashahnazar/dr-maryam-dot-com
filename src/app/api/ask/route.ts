import { hasDb, pool } from "@/lib/db";
import { askedToday, askGuide, personText, stageOf } from "@/lib/guide";
import { Refused } from "@/lib/refused";
import { allow, visitorKey } from "@/lib/staff";
import { alarmIn, alarmText } from "@/lib/warning";

const DAILY = 400;
/** A question from the site. A warning sign gets its fixed answer even when everything else here is off or broken. */
export async function POST(req: Request) {
  if ((req.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return new Response(null, { status: 403 });
  const body = (await req.json().catch(() => null)) as { question?: unknown } | null, question = typeof body?.question === "string" ? body.question.slice(0, 400) : "";
  const alarm = alarmIn(question), say = (x: object, status = 200) => Response.json(x, { status, headers: { "Cache-Control": "no-store" } });
  try {
    if (!hasDb() || (await stageOf(pool())) !== "patients") return say(alarm ? { kind: "warning", text: alarmText(alarm) } : { kind: "person", text: personText });
    if (!alarm && (!(await allow(pool(), `ask:${visitorKey(req.headers)}`, 12, 60)) || (await askedToday(pool())) >= DAILY)) return say({ kind: "person", text: personText });
    const { kind, text, page } = await askGuide(pool(), "patients", question);
    return say({ kind, text, page });
  } catch (e) {
    if (e instanceof Refused) return say({ error: e.message }, 422);
    console.error("The guide failed", e instanceof Error ? e.message : e);
    return say(alarm ? { kind: "warning", text: alarmText(alarm) } : { kind: "person", text: personText });
  }
}
