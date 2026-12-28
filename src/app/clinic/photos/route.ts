import { pool } from "@/lib/db";
import { demo } from "@/lib/mode";
import { note } from "@/lib/note";
import { addPhoto, MAX_BYTES } from "@/lib/photos";
import { Refused } from "@/lib/refused";
import { saidOf } from "@/lib/trouble";
import { me } from "../session";

const samplePhoto = async () => (await import("node:fs")).readFileSync((await import("node:path")).join(process.cwd(), "src/assets/demo/a.jpg"));

export async function POST(req: Request) {
  // Only the clinic's own pages may send a photo.
  if ((req.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return Response.json({ why: "" }, { status: 403 });
  const s = await me();
  if (!s) return Response.json({ why: "از برنامه خارج شده‌اید. عکس همین‌جا می‌ماند. وارد شوید و دوباره بفرستید." }, { status: 401 });
  const f = await req.formData().catch(() => null), photo = f?.get("photo");
  const text = (k: string) => { const v = f?.get(k); return typeof v === "string" ? v : ""; };
  if (!(photo instanceof Blob) || photo.size > MAX_BYTES) return Response.json({ why: "عکس خوانده نشد. دوباره بگیرید." }, { status: 422 });
  const width = Number(text("width")), height = Number(text("height"));
  if (![width, height].every((n) => Number.isInteger(n) && n > 50 && n < 6000)) return Response.json({ why: "عکس خوانده نشد. دوباره بگیرید." }, { status: 422 });
  try {
    // The demo never keeps a picture of anyone. A sample takes its place.
    const shot = demo() ? { width: 900, height: 1200, bytes: await samplePhoto() } : { width, height, bytes: Buffer.from(await photo.arrayBuffer()) };
    return Response.json({ id: await addPhoto(pool(), s, { id: text("id"), patient: text("patient"), visit: text("visit") || null, angle: text("angle"), ...shot }) }, { status: 201 });
  } catch (e) {
    if (e instanceof Refused) return Response.json({ why: e.message }, { status: 422 });
    note("Photo was not saved", e);
    return Response.json({ why: saidOf(e) }, { status: 500 });
  }
}
