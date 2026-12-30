import { hasDb, pool } from "@/lib/db";
import { demo } from "@/lib/mode";
import { note } from "@/lib/note";
import { addKey, askNew, askSignIn, signInWithKey } from "@/lib/passkeys";
import { Refused } from "@/lib/refused";
import { saidOf } from "@/lib/trouble";
import { allow, giveBack, visitorKey } from "@/lib/staff";
import { homeFrom, me, open } from "../session";

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
/** One address for the four steps: ask for a new key, save it, ask to sign in, sign in. */
export async function POST(req: Request) {
  const origin = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (demo() || !hasDb() || !origin || new URL(origin).host !== host) return reply({ why: "" }, 403);
  const db = pool(), b = (await req.json().catch(() => null)) as { step?: string; response?: never; label?: string } | null;
  try {
    if (b?.step === "ask" || b?.step === "enter") {
      const key = `passkey:${visitorKey(req.headers)}`;
      if (!(await allow(db, key, 30, 15))) return reply({ why: "کمی بعد دوباره امتحان کنید." }, 429);
      if (b.step === "ask") return reply(await askSignIn(db, origin));
      const t = b.response ? await signInWithKey(db, origin, b.response) : null;
      if (!t) return reply({ why: "وارد نشد. با ایمیل و رمز وارد شوید." }, 401);
      // Asking and entering were two tries, and both were right.
      await giveBack(db, key); await giveBack(db, key);
      await open(t);
      return reply({ ok: true, go: await homeFrom() });
    }
    const s = await me();
    if (!s) return reply({ why: "دوباره وارد شوید." }, 401);
    if (b?.step === "new") return reply(await askNew(db, s, origin));
    if (b?.step === "save" && b.response) { await addKey(db, s, origin, b.response, String(b.label ?? "")); return reply({ ok: true }); }
    return reply({ why: "" }, 400);
  } catch (e) {
    if (e instanceof Refused) return reply({ why: e.message }, 422);
    note("A passkey step failed", e);
    return reply({ why: saidOf(e) }, 500);
  }
}
