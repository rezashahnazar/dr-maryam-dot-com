import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { me } from "@/app/clinic/session";
import { Door } from "@/app/clinic/ui/door";
import { mayGive, readAsk } from "@/lib/agents";
import { hasDb, pool } from "@/lib/db";
import { isHub } from "@/lib/hub";
import { areasOf } from "@/lib/tools";
import { Again, Consent } from "./form";
import "@/app/clinic/clinic.css";

export const metadata: Metadata = { title: { absolute: "اتصال دستیار هوشمند" }, robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/** Where someone who works here says what their own agent may see and do. */
export default async function Authorize({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const p = Object.fromEntries(Object.entries(await searchParams).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))) as Record<string, string>, { again, ...ask } = p, query = new URLSearchParams(ask).toString();
  const frame = (x: React.ReactNode) => <div className="cl">{x}</div>;
  if (!hasDb() || isHub()) return frame(<Door title="از اینجا وصل نمی‌شود"><p>از سایت مطب وصل کنید.</p></Door>);
  const s = await me();
  if (!s) { if (!again) return frame(<Door title="یک لحظه"><Again href={`/oauth/authorize?${query}&again=1`} /><a className="btn" href={`/oauth/authorize?${query}&again=1`}>ادامه</a></Door>); redirect(`/oauth/signin?to=${encodeURIComponent(query)}`); }
  const a = await readAsk(pool(), ask);
  if ("error" in a) { if (a.back) redirect(a.back); return frame(<Door title="این درخواست درست نیست"><p>{a.error} از همان برنامه دوباره شروع کنید.</p><a className="btn" href="/clinic">برنامه‌ی مطب</a></Door>); }
  const mine = await mayGive(pool(), s), to = new URL(a.redirect), here = /^(?:localhost|127\.0\.0\.1|\[::1\])$/.test(to.hostname);
  return frame(
    <Door title={`«${a.client.name}» وصل شود؟`}>
      <p>{here ? "برنامه‌ای روی همین رایانه" : <bdi dir="ltr">{/^https?:$/.test(to.protocol) ? to.hostname : `${to.protocol}//`}</bdi>} می‌خواهد از طرف {s.name} کار کند.</p>
      <Consent query={query} write={a.write} areas={mine.map((id) => ({ id, name: areasOf[id].name, line: areasOf[id].line, on: a.areas.includes(id) && id !== "record" }))} />
    </Door>,
  );
}
