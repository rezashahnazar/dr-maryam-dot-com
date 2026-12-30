"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { inviter } from "@/lib/club";
import { hasDb, pool } from "@/lib/db";

/**
 * Remembered for a month, for the booking form alone, and only once the friend has pressed. The last letter is what they
 * said themselves: 1 when whoever invited them may hear that they came, 0 when not.
 */
export async function comeIn(f: FormData) {
  const code = String(f.get("code") ?? "").toLowerCase(), known = hasDb() && /^[a-z0-9]{6}$/.test(code) ? await inviter(pool(), code).catch(() => null) : null;
  if (known) (await cookies()).set("friend", `${code}.${f.get("tell") === "1" ? 1 : 0}`, { path: "/api/visits", maxAge: 2_592_000, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  redirect(known ? "/book#from=friend" : "/book");
}
