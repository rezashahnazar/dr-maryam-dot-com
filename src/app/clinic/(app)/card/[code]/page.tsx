import { notFound, redirect } from "next/navigation";
import { offices } from "@/content/practice";
import { back, front } from "@/lib/cardface";
import { cardBy, cardUrl, codeIn } from "@/lib/club";
import { pool } from "@/lib/db";
import { qrOf } from "@/lib/qr";
import { need } from "../../../session";
import { Face } from "../../../ui/cardface";
import { GiveCard, GiveGift, SellGift } from "../../../ui/cardto";
import { Chip } from "../../../ui/club";
import { money, Panel, Top } from "../../../ui/parts";

/** Where every card leads for someone who works here: to its owner, or to the one thing that can be done with it. */
export default async function CardPage({ params }: { params: Promise<{ code: string }> }) {
  const s = await need(), code = codeIn((await params).code), card = code ? await cardBy(pool(), code) : undefined;
  if (!card) notFound();
  if (card.state === "active" && card.patient_id) redirect(`/clinic/patients/${card.patient_id}`);
  const gift = card.kind === "gift", list = s.offices.map((o) => ({ id: o, name: offices[o].name }));
  const title = card.state === "lost" ? "این کارت گم شده بود" : card.state === "ended" ? (gift ? "این هدیه استفاده شده است" : "این کارت دیگر کار نمی‌کند") : gift ? (card.state === "active" ? `کارت هدیه، ${money(card.toman ?? 0)} تومان` : "کارت هدیه‌ی تازه") : "کارت تازه";
  return (
    <>
      <Top title={title} />
      <div className="two">
        <Panel guide="card-give" title={card.state === "blank" ? (gift ? "چه کسی می‌خرد؟" : "به چه کسی می‌دهید؟") : card.state === "active" ? "چه کسی استفاده می‌کند؟" : "صاحب قبلی"}>
          {card.state === "blank" ? (gift ? <SellGift code={card.code} offices={list} /> : <GiveCard code={card.code} />) : card.state === "active" ? <GiveGift code={card.code} /> : card.patient_id ? <a className="btn ghost" href={`/clinic/patients/${card.patient_id}`}>{card.name}</a> : <p className="soft">نامشخص</p>}
        </Panel>
        <Panel><div className="pairs"><Face shapes={front(card.design, gift)} label="روی کارت" /><Face shapes={back(card.design, card.number, qrOf(cardUrl(card.code)), gift)} label="پشت کارت" /></div>{card.state === "blank" && <Chip url={cardUrl(card.code)} />}</Panel>
      </div>
    </>
  );
}
