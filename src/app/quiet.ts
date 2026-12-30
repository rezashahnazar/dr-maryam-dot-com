import "server-only";
import { cookies } from "next/headers";
import { hasDb, pool } from "@/lib/db";
import { cookieFor } from "@/lib/push-cookie";
import { endPush } from "@/lib/push";

/** Whoever signs out here is no longer rung here. */
export async function quietHere(area: "staff" | "patient") {
  const c = cookieFor(area), jar = await cookies(), id = jar.get(c.name)?.value;
  if (!id) return;
  if (hasDb()) await endPush(pool(), id, "out");
  jar.set(c.name, "", { ...c.options, maxAge: 0 });
}
