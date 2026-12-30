import type { Metadata } from "next";
import { Drawn } from "@/client/drawn";
import { Frame } from "@/app/me/Panel";
import { officeIds, offices } from "@/content/practice";
import { invitation } from "@/lib/club";
import { hasDb, pool } from "@/lib/db";
import { note } from "@/lib/note";
import { shareImage } from "@/lib/share";
import { comeIn } from "../actions";
import "@/app/me/me.css";
import "@/app/one.css";

export const metadata: Metadata = { title: { absolute: "دعوت به مطب دکتر مریم حاجی‌بابایی" }, description: "متخصص پوست و مو در کرج و تهران", robots: { index: false, follow: false }, referrer: "no-referrer", openGraph: { title: "دکتر مریم حاجی‌بابایی", description: "متخصص پوست و مو در کرج و تهران", images: [shareImage("fa", "/invite")], locale: "fa_IR" } };
export const dynamic = "force-dynamic";

/** A friend's invitation. The only name on it is the one its owner put there, and what is told back is for the friend to say. */
export default async function Invited({ params }: { params: Promise<{ invite: string }> }) {
  const code = (await params).invite.toLowerCase(), it = hasDb() ? await invitation(pool(), code).catch((e) => (note("An invitation was not read", e), null)) : null;
  return (
    <div className="me"><Frame><div className="sent-page">
      <section>
        <Drawn size={56} />
        <h1 style={{ marginTop: 14 }}>{it?.as ? `${it.as} شما را دعوت کرده است` : "به مطب ما دعوت شده‌اید"}</h1>
        <p className="lead">دکتر مریم حاجی‌بابایی، متخصص پوست و مو. اول معاینه، بعد تصمیم.</p>
        <dl>{officeIds.map((o) => <div key={o}><dt>مطب {offices[o].name}</dt><dd>{offices[o].daysText}</dd></div>)}{it && it.guest > 0 && <div><dt>هدیه‌ی اولین ویزیت</dt><dd>{it.guest.toLocaleString("fa-IR")} تومان اعتبار، با عضویت باشگاه</dd></div>}</dl>
        {it ? (
          <form action={comeIn} className="stack"><input type="hidden" name="code" value={code} />
            <label className="check"><input type="checkbox" name="tell" value="1" /><span>به کسی که دعوتم کرده بگویید که آمدم<small>فقط اگر خودتان بخواهید. نام و دلیل آمدنتان به هیچ‌کس گفته نمی‌شود.</small></span></label>
            <button className="btn wide" type="submit">گرفتن نوبت</button></form>
        ) : <div className="acts"><a className="btn" href="/book">گرفتن نوبت</a></div>}
        <div className="no"><a className="text" href="/">دیدن سایت</a></div>
      </section>
    </div></Frame></div>
  );
}
