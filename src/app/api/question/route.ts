import { after } from "next/server";
import { hasDb, pool } from "@/lib/db";
import { note } from "@/lib/note";
import { deliver } from "@/lib/notify";
import { askDoctor, warnIn } from "@/lib/questions";
import { Refused } from "@/lib/refused";
import { visitorKey } from "@/lib/staff";
import { saidOf } from "@/lib/trouble";

/** A question for the doctor. A warning sign gets its fixed answer even when everything else here is closed or broken. */
export async function POST(req: Request) {
  if ((req.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return new Response(null, { status: 403 });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null, text = (k: string, max: number) => (typeof b?.[k] === "string" ? (b[k] as string).slice(0, max) : ""), body = text("body", 1500);
  const say = (x: object, status = 200) => Response.json(x, { status, headers: { "Cache-Control": "no-store" } }), alarm = warnIn(body);
  if (alarm) return say({ kind: "warning", text: alarm });
  // A box nobody sees was filled, so this is a program. It hears that all went well.
  if (text("website", 10)) return say({ kind: "saved", mail: false });
  if (!hasDb()) return say({ why: "این بخش الان باز نیست. سؤالتان را تلفنی از مطب بپرسید." }, 503);
  try {
    const took = await askDoctor(pool(), { body, email: text("email", 200), sure: b?.sure === true, visitor: visitorKey(req.headers) });
    if (took.kind === "saved") after(() => deliver(pool()).catch((e) => note("Nobody was told of a question", e)));
    return say(took);
  } catch (e) {
    if (e instanceof Refused) return say({ why: e.message }, 422);
    note("A question was not kept", e);
    return say({ why: saidOf(e) }, 500);
  }
}
