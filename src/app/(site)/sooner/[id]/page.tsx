import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { offices } from "@/content/practice";
import { faDigits, longDay } from "@/lib/days";
import { hasDb, pool } from "@/lib/db";
import { offered } from "@/lib/sooner";
import { claim } from "./actions";

export const metadata: Metadata = { title: "وقت زودتر", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/** Reached from a letter. Opening it takes nothing: mail programs open links by themselves, so the button does. */
export default async function Sooner({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ time?: string }> }) {
  const { id } = await params, { time } = await searchParams, o = hasDb() ? await offered(pool(), id, time) : null;
  return (
    <>
      <Header />
      <main className="page narrow">
        {!o?.free ? (
          <><h1>این وقت گرفته شد</h1><p className="lead">{o?.mine ? `نوبت شما همان است: ${longDay(o.mine.day)}${o.mine.clock ? `، ساعت ${faDigits(o.mine.clock)}` : ""}.` : "کس دیگری زودتر آن را گرفت."}</p><div className="acts"><a className="btn" href={`/book${o ? `?office=${o.office}` : ""}`}>دیدن وقت‌های دیگر</a></div></>
        ) : (
          <>
            <h1>یک وقت زودتر</h1>
            <dl className="facts">
              <div><dt>وقت تازه</dt><dd>{longDay(o.day)}، ساعت <bdi dir="ltr">{faDigits(o.clock)}</bdi></dd></div>
              {o.mine && <div><dt>نوبت فعلی شما</dt><dd>{longDay(o.mine.day)}{o.mine.clock && <>، ساعت <bdi dir="ltr">{faDigits(o.mine.clock)}</bdi></>}</dd></div>}
              <div><dt>مطب {offices[o.office].name}</dt><dd>{offices[o.office].address}</dd></div>
            </dl>
            <form action={claim} className="acts"><input type="hidden" name="id" value={id} /><input type="hidden" name="time" value={time} /><button className="btn" type="submit">همین وقت را می‌خواهم</button></form>
          </>
        )}
      </main>
      <Footer />
    </>
  );
}
