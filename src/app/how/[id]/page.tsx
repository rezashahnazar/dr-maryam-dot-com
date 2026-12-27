import type { Metadata } from "next";
import lockup from "@/assets/brand/lockup-header-burgundy.svg";
import { officeIds, offices } from "@/content/practice";
import { signs } from "@/content/signs";
import { hasDb, pool } from "@/lib/db";
import { followupHolder } from "@/lib/followups";
import { clinicalOn } from "@/lib/mode";
import { Tell } from "../../my/[token]/Tell";
import "../../my/[token]/my.css";

export const metadata: Metadata = { title: { absolute: "حالتان چطور است؟" }, robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/** Opened from a letter. It asks one thing, and shows neither a name nor a treatment. */
export default async function How({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, open = hasDb() && clinicalOn() && (await followupHolder(pool(), id).catch(() => undefined));
  const phones = officeIds.map((o) => ({ name: offices[o].name, tel: offices[o].tel, phone: offices[o].phone }));
  return (
    <main className="my">
      <img className="logo" src={lockup.src} alt="دکتر مریم حاجی‌بابایی" width={658} height={112} />
      <h1>حالتان چطور است؟</h1>
      <section>{open ? <Tell letter={id} signs={Object.entries(signs)} phones={phones} /> : <><p>این پرسش بسته شده است. اگر سؤالی دارید یا حالتان خوب نیست، تماس بگیرید.</p><div className="call">{phones.map((p) => <a key={p.tel} className="btn" href={`tel:${p.tel}`}>مطب {p.name} <bdi dir="ltr">{p.phone}</bdi></a>)}</div></>}</section>
    </main>
  );
}
