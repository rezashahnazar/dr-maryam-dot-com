import type { Metadata } from "next";
import { Concierge } from "@/components/Concierge";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { HomeEffects } from "@/components/HomeEffects";
import { JsonLd } from "@/components/JsonLd";
import { Own } from "@/components/Own";
import { Pairs } from "@/components/Pairs";
import { Treatments } from "@/components/Treatments";
import { faq } from "@/content/faq";
import { at, type Lang } from "@/content/lang";
import { doctor, officeIds } from "@/content/practice";
import { officeIn } from "@/content/said";
import { words } from "@/content/words";
import { pairNote, sitePairs } from "@/lib/gallery";
import { homeTitle, pageMeta } from "@/lib/meta";
import { currentPrices } from "@/lib/pricebook";
import { askPage } from "@/lib/questions";
import { dateIn } from "@/lib/prices";
import { publicFacts, visitFee } from "@/lib/facts";
import { hoursText } from "@/lib/schedule";
import { base, faqPage, graph } from "@/lib/schema";
import { bookingOpen, publicHours } from "@/lib/site";

const text = {
  fa: {
    about: (open: boolean) => `مطب ${doctor.name}، متخصص پوست و مو با بورد تخصصی، در کرج و شهرک غرب تهران. بوتاکس، فیلر، لیزر، جراحی‌های کوچک و درمان پوست و مو. ${open ? "نوبت آنلاین و تلفنی." : "نوبت تلفنی."}`,
    skip: "رفتن به محتوا",
    first: "اول معاینه، بعد تصمیم.", firstText: "پیش از هر تزریق، پوست شما را معاینه می‌کنیم و درباره‌ی چیزی که می‌خواهید حرف می‌زنیم. درمان بعد از آن انتخاب می‌شود.",
    prices: "قیمت خدمات در کرج و تهران، به تاریخ", see: "دیدن قیمت‌ها",
    two: <>دو مطب، <span className="nw">پنج روز در هفته</span></>,
    before: "پیش از اولین مراجعه",
  },
  en: {
    about: (open: boolean) => `${doctor.boardEn} in Karaj and in Shahrak-e Gharb, Tehran. Botox, fillers, laser, minor surgery, skin and hair treatment. Book ${open ? "online or by phone" : "by phone"}.`,
    skip: "Skip to the content",
    first: "Examination first, then a decision.", firstText: "Before any injection, we examine your skin and talk about what you want. The treatment is chosen after that.",
    prices: "Prices of our services in Karaj and Tehran, as of", see: "See the prices",
    two: <>Two offices, <span className="nw">five days a week</span></>,
    before: "Before your first visit",
  },
};

export const homeMeta = async (lang: Lang): Promise<Metadata> => pageMeta({ lang, title: homeTitle[lang], description: text[lang].about(await bookingOpen()), path: "/" });

export async function Home({ lang }: { lang: Lang }) {
  const t = text[lang], w = words[lang], fa = lang === "fa", hours = await publicHours(), facts = await publicFacts();
  const open = await bookingOpen(), questions = faq(open, { karaj: hoursText("karaj", hours, lang), tehran: hoursText("tehran", hours, lang) }, lang, { unit: facts.unit, fee: visitFee(facts, lang) });
  // The pictures' captions are Persian, so they stay on the Persian page.
  const prices = await currentPrices(), pairs = fa ? await sitePairs() : [];

  return (
    <>
      <JsonLd data={graph(...base(lang, facts, hours, { booking: open, all: true }), faqPage(questions, lang))} />
      <a className="skip" href="#treatments">{t.skip}</a>
      <Header lang={lang} path="/" />
      <main id="top">
        <Hero lang={lang} />

        <section className="ask-home wrap" id="ask" aria-labelledby="kh">
          <h2 id="kh">{w.ask.title}</h2>
          <Concierge lang={lang} prices={Boolean(prices)} />
        </section>

        <section className="approach wrap" aria-labelledby="ah">
          <h2 id="ah">{t.first}</h2>
          <p>{t.firstText}</p>
        </section>

        <Treatments lang={lang} />

        {pairs.length > 0 && (
          <section className="ba-home" aria-labelledby="bh">
            <div className="wrap">
              <div className="t-head"><h2 id="bh">قبل و بعد</h2><a className="more" href="/before-after">همه‌ی نمونه‌ها</a></div>
              <Pairs pairs={pairs.slice(0, 3)} />
              <p className="note">{pairNote()}</p>
            </div>
          </section>
        )}

        {prices && (
          <section className="approach wrap" aria-labelledby="ph">
            <h2 id="ph">{w.prices}</h2>
            <div>
              <p>{t.prices} <time dateTime={prices.asOf}>{dateIn(lang, prices.asOf)}</time>.</p>
              <a className="btn" href={at(lang, "/prices")}>{t.see}</a>
            </div>
          </section>
        )}

        {/* The patient's page is Persian, so only the Persian side shows it. */}
        {fa && <Own />}

        <section className="offices" id="offices" aria-labelledby="oh">
          <div className="wrap">
            <h2 id="oh">{t.two}</h2>
            <div className="places">
              {officeIds.map((id) => ({ ...officeIn(lang, id, facts.unit[id]), open: hoursText(id, hours, lang) })).map((o) => (
                <article key={o.id}>
                  <h3><a href={at(lang, `/offices/${o.id}`)}>{o.label}</a></h3>
                  <p className="when">{o.daysText}{o.open && <small>{o.open}</small>}</p>
                  <p className="where">{o.address}</p>
                  <a className="phone" href={`tel:${o.tel}`}><bdi dir="ltr">{o.phone}</bdi></a>
                  <div className="acts">
                    <a className="btn" href={at(lang, `/book?office=${o.id}`)} data-book={o.id}>{w.bookAt(o.name)}</a>
                    <a className="link" href={o.map} target="_blank" rel="noopener">{w.map}</a>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="faq wrap" aria-labelledby="fq">
          <h2 id="fq">{t.before}</h2>
          <div>
            {questions.map((x) => (
              <details key={x.q}>
                <summary>{x.q}</summary>
                <p>{x.a}</p>
              </details>
            ))}
            {/* She writes in Persian, so only the Persian side leads there. */}
            {fa && (await askPage()).open && <p className="note ask-her">سؤال دیگری دارید؟ <a href="/ask">از خود دکتر بپرسید</a></p>}
          </div>
        </section>
      </main>
      <Footer lang={lang} path="/" />
      <HomeEffects lang={lang} />
    </>
  );
}
