import type { Metadata } from "next";
import type { Done, Offered } from "@/components/BookingForm";
import { BookPanel } from "@/components/BookPanel";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import type { Lang } from "@/content/lang";
import { doctor, isOfficeId, officeIds } from "@/content/practice";
import { small } from "@/content/said";
import { words } from "@/content/words";
import { DAYS_OFFERED, nextDays } from "@/lib/days";
import { hasDb, pool } from "@/lib/db";
import { pageMeta } from "@/lib/meta";
import { offers as freeOffers } from "@/lib/schedule";
import { bookingOpen } from "@/lib/site";

export async function bookMeta(lang: Lang): Promise<Metadata> {
  const open = await bookingOpen();
  return pageMeta({
    lang, path: "/book",
    ...(lang === "fa"
      ? { title: "رزرو نوبت", description: `رزرو نوبت مطب ${doctor.name} در کرج و تهران، ${open ? "آنلاین یا تلفنی" : "تلفنی"}.` }
      : { title: "Book a dermatologist in Tehran or Karaj", description: `Book a visit with ${doctor.latin}, ${small(doctor.boardEn)}, in Karaj or Tehran, ${open ? "online or by phone" : "by phone"}.` }),
  });
}

export type Query = Promise<Record<string, string | string[] | undefined>>;
export async function Book({ lang, query }: { lang: Lang; query: Query }) {
  const q = await query;
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "");
  const asked = one("office"), office = isOfficeId(asked) ? asked : "karaj", path = isOfficeId(asked) ? `/book?office=${asked}` : "/book";
  const open = await bookingOpen();
  const plain = Object.fromEntries(officeIds.map((id) => [id, nextDays(id, DAYS_OFFERED).map((day) => ({ day, times: null }))])) as Offered;
  const offers = open && hasDb() ? await freeOffers(pool()).catch(() => plain) : plain;
  // Only reached when the form is sent without scripts.
  const done: Done | null = /^[A-Z0-9]{6}$/.test(one("done")) && /^\d{4}-\d{2}-\d{2}$/.test(one("day")) ? { code: one("done"), office, day: one("day"), ...(/^\d{2}:\d{2}$/.test(one("clock")) ? { clock: one("clock") } : {}) } : null;

  return (
    <>
      <Header lang={lang} path={path} />
      <main className="page narrow">
        <h1>{words[lang].book}</h1>
        <BookPanel lang={lang} open={open} offers={offers} office={office} error={one("error")} done={done} />
      </main>
      <Footer lang={lang} path={path} />
    </>
  );
}
