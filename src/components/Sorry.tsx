"use client";

import burgundy from "@/assets/brand/lockup-header-burgundy.svg";
import burgundyEn from "@/assets/brand/lockup-header-burgundy-en.svg";
import { useRetry } from "@/client/retry";
import { at, type Lang } from "@/content/lang";
import { officeIds, offices } from "@/content/practice";
import { doctorIn, officeIn } from "@/content/said";

export type Trouble = { error: Error; reset: () => void };
export const sorry = {
  fa: { title: "این صفحه باز نشد", text: "مشکل از طرف ماست، نه از شما. اگر نوبتی دارید، سر جایش است. چند لحظه بعد دوباره امتحان کنید، یا با مطب تماس بگیرید.", again: "امتحان دوباره", busy: "در حال باز کردن…", home: "صفحه‌ی اصلی" },
  en: { title: "This page did not open", text: "The trouble is on our side, not yours. If you have a visit booked, it still stands. Try again in a moment, or phone the office.", again: "Try again", busy: "Opening…", home: "Home page" },
} as const;

/** A public page that could not be read. The offices can always be phoned from here, so nobody is stuck. */
export function Sorry({ lang, error, reset }: Trouble & { lang: Lang }) {
  const { again, busy } = useRetry(error, reset), t = sorry[lang], fa = lang === "fa", mark = fa ? burgundy : burgundyEn;
  return (
    <>
      <header className="bar"><div className="wrap"><a className="brand" href={at(lang, "/")} aria-label={doctorIn(lang).name}><img src={mark.src} alt="" width={fa ? 199 : 213} height={40} /></a></div></header>
      <main className="page narrow" role="alert">
        <h1>{t.title}</h1>
        <p className="lead">{t.text}</p>
        <div className="acts"><button type="button" className="btn" onClick={again} disabled={busy}>{busy ? t.busy : t.again}</button><a className="link" href={at(lang, "/")}>{t.home}</a></div>
        <div className="call">{officeIds.map((id) => officeIn(lang, id)).map((o) => <a key={o.id} className="call-row" href={`tel:${o.tel}`}><span><b>{o.label}</b><small>{o.daysText}</small></span><bdi dir="ltr">{o.phone}</bdi></a>)}</div>
      </main>
    </>
  );
}
/** The same on a patient's own pages, in their look. */
export function SorryMine({ error, reset }: Trouble) {
  const { again, busy } = useRetry(error, reset);
  return (
    <div className="me"><main className="me-page">
      <header className="me-top"><a href="/" aria-label="سایت مطب"><img src={burgundy.src} alt="دکتر مریم حاجی‌بابایی" width={199} height={40} /></a></header>
      <div className="gate" role="alert">
        <h1>این صفحه باز نشد</h1>
        <p>مشکل از طرف ماست و چیزی از اطلاعات شما کم نشده است. چند لحظه بعد دوباره امتحان کنید. اگر حالتان خوب نیست، منتظر نمانید و تماس بگیرید.</p>
        <button type="button" className="btn wide" onClick={again} disabled={busy}>{busy ? sorry.fa.busy : sorry.fa.again}</button>
        <div className="phones">{officeIds.map((o) => <a key={o} href={`tel:${offices[o].tel}`}><span><b>مطب {offices[o].name}</b><small>{offices[o].daysText}</small></span><bdi dir="ltr">{offices[o].phone}</bdi></a>)}</div>
      </div>
    </main></div>
  );
}
/** The clinic app before any screen of it could open. What this device keeps for such a time is one press away. */
export function SorryClinic({ error, reset }: Trouble) {
  const { again, busy } = useRetry(error, reset);
  return (
    <main className="door" role="alert">
      <img src={burgundy.src} alt="دکتر مریم حاجی‌بابایی" width={199} height={40} />
      <h1>برنامه باز نشد</h1>
      <p>چیزی از اطلاعات مطب کم نشده است. خودش چند بار دوباره امتحان می‌کند.</p>
      <button type="button" className="btn wide" onClick={again} disabled={busy}>{busy ? sorry.fa.busy : sorry.fa.again}</button>
      <div className="else"><a className="text" href="/clinic/offline">کار بدون اینترنت</a></div>
    </main>
  );
}
