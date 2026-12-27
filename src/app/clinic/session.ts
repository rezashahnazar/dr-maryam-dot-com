import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { hasDb, pool } from "@/lib/db";
import { demoStaff } from "@/lib/demo";
import { demo } from "@/lib/mode";
import { staffOf, type Staff } from "@/lib/staff";

const secure = process.env.NODE_ENV === "production";
export const COOKIE = secure ? "__Host-clinic" : "clinic";
export const cookieOptions = { httpOnly: true, sameSite: "strict", secure, path: "/" } as const;
export const DEMO_COOKIE = "demo-role";

export const token = async () => (await cookies()).get(COOKIE)?.value;

/** Who is signed in, asked once per request. In the demo, whoever was picked. */
export const me = cache(async (): Promise<Staff | null> => {
  if (demo()) {
    const as = (await cookies()).get(DEMO_COOKIE)?.value;
    return demoStaff[as && Object.hasOwn(demoStaff, as) ? (as as keyof typeof demoStaff) : "doctor"];
  }
  if (!hasDb()) return null;
  const t = await token();
  return t ? ((await staffOf(pool(), t)) ?? null) : null;
});
export async function need(): Promise<Staff> {
  const s = await me();
  if (!s) redirect("/clinic/login");
  return s;
}
