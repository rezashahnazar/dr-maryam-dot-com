import type { Metadata } from "next";
import { Frame } from "@/app/me/Panel";
import { stopNews } from "@/lib/campaigns";
import { hasDb, one, pool, isId } from "@/lib/db";
import { redirect } from "next/navigation";
import { demo } from "@/lib/mode";
import "@/app/me/me.css";

export const metadata: Metadata = { title: { absolute: "خبرهای مطب دکتر مریم حاجی‌بابایی" }, robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

async function set(f: FormData) {
  "use server";
  const key = String(f.get("key") ?? "");
  if (hasDb()) await stopNews(pool(), key, f.get("on") === "1");
  redirect(`/n/${isId(key) ? key : ""}`);
}
/** Reached from a letter. Mail programs open links by themselves, so nothing changes until the button is pressed. */
export default async function News({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params, row = hasDb() && isId(key) ? await one<{ news: boolean }>(pool(), "select news from clinic.patients where news_key = $1", [key]) : undefined;
  return (
    <div className="me"><Frame><div className="gate">
      {!row ? <><h1>این لینک دیگر کار نمی‌کند</h1><p>اگر ایمیل ناخواسته می‌گیرید، همان ایمیل را جواب بدهید.</p></>
        : row.news ? <><h1>دیگر خبر نمی‌خواهید؟</h1><p>ایمیل‌های نوبت خودتان مثل قبل می‌آید.</p><form action={set}><input type="hidden" name="key" value={key} /><button className="btn wide" type="submit">دیگر نفرستید</button></form></>
          : <><h1>دیگر خبری نمی‌فرستیم</h1><p>ایمیل‌های نوبت خودتان مثل قبل می‌آید.</p><form action={set}><input type="hidden" name="key" value={key} /><input type="hidden" name="on" value="1" /><button className="btn ghost wide" type="submit">اشتباه شد، دوباره بفرستید</button></form></>}
      {demo() && <p className="soft">نسخه‌ی نمایشی</p>}
    </div></Frame></div>
  );
}
