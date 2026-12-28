import { revalidatePath } from "next/cache";
import { pool } from "@/lib/db";
import { PAIR_MAX, publish } from "@/lib/gallery";
import { demo } from "@/lib/mode";
import { note } from "@/lib/note";
import { Refused } from "@/lib/refused";
import { saidOf } from "@/lib/trouble";
import { me } from "../session";

const sample = async (n: "a" | "b") => (await import("node:fs")).readFileSync((await import("node:path")).join(process.cwd(), `src/assets/demo/${n}.jpg`));
export async function POST(req: Request) {
  if ((req.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return Response.json({ why: "" }, { status: 403 });
  const s = await me();
  if (!s) return Response.json({ why: "از برنامه خارج شده‌اید. در صفحه‌ی دیگری وارد شوید و همین‌جا دوباره بزنید." }, { status: 401 });
  const f = await req.formData().catch(() => null), before = f?.get("before"), after = f?.get("after");
  const text = (k: string) => { const v = f?.get(k); return typeof v === "string" ? v : ""; };
  if (!(before instanceof Blob) || !(after instanceof Blob) || before.size > PAIR_MAX || after.size > PAIR_MAX) return Response.json({ why: "عکس خوانده نشد. دوباره انتخاب کنید." }, { status: 422 });
  try {
    const bytes = async (b: Blob, n: "a" | "b") => (demo() ? sample(n) : Buffer.from(await b.arrayBuffer()));
    const id = await publish(pool(), s, { id: text("id"), patient: text("patient") || null, treatment: text("treatment"), apart: text("apart"), caption: text("caption"), before: await bytes(before, "a"), after: await bytes(after, "b"), consent: Boolean(text("consent")), nameless: Boolean(text("nameless")), untouched: Boolean(text("untouched")) });
    revalidatePath("/", "layout");
    return Response.json({ id }, { status: 201 });
  } catch (e) {
    if (e instanceof Refused) return Response.json({ why: e.message }, { status: 422 });
    note("The pair was not published", e);
    return Response.json({ why: saidOf(e) }, { status: 500 });
  }
}
