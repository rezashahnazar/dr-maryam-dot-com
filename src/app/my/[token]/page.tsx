import type { Metadata } from "next";
import { Said } from "@/app/clinic/ui/client";
import { Frame, Panel } from "@/app/me/Panel";
import { mine } from "@/app/me/session";
import { Phones } from "@/app/me/ui";
import "@/app/me/me.css";

export const metadata: Metadata = { title: { absolute: "صفحه‌ی من، مطب دکتر مریم حاجی‌بابایی" }, robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/** The same page as /me, opened by a private link instead of a sign-in. */
export default async function MyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, m = await mine(token);
  return <div className="me">{m ? <Panel m={m} token={token} /> : <Frame><div className="gate"><h1>این صفحه باز نیست</h1><p>لینک عوض شده یا زمانش تمام شده است. می‌توانید با موبایل وارد شوید.</p><div className="acts"><a className="btn" href="/me">ورود</a></div><Phones /></div></Frame>}<Said /></div>;
}
