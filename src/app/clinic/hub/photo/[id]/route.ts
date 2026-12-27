import { pool } from "@/lib/db";
import { clinicalOn } from "@/lib/mode";
import { keepSealed, MAX_BYTES, sealedPhoto } from "@/lib/photos";
import { forHub } from "../../caller";

type Ctx = { params: Promise<{ id: string }> };
/** Photos pass between the two copies still encrypted. The key for each travels separately, with the records. */
export const GET = (req: Request, { params }: Ctx) => forHub(req, async () => {
  const sealed = clinicalOn() ? await sealedPhoto(pool(), (await params).id) : null;
  return sealed ? new Response(new Uint8Array(sealed), { headers: { "Content-Type": "application/octet-stream" } }) : new Response(null, { status: 404 });
});
export const PUT = (req: Request, { params }: Ctx) => forHub(req, async () => {
  const body = clinicalOn() ? Buffer.from(await req.arrayBuffer()) : null;
  if (!body || body.length > MAX_BYTES + 100) return new Response(null, { status: 422 });
  return Response.json({ kept: await keepSealed(pool(), (await params).id, body) });
});
