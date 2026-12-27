import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { pool } from "@/lib/db";
import { deskReady, officesOf, sessionScope } from "@/lib/desk";

const secure = process.env.NODE_ENV === "production";
export const COOKIE = secure ? "__Host-desk" : "desk";
export const cookieOptions = { httpOnly: true, sameSite: "strict", secure, path: "/" } as const;

export const configured = () => Boolean(process.env.DATABASE_URL) && deskReady();

export async function currentDesk() {
  if (!configured()) return null;
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const scope = await sessionScope(pool(), token);
  return scope ? { scope, offices: officesOf(scope), token } : null;
}

export async function requireDesk() {
  const desk = await currentDesk();
  if (!desk) redirect("/desk/login");
  return desk;
}
