import { exportAll } from "@/lib/backup";
import { pool } from "@/lib/db";
import { log } from "@/lib/staff";
import { me } from "../session";

/** Everything, for the doctor only. The browser encrypts it before it becomes a file. */
export async function POST(req: Request) {
  if (req.headers.get("sec-fetch-site") !== "same-origin") return new Response(null, { status: 403 });
  const s = await me();
  if (s?.role !== "doctor") return new Response(null, { status: 403 });
  await log(pool(), s.id, "backup");
  return Response.json(await exportAll(pool()), { headers: { "Cache-Control": "no-store" } });
}
