import { after } from "next/server";
import { hasDb, pool } from "@/lib/db";
import { askGift } from "@/lib/gifts";
import { readToman } from "@/lib/input";
import { note } from "@/lib/note";
import { deliver } from "@/lib/notify";
import { Refused } from "@/lib/refused";
import { visitorKey } from "@/lib/staff";
import { saidOf } from "@/lib/trouble";

/** Someone wants to give something. It is only written down: money is taken at the desk, and until then there is no gift. */
export async function POST(req: Request) {
  if ((req.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return new Response(null, { status: 403 });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null, text = (k: string, max = 200) => (typeof b?.[k] === "string" ? (b[k] as string).slice(0, max) : ""), say = (x: object, status = 200) => Response.json(x, { status, headers: { "Cache-Control": "no-store" } });
  if (text("website")) return say({ own: "" });
  if (!hasDb()) return say({ why: "این بخش الان باز نیست. به مطب زنگ بزنید." }, 503);
  try {
    const { own } = await askGift(pool(), { toman: readToman(text("toman", 20)), design: text("design", 20), for_name: text("for_name"), from_name: text("from_name"), words: text("words", 400), send_on: text("send_on", 10), to_email: text("to_email"), buyer_name: text("buyer_name"), buyer_mobile: text("buyer_mobile", 30) }, visitorKey(req.headers));
    after(() => deliver(pool()).catch((e) => note("The office was not told", e)));
    return say({ own });
  } catch (e) {
    if (e instanceof Refused) return say({ why: e.message }, 422);
    note("A gift was not written down", e);
    return say({ why: saidOf(e) }, 500);
  }
}
