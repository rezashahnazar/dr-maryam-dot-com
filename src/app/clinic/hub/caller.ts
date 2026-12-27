import "server-only";
import { demo } from "@/lib/mode";
import { hasDb, pool } from "@/lib/db";
import { hubBy } from "@/lib/hub";
import { allow, visitorKey } from "@/lib/staff";

/** Runs work for an office computer with a valid key. Guessing keys is slowed down. */
export async function forHub(req: Request, work: (hub: { id: string; office: string }) => Promise<Response>): Promise<Response> {
  if (demo() || !hasDb()) return new Response(null, { status: 404 });
  const hub = await hubBy(pool(), req.headers.get("authorization"));
  if (!hub) return new Response(null, { status: (await allow(pool(), `hub:${visitorKey(req.headers)}`, 20, 15)) ? 401 : 429 });
  return work(hub);
}
