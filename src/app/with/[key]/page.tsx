import type { Metadata } from "next";
import { Act, Said } from "@/app/clinic/ui/client";
import { Frame } from "@/app/me/Panel";
import { officeIn } from "@/content/said";
import { dayIn, digitsIn, clockNow, today } from "@/lib/days";
import { hasDb, pool } from "@/lib/db";
import { pairBy } from "@/lib/pairs";
import { shareImage } from "@/lib/share";
import { comeAlong, notThisTime } from "../actions";
import "@/app/me/me.css";
import "@/app/one.css";

export const metadata: Metadata = { title: { absolute: "با هم بیاییم" }, description: "یک وقت کنار هم، در مطب دکتر مریم حاجی‌بابایی", robots: { index: false, follow: false }, referrer: "no-referrer", openGraph: { title: "با هم بیاییم؟", description: "یک وقت کنار هم، در مطب دکتر مریم حاجی‌بابایی", images: [shareImage("fa", "/with")], locale: "fa_IR" } };
export const dynamic = "force-dynamic";
const text = {
  fa: { kick: "با هم بیاییم", by: (as: string) => `${as} یک وقت کنار خودش برایتان نگه داشته است`, some: "یک نفر از آشنایانتان وقتی کنار خودش برایتان نگه داشته است", day: "روز", time: "ساعت", until: (t: string) => `تا ${t} برای شما نگه داشته می‌شود.`, name: "نام و نام خانوادگی", mobile: "موبایل", email: "ایمیل، برای تأیید و یادآوری (اختیاری)", yes: "می‌آیم", no: "این بار نمی‌آیم", quiet: "نام و شماره‌ی شما فقط به مطب می‌رسد و پرونده‌تان جداست. کسی که دعوتتان کرده فقط می‌بیند که می‌آیید یا نه.", over: "این دعوت دیگر باز نیست", overText: "پاسخش داده شده یا وقتش گذشته است. می‌توانید وقت خودتان را بگیرید.", said: "گفتید این بار نمی‌آیید", saidText: "به او فقط همین گفته شد. هر وقت خواستید، وقت خودتان را بگیرید.", book: "گرفتن نوبت" },
  en: { kick: "Come together", by: (as: string) => `${as} is holding a time for you beside their own`, some: "Someone you know is holding a time for you beside their own", day: "Day", time: "Time", until: (t: string) => `It is held for you until ${t}.`, name: "First and last name", mobile: "Iranian mobile number", email: "Email, for confirmation and a reminder (optional)", yes: "I am coming", no: "Not this time", quiet: "Your name and number go only to the office, and your record is your own. Whoever invited you sees only whether you are coming.", over: "This invitation is no longer open", overText: "It has been answered, or its time has passed. You can book a time of your own.", said: "You said not this time", saidText: "That is all they were told. Book a time of your own whenever you like.", book: "Book a visit" },
};
/** The one who is asked along. The page never shows more than the first one wrote, and after an answer it shows nothing at all, because the first one has this address too. */
export default async function With({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params, p = hasDb() ? await pairBy(pool(), key) : undefined, lang = p?.lang ?? "fa", t = text[lang], o = p && officeIn(lang, p.office), until = p && `${today(p.until) === today() ? "" : `${dayIn.long(lang, today(p.until))}${lang === "fa" ? "، " : ", "}`}${digitsIn(lang, clockNow(p.until))}`;
  return (
    <div className="me"><Frame><div className="sent-page" dir={lang === "en" ? "ltr" : undefined} lang={lang === "en" ? "en" : undefined}>
      {!p || !o || p.state !== "open" ? <section><h1>{p?.state === "no" ? t.said : t.over}</h1><p className="lead">{p?.state === "no" ? t.saidText : t.overText}</p><div className="acts"><a className="btn" href={lang === "en" ? "/en/book" : "/book"}>{t.book}</a></div></section> : (
        <>
          <section>
            <p className="kick">{t.kick}</p><h1>{p.as ? t.by(p.as) : t.some}</h1>
            <dl><div><dt>{t.day}</dt><dd>{dayIn.long(lang, p.day)}</dd></div><div><dt>{t.time}</dt><dd><bdi dir="ltr">{digitsIn(lang, p.clock)}</bdi></dd></div><div><dt>{o.label}</dt><dd>{o.address}</dd></div></dl>
            <p className="quietly" style={{ marginTop: 8 }}>{t.until(until!)}</p>
          </section>
          <section>
            <Act action={comeAlong} className="stack" stay><input type="hidden" name="key" value={key} /><input type="hidden" name="lang" value={lang} />
              <label className="f"><span>{t.name}</span><input name="name" required minLength={3} maxLength={80} autoComplete="name" /></label>
              <label className="f"><span>{t.mobile}</span><input name="mobile" type="tel" inputMode="tel" dir="ltr" required maxLength={30} autoComplete="tel" /></label>
              <label className="f"><span>{t.email}</span><input name="email" type="email" inputMode="email" dir="ltr" maxLength={120} autoComplete="email" /></label>
              <button className="btn wide" type="submit">{t.yes}</button></Act>
            <div className="no"><Act action={notThisTime} stay><input type="hidden" name="key" value={key} /><input type="hidden" name="lang" value={lang} /><button className="text" type="submit">{t.no}</button></Act></div>
            <p className="quietly">{t.quiet}</p>
          </section>
        </>
      )}
    </div></Frame><Said /></div>
  );
}
