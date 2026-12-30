import type { Metadata } from "next";
import { Face } from "@/app/clinic/ui/cardface";
import { Frame } from "@/app/me/Panel";
import { Phones, Turn } from "@/app/me/ui";
import { PassOn } from "@/components/ShareSheet";
import { back, front } from "@/lib/cardface";
import { cardNumber } from "@/lib/cardno";
import { cardUrl } from "@/lib/club";
import { longDay, near, today } from "@/lib/days";
import { hasDb, pool } from "@/lib/db";
import { giftBy } from "@/lib/gifts";
import { ORIGIN } from "@/lib/origin";
import { qrOf } from "@/lib/qr";
import { shareImage } from "@/lib/share";
import { turn } from "@/app/turn";
import "@/app/me/me.css";
import "@/app/one.css";

const picture = shareImage("fa", "/gift");
/** What a messenger shows of the link: that it is a gift, and nothing about either of them. */
export const metadata: Metadata = { title: { absolute: "یک هدیه برای شما" }, description: "از مطب دکتر مریم حاجی‌بابایی", robots: { index: false, follow: false }, referrer: "no-referrer", openGraph: { title: "یک هدیه برای شما", description: "از مطب دکتر مریم حاجی‌بابایی", images: [picture], locale: "fa_IR" } };
export const dynamic = "force-dynamic";
const money = (n: number) => n.toLocaleString("fa-IR");

/** One address opens for whoever gets the gift, another for whoever gives it. Neither learns from this page what the other does with it. */
export default async function Gift({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params, g = hasDb() ? await giftBy(pool(), key) : null, x = g?.gift;
  turn();
  const face = x && <Face shapes={front(x.design, true)} label="کارت هدیه" />;
  return (
    <div className="me"><Frame><div className="sent-page">
      {!g || !x ? <section><h1>این هدیه پیدا نشد</h1><p className="lead">شاید لینک کامل نیست. آن را از کسی که فرستاده دوباره بگیرید.</p></section>
        : g.side === "giver" ? (
          g.state === "asked" ? (
            <>
              <section className="gift-open">{face}<p className="to">برای {x.for_name}</p>{x.words && <p className="say">{x.words}</p>}{x.from_name && <p className="by">از {x.from_name}</p>}</section>
              <section><h1>منتظر پرداخت</h1><p className="lead">هدیه ثبت شد. برای پرداخت به یکی از مطب‌ها بیایید یا زنگ بزنید. بعد از آن، تصویر و لینکی که می‌فرستید همین‌جا می‌آید.</p>
                <dl><div><dt>مبلغ</dt><dd>{money(x.toman)} تومان</dd></div><div><dt>باز می‌شود</dt><dd>{x.send_on <= today() ? "همین که پرداخت شد" : longDay(x.send_on)}</dd></div></dl><p className="quietly">این صفحه را نگه دارید. تا دو هفته منتظر می‌ماند.</p></section>
              <Phones />
            </>
          ) : g.state === "gone" ? <section><h1>این هدیه بسته شده است</h1><p className="lead">پرداخت نشد، یا پرداختش برگشت.</p><div className="acts"><a className="btn" href="/gift">یک هدیه‌ی دیگر</a></div></section> : (
            <section><p className="kick">آماده است</p><h1>هدیه برای {x.for_name}</h1><p className="lead">{x.send_on <= today() ? "لینکش باز است. هر وقت خواستید بفرستید." : `لینک را هر وقت خواستید بفرستید. ${longDay(x.send_on)} باز می‌شود، ${near(x.send_on)}.`}</p>
              <div style={{ marginTop: 16 }}><PassOn poster={{ gift: true, over: "یک هدیه", title: `برای ${x.for_name}`, text: x.from_name ? `از ${x.from_name}` : undefined }} words={`${x.for_name} جان، این هدیه برای توست.`} link={`${ORIGIN}/gift/${x.key}`} /></div></section>
          )
        ) : g.state === "early" ? <section className="gift-open">{face}<p className="to">برای {x.for_name}</p><p className="say">هنوز وقتش نرسیده. {longDay(x.send_on)} باز می‌شود.</p></section> : (
          <>
            <section className="gift-open">
              {g.state === "open" ? <Turn front={face} back={<Face shapes={back(x.design, x.number!, qrOf(cardUrl(x.code!)), true)} label={`کارت هدیه‌ی شماره‌ی ${cardNumber(x.number!)}`} />} /> : face}
              <p className="to">برای {x.for_name}</p>{x.words && <p className="say">{x.words}</p>}{x.from_name && <p className="by">از {x.from_name}</p>}
              <p className="sum"><b>{money(x.toman)}</b><span>تومان</span></p>
            </section>
            {g.state === "used" ? <section><h1>این هدیه استفاده شده است</h1><p className="lead">مبلغش به اعتبار باشگاه رفته و در صفحه‌ی خودتان دیده می‌شود.</p><div className="acts"><a className="btn" href="/me">صفحه‌ی من</a></div></section> : (
              <section><p>در مطب کرج یا تهران خرج می‌شود. کارت را لمس کنید تا پشتش برگردد و در مطب نشانش بدهید. چه کاری لازم است، بعد از معاینه مشخص می‌شود.</p><div className="acts"><a className="btn" href="/book">گرفتن نوبت</a><a className="btn ghost" href="/me">افزودن به صفحه‌ی من</a></div></section>
            )}
          </>
        )}
    </div></Frame></div>
  );
}
