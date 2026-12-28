import { heardTerms } from "@/lib/ai";
import { pool } from "@/lib/db";
import { note } from "@/lib/note";
import { transcribe, voiceOn } from "@/lib/model";
import { allow } from "@/lib/staff";
import { me } from "../session";

const MAX = 4_200_000;
/** A short recording becomes text. The sound is never written anywhere here. */
export async function POST(req: Request) {
  if ((req.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return Response.json({ why: "" }, { status: 403 });
  const s = await me(), no = (why: string, status = 422) => Response.json({ why }, { status, headers: { "Cache-Control": "no-store" } });
  if (!s) return no("از برنامه خارج شده‌اید. در صفحه‌ی دیگری وارد شوید و همین‌جا دوباره بزنید.", 401);
  if (s.role === "assistant" || !voiceOn()) return no("ضبط صدا روشن نیست.", 403);
  if (!(await allow(pool(), `voice:${s.id}`, 40, 60))) return no("کمی بعد دوباره امتحان کنید.", 429);
  const sound = Buffer.from(await req.arrayBuffer());
  if (sound.length < 2000 || sound.length > MAX || sound.toString("latin1", 0, 4) !== "RIFF") return no("صدا خوانده نشد. کوتاه‌تر بگویید.");
  const text = await transcribe(sound, heardTerms).catch((e) => (note("Speech was not read", e), null));
  return text ? Response.json({ text }, { headers: { "Cache-Control": "no-store" } }) : no("صدا به متن تبدیل نشد. دوباره بفرستید، یا بنویسید.");
}
