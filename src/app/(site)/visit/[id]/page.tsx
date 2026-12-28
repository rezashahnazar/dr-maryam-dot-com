import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { offices } from "@/content/practice";
import { faDigits, longDay, today } from "@/lib/days";
import { hasDb, pool } from "@/lib/db";
import { ownVisit } from "@/lib/visits";
import { leave } from "./actions";

export const metadata: Metadata = { title: "نوبت من", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/** Reached from the link in someone's own letter. It shows the time and place, and no name. */
export default async function MyVisit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, v = hasDb() ? await ownVisit(pool(), id) : undefined;
  const open = v && ["new", "confirmed"].includes(v.status) && v.day >= today(), o = v && offices[v.office];
  return (
    <>
      <Header />
      <main className="page narrow">
        {!v || !o ? <><h1>این نوبت پیدا نشد</h1><p className="lead">شاید لینک کامل نیست.</p><div className="acts"><a className="btn" href="/book">رزرو نوبت</a></div></> : (
          <>
            <h1>{v.status === "cancelled" ? "این نوبت لغو شده است" : open ? "نوبت شما" : "این نوبت گذشته است"}</h1>
            <dl className="facts">
              <div><dt>روز</dt><dd>{longDay(v.day)}</dd></div>
              {v.clock && <div><dt>ساعت</dt><dd><bdi dir="ltr">{faDigits(v.clock)}</bdi>{v.status === "new" && "، هنوز قطعی نشده"}</dd></div>}
              <div><dt>مطب {o.name}</dt><dd>{o.address}</dd></div>
              <div><dt>تلفن</dt><dd><a className="phone" href={`tel:${o.tel}`}><bdi dir="ltr">{o.phone}</bdi></a></dd></div>
            </dl>
            {open ? (
              <div className="acts">
                <a className="btn" href={o.map} target="_blank" rel="noopener">مسیریابی</a>
                <details className="leave"><summary className="link">نمی‌توانم بیایم</summary><form action={leave}><input type="hidden" name="id" value={v.id} /><p>این وقت به کس دیگری داده می‌شود.</p><button className="btn" type="submit">نوبت لغو شود</button></form></details>
              </div>
            ) : <div className="acts"><a className="btn" href={`/book?office=${v.office}`}>گرفتن نوبت دیگر</a></div>}
          </>
        )}
      </main>
      <Footer />
    </>
  );
}
