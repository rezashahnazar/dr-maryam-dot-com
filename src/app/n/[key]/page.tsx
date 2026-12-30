import type { Metadata } from "next";
import { Frame } from "@/app/me/Panel";
import { stopNews } from "@/lib/campaigns";
import { hasDb, pool, isId } from "@/lib/db";
import { choicesBy } from "@/lib/notice-room";
import { ChoiceList } from "../choices";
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
  const { key } = await params, row = hasDb() ? await choicesBy(pool(), key) : null, en = row?.lang === "en", news = row && (row.on.news.email || row.on.news.push);
  return (
    <div className="me"><Frame><div className="gate wide">
      {!row ? <><h1>این لینک دیگر کار نمی‌کند</h1><p>اگر ایمیل ناخواسته می‌گیرید، همان ایمیل را جواب بدهید.</p></>
        : (
          <div dir={en ? "ltr" : undefined} lang={en ? "en" : undefined}>
            <h1>{en ? "What shall we write to you about?" : "چه خبرهایی برایتان بیاید؟"}</h1>
            <ChoiceList key={String(news)} c={{ key, on: row.on, record: row.record, devices: row.devices, lang: row.lang }} />
            {/* One press, also where no script runs. */}
            {row.record && (news
              ? <form action={set}><input type="hidden" name="key" value={key} /><button className="btn wide" type="submit">{en ? "No more news and offers" : "دیگر خبر و پیشنهاد نفرستید"}</button></form>
              : <form action={set}><input type="hidden" name="key" value={key} /><input type="hidden" name="on" value="1" /><button className="btn ghost wide" type="submit">{en ? "Send me news and offers" : "خبر و پیشنهاد هم بفرستید"}</button></form>)}
          </div>
        )}
      {demo() && <p className="soft">نسخه‌ی نمایشی</p>}
    </div></Frame></div>
  );
}
