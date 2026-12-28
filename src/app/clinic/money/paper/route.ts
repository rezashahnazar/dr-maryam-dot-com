import { pool } from "@/lib/db";
import { demo } from "@/lib/mode";
import { addPaper } from "@/lib/papers";
import { MAX_BYTES } from "@/lib/photos";
import { Refused } from "@/lib/refused";
import { allow } from "@/lib/staff";
import { me } from "../../session";

const sample = async () => (await import("node:fs")).readFileSync((await import("node:path")).join(process.cwd(), "src/assets/demo/a.jpg"));
/** The photo of a paper bill. Only the clinic's own pages may send one. */
export async function POST(req: Request) {
  const no = (why: string, status = 422) => Response.json({ why }, { status });
  if ((req.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return no("", 403);
  const s = await me();
  if (!s) return no("دوباره وارد شوید.", 401);
  const f = await req.formData().catch(() => null), photo = f?.get("photo"), [width, height] = ["width", "height"].map((k) => Number(f?.get(k))) as [number, number];
  if (!(photo instanceof Blob) || photo.size > MAX_BYTES || ![width, height].every((n) => Number.isInteger(n) && n > 50 && n < 6000)) return no("عکس خوانده نشد. دوباره بگیرید.");
  try {
    if (!(await allow(pool(), `paper:${s.id}`, 60, 60))) return no("در یک ساعت عکس‌های زیادی فرستاده‌اید. کمی بعد دوباره امتحان کنید.", 429);
    // The demo keeps nothing that someone sends.
    return Response.json({ id: await addPaper(pool(), s, { width, height, bytes: demo() ? await sample() : Buffer.from(await photo.arrayBuffer()) }) }, { status: 201 });
  } catch (e) {
    if (e instanceof Refused) return no(e.message);
    console.error("The photo of a bill was not saved", e instanceof Error ? e.message : e);
    return no("عکس ذخیره نشد. دوباره بگیرید.", 500);
  }
}
