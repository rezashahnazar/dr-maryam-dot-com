import { redirect } from "next/navigation";
import { setAfter } from "@/app/clinic/session";

/** Remembers which consent page someone was on, and sends them to sign in. */
export async function GET(req: Request) {
  const to = new URL(req.url).searchParams.get("to") ?? "";
  await setAfter(`/oauth/authorize?${to}`);
  redirect("/clinic/login");
}
