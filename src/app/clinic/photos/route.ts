import { pool } from "@/lib/db";
import { addPhoto, MAX_BYTES } from "@/lib/photos";
import { Refused } from "@/lib/refused";
import { me } from "../session";

export async function POST(req: Request) {
  // Only the clinic's own pages may send a photo.
  if ((req.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return Response.json({ why: "" }, { status: 403 });
  const s = await me();
  if (!s) return Response.json({ why: "دوباره وارد شوید." }, { status: 401 });
  const f = await req.formData().catch(() => null), photo = f?.get("photo");
  const text = (k: string) => { const v = f?.get(k); return typeof v === "string" ? v : ""; };
  if (!(photo instanceof Blob) || photo.size > MAX_BYTES) return Response.json({ why: "عکس خوانده نشد. دوباره بگیرید." }, { status: 422 });
  const width = Number(text("width")), height = Number(text("height"));
  if (![width, height].every((n) => Number.isInteger(n) && n > 50 && n < 6000)) return Response.json({ why: "عکس خوانده نشد. دوباره بگیرید." }, { status: 422 });
  try {
    return Response.json({ id: await addPhoto(pool(), s, { patient: text("patient"), visit: text("visit") || null, angle: text("angle"), width, height, bytes: Buffer.from(await photo.arrayBuffer()) }) }, { status: 201 });
  } catch (e) {
    if (e instanceof Refused) return Response.json({ why: e.message }, { status: 422 });
    console.error("Photo was not saved", e instanceof Error ? e.message : e);
    return Response.json({ why: "عکس ذخیره نشد. دوباره بگیرید." }, { status: 500 });
  }
}
