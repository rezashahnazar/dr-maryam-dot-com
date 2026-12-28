import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { pool } from "@/lib/db";
import { apply, type Row } from "@/lib/hub";
import { deliver } from "@/lib/notify";
import { dropRemoved } from "@/lib/photos";
import { forHub } from "../caller";

const PUBLIC = ["prices", "hours", "closures", "gallery", "staff", "settings"];
export const POST = (req: Request) => forHub(req, async (hub) => {
  const b = (await req.json().catch(() => null)) as { seen?: string; rows?: Row[] } | null;
  if (!b || typeof b.seen !== "string" || !/^\d{1,20}$/.test(b.seen) || !Array.isArray(b.rows) || b.rows.length > 5000) return new Response(null, { status: 400 });
  const out = await apply(pool(), b.rows, { from: hub.id, unseen: b.seen, veiled: false, skew: 0 });
  if (out.touched.some((t) => PUBLIC.includes(t))) revalidatePath("/", "layout");
  if (out.touched.includes("photos")) await dropRemoved(pool());
  // Hours of work may arrive at once. Each patient hears only how things stand now, and nothing that has passed.
  if (out.done) after(() => deliver(pool()).then(() => {}, () => {}));
  return Response.json(out);
});
