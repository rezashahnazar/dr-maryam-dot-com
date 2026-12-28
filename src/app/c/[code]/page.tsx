import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Face } from "@/app/clinic/ui/cardface";
import { me } from "@/app/clinic/session";
import { byCard } from "@/app/me/actions";
import { ByCard } from "@/app/me/enter";
import { Frame } from "@/app/me/Panel";
import { Phones } from "@/app/me/ui";
import { mine } from "@/app/me/session";
import { Said } from "@/app/clinic/ui/client";
import { front } from "@/lib/cardface";
import { cardBy, codeIn } from "@/lib/club";
import { hasDb, pool } from "@/lib/db";
import { demo } from "@/lib/mode";
import "@/app/me/me.css";

export const metadata: Metadata = { title: { absolute: "کارت باشگاه، مطب دکتر مریم حاجی‌بابایی" }, robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/** Where the code on a card leads. Whoever works here goes to its owner; the owner goes to their own page; anyone else learns nothing. */
export default async function Card({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const code = codeIn((await params).code), card = code && hasDb() ? await cardBy(pool(), code) : undefined;
  if (card && !(demo() && (await searchParams).see) && (await me())) redirect(`/clinic/card/${card.code}`);
  if (card?.state === "active" && card.patient_id && !demo() && (await mine())?.id === card.patient_id) redirect("/me");
  const gift = card?.kind === "gift", face = card && card.state !== "lost" && <Face shapes={front(card.design, gift)} label="کارت باشگاه" />;
  return (
    <div className="me"><Frame><div className="gate">
      {face}
      {!card ? <><h1>این کارت پیدا نشد</h1><Phones /></>
        : card.state === "blank" ? <><h1>این کارت هنوز فعال نشده است</h1><p>آن را به مطب بیاورید تا برایتان فعال شود.</p><Phones /></>
          : card.state === "lost" || (card.state === "ended" && !gift) ? <><h1>این کارت بسته شده است</h1><p>اگر آن را پیدا کرده‌اید، لطفاً به مطب خبر بدهید.</p><Phones /></>
            : gift ? (card.state === "active" ? <><h1>{(card.toman ?? 0).toLocaleString("fa-IR")} تومان هدیه برای شما</h1><p>کارت را در مطب نشان دهید، یا در صفحه‌ی خودتان به اعتبارتان اضافه کنید.</p><div className="acts"><a className="btn" href="/book">گرفتن نوبت</a><a className="btn ghost" href="/me">صفحه‌ی من</a></div></> : <><h1>این هدیه استفاده شده است</h1><Phones /></>)
              : <><h1>کارت باشگاه</h1><p>برای دیدن اعتبار، چهار رقم آخر موبایلتان را بنویسید.</p><ByCard action={byCard} card={card.code} /></>}
    </div></Frame><Said /></div>
  );
}
