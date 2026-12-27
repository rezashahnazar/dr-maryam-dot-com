import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { hasDb, pool } from "@/lib/db";
import { DAYS, mineBy, mineOfPatient, type Mine, type Scope } from "@/lib/me";
import { clinicalOn, demo } from "@/lib/mode";
import { holder } from "@/lib/passes";

const secure = process.env.NODE_ENV === "production", options = { httpOnly: true, sameSite: "lax", secure, path: "/" } as const;
export const ME = secure ? "__Host-me" : "me", ASKED = secure ? "__Host-me-asked" : "me-asked";
/** The demo's own patient. */
export const SOMEONE = "00000003-0000-4000-8000-000000000000";
const read = async (name: string) => (await cookies()).get(name)?.value;
export const mineToken = () => read(ME), askedToken = () => read(ASKED);
export const openMine = async (token: string, scope: Scope) => { const c = await cookies(); c.set(ME, token, { ...options, maxAge: DAYS[scope] * 86400 }); c.set(ASKED, "", { ...options, maxAge: 0 }); };
export const setAsked = async (token: string) => (await cookies()).set(ASKED, token, { ...options, maxAge: 900 });
export const endMine = async () => (await cookies()).set(ME, "", { ...options, maxAge: 0 });

/** Whose page this is: by the private link in hand, or by who is signed in on this phone. */
export const mine = cache(async (link?: string): Promise<Mine | undefined> => {
  if (!hasDb()) return undefined;
  if (link) { const h = clinicalOn() ? await holder(pool(), link) : undefined; return h && mineOfPatient(pool(), h.id); }
  if (demo()) return (await read("demo-out")) ? undefined : mineOfPatient(pool(), SOMEONE);
  return mineBy(pool(), await mineToken());
});
