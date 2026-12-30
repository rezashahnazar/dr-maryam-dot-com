import type { Metadata } from "next";
import type { Done, Offered } from "@/components/BookingForm";
import { BookPanel } from "@/components/BookPanel";
import { Crumbs, trailTo } from "@/components/Crumbs";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import type { Lang } from "@/content/lang";
import { doctor, isOfficeId, officeIds } from "@/content/practice";
import { words } from "@/content/words";
import { siteParts } from "@/lib/community";
import { DAYS_OFFERED, nextDays } from "@/lib/days";
import { hasDb, pool } from "@/lib/db";
import { publicFacts } from "@/lib/facts";
import { pageMeta } from "@/lib/meta";
import { changedOn } from "@/lib/pages";
import { offers as freeOffers } from "@/lib/schedule";
import { base, breadcrumbs, graph, webPage } from "@/lib/schema";
import { bookingOpen, publicHours } from "@/lib/site";

const about = (lang: Lang, open: boolean) => (lang === "fa"
  ? { title: "رزرو نوبت متخصص پوست در کرج و تهران", description: `رزرو ${open ? "آنلاین یا تلفنی" : "تلفنی"} نوبت ${doctor.name}، متخصص پوست و مو. مطب کرج شنبه، یکشنبه و سه‌شنبه؛ مطب تهران (شهرک غرب) دوشنبه و چهارشنبه.` }
  : { title: "Book a dermatologist in Tehran or Karaj", description: `Book a visit with ${doctor.latin}, dermatologist, ${open ? "online or by phone" : "by phone"}. Karaj on Saturday, Sunday and Tuesday, Tehran on Monday and Wednesday.` });
export const bookMeta = async (lang: Lang): Promise<Metadata> => pageMeta({ lang, path: "/book", ...about(lang, await bookingOpen()) });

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

  const trail = trailTo(lang, [words[lang].book, "/book"]), says = about(lang, open), hours = await publicHours(), facts = await publicFacts();

  return (
    <>
      <JsonLd data={graph(webPage({ lang, path: "/book", name: says.title, description: says.description, changed: await changedOn("/book") }), ...base(lang, facts, hours, { booking: open }), breadcrumbs(trail, lang))} />
      <Header lang={lang} path={path} />
      <main className="page narrow">
        <Crumbs lang={lang} trail={trail} />
        <h1>{words[lang].book}</h1>
        <BookPanel lang={lang} pair={(await siteParts()).pair} open={open} offers={offers} office={office} day={one("day")} clock={one("clock")} error={one("error")} done={done} />
      </main>
      <Footer lang={lang} path={path} />
    </>
  );
}
