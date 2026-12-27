import { one, pool } from "@/lib/db";
import { me } from "../session";

const version = process.env.VERCEL_DEPLOYMENT_ID ?? process.env.NEXT_DEPLOYMENT_ID ?? "here";
/** Whether anything has changed, and which version of the app is live. No name, no number of anything. */
export async function GET() {
  if (!(await me())) return new Response(null, { status: 401 });
  const row = await one<{ n: string }>(pool(), "select last_value::text as n from clinic.pulse");
  return Response.json({ n: row?.n ?? "0", v: version }, { headers: { "Cache-Control": "no-store" } });
}
