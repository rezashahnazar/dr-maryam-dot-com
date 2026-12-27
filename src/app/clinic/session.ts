import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { codesOn, DEVICE_DAYS, kinds, STEP_MINUTES, type Kind } from "@/lib/codes";
import { hasDb, pool } from "@/lib/db";
import { demoStaff } from "@/lib/demo";
import { demo } from "@/lib/mode";
import { HOURS, staffOf, type Staff } from "@/lib/staff";

const secure = process.env.NODE_ENV === "production";
export const COOKIE = secure ? "__Host-clinic" : "clinic";
/** While a code is awaited, and for a browser that has shown one. */
export const STEP = secure ? "__Host-clinic-step" : "clinic-step", DEVICE = secure ? "__Host-clinic-device" : "clinic-device";
export const cookieOptions = { httpOnly: true, sameSite: "strict", secure, path: "/" } as const;
export const DEMO_COOKIE = "demo-role";

const read = async (name: string) => (await cookies()).get(name)?.value;
export const token = () => read(COOKIE), deviceToken = () => read(DEVICE);
/** What the awaited code is for, and the secret half of it. */
export async function stepHere() { const [kind, t] = ((await read(STEP)) ?? "").split(":"); return t && kinds.includes(kind as Kind) ? { kind: kind as Kind, token: t } : null; }
const put = async (name: string, value: string, maxAge: number) => { (await cookies()).set(name, value, { ...cookieOptions, maxAge }); };
/** Where someone was going when they were asked to sign in. Only a page of our own that asks for consent. */
const AFTER = secure ? "__Host-clinic-after" : "clinic-after";
export const setAfter = async (path: string) => { if (/^\/oauth\/authorize\?/.test(path) && path.length < 3000) (await cookies()).set(AFTER, path, { ...cookieOptions, sameSite: "lax", maxAge: 900 }); };
export async function homeFrom() { const c = await cookies(), p = c.get(AFTER)?.value; if (!p) return "/clinic"; c.set(AFTER, "", { ...cookieOptions, maxAge: 0 }); return /^\/oauth\/authorize\?/.test(p) ? p : "/clinic"; }
export const endSession = () => put(COOKIE, "", 0);
export const open = (session: string) => put(COOKIE, session, HOURS * 3600);
export const setStep = (kind: Kind, t: string) => put(STEP, `${kind}:${t}`, STEP_MINUTES * 2 * 60), endStep = () => put(STEP, "", 0), setDevice = (t: string) => put(DEVICE, t, DEVICE_DAYS * 86400);

/** Who holds this session, also before their email is proved. Only the pages at the door use it. */
export const holder = cache(async (): Promise<Staff | null> => {
  if (demo()) {
    const as = (await cookies()).get(DEMO_COOKIE)?.value;
    return demoStaff[as && Object.hasOwn(demoStaff, as) ? (as as keyof typeof demoStaff) : "doctor"];
  }
  if (!hasDb()) return null;
  const t = await token();
  return t ? ((await staffOf(pool(), t)) ?? null) : null;
});
/** Who is signed in, asked once per request. In the demo, whoever was picked. Without a proved email, nobody. */
export const me = cache(async (): Promise<Staff | null> => { const s = await holder(); return s && (demo() || !codesOn() || s.verified) ? s : null; });
export async function need(): Promise<Staff> {
  const s = await me();
  if (!s) redirect((await holder()) ? "/clinic/email" : "/clinic/login");
  return s;
}
