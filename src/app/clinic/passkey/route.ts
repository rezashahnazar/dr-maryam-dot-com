import { cookies } from "next/headers";
import { hasDb, pool } from "@/lib/db";
import { demo } from "@/lib/mode";
import { addKey, askNew, askSignIn, signInWithKey } from "@/lib/passkeys";
import { Refused } from "@/lib/refused";
import { allow, HOURS, visitorKey } from "@/lib/staff";
import { COOKIE, cookieOptions, me } from "../session";

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
/** One address for the four steps: ask for a new key, save it, ask to sign in, sign in. */
export async function POST(req: Request) {
  const origin = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (demo() || !hasDb() || !origin || new URL(origin).host !== host) return reply({ why: "" }, 403);
  const db = pool(), b = (await req.json().catch(() => null)) as { step?: string; response?: never; label?: string } | null;
  try {
    if (b?.step === "ask" || b?.step === "enter") {
      if (!(await allow(db, `passkey:${visitorKey(req.headers)}`, 30, 15))) return reply({ why: "کمی بعد دوباره امتحان کنید." }, 429);
      if (b.step === "ask") return reply(await askSignIn(db, origin));
      const t = b.response ? await signInWithKey(db, origin, b.response) : null;
      if (!t) return reply({ why: "وارد نشد. با موبایل و رمز وارد شوید." }, 401);
      (await cookies()).set(COOKIE, t, { ...cookieOptions, maxAge: HOURS * 3600 });
      return reply({ ok: true });
    }
    const s = await me();
    if (!s) return reply({ why: "دوباره وارد شوید." }, 401);
    if (b?.step === "new") return reply(await askNew(db, s, origin));
    if (b?.step === "save" && b.response) { await addKey(db, s, origin, b.response, String(b.label ?? "")); return reply({ ok: true }); }
    return reply({ why: "" }, 400);
  } catch (e) {
    if (e instanceof Refused) return reply({ why: e.message }, 422);
    console.error("A passkey step failed", e instanceof Error ? e.message : e);
    return reply({ why: "انجام نشد. دوباره امتحان کنید." }, 500);
  }
}
