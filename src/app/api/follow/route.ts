import { after } from "next/server";
import { hasDb, pool } from "@/lib/db";
import { follow, FOLLOWED } from "@/lib/follow";
import { note } from "@/lib/note";
import { deliver } from "@/lib/notify";
import { Refused } from "@/lib/refused";
import { visitorKey } from "@/lib/staff";
import { saidOf } from "@/lib/trouble";

/** An address that wants to follow a subject. The answer is the same whether or not the address was known. */
export async function POST(req: Request) {
  if ((req.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return new Response(null, { status: 403 });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null, text = (k: string) => (typeof b?.[k] === "string" ? (b[k] as string).slice(0, 200) : ""), say = (x: object, status = 200) => Response.json(x, { status, headers: { "Cache-Control": "no-store" } });
  if (text("website")) return say({ ok: FOLLOWED });
  if (!hasDb()) return say({ why: "این بخش الان باز نیست." }, 503);
  try {
    await follow(pool(), { email: text("email"), topic: text("topic"), visitor: visitorKey(req.headers) });
    after(() => deliver(pool()).catch((e) => note("A letter stayed behind", e)));
    return say({ ok: FOLLOWED });
  } catch (e) {
    if (e instanceof Refused) return say({ why: e.message }, 422);
    note("Following a subject failed", e);
    return say({ why: saidOf(e) }, 500);
  }
}
