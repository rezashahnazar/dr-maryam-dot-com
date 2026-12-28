import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Atlas } from "@/components/Atlas";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { Pairs } from "@/components/Pairs";
import { PriceTable } from "@/components/PriceTable";
import { at, type Lang } from "@/content/lang";
import { doctor, officeIds } from "@/content/practice";
import { careIn, doctorIn, fillerWarningIn, groupName, officeIn, pricesIn, small, treatmentIn } from "@/content/said";
import { bySlug, inGroup } from "@/content/treatments";
import { words } from "@/content/words";
import { pairNote, sitePairs } from "@/lib/gallery";
import { pageMeta } from "@/lib/meta";
import { sitePieces } from "@/lib/pieces";
import { currentPrices } from "@/lib/pricebook";
import { dateIn, priced } from "@/lib/prices";
import { breadcrumbs, graph, medicalPage, person } from "@/lib/schema";

const text = {
  fa: {
    path: "مسیر", how: "چطور کار می‌کند", tell: "پیش از جلسه به پزشک بگویید", warning: "هشدار",
    differs: "روش درمان و نتیجه در هر فرد فرق می‌کند و بعد از معاینه تعیین می‌شود.",
    price: "قیمت", priceOf: (name: string) => `قیمت ${name}`, unit: "به تومان، به تاریخ", all: "همه‌ی قیمت‌ها",
    others: "دیگر درمان‌های این دسته",
  },
  en: {
    path: "Path", how: "How it works", tell: "Tell the doctor before the session", warning: "Warning",
    differs: "The method and the result differ from person to person and are determined after the examination.",
    price: "Price", priceOf: (name: string) => `Price: ${name}`, unit: "In Iranian tomans (1 toman is 10 rials), as of", all: "All prices",
    others: "Other treatments in this group",
  },
};

export function oneMeta(lang: Lang, slug: string): Metadata {
  const found = bySlug(slug);
  if (!found) return {};
  const t = treatmentIn(lang, found);
  return pageMeta({
    lang, path: `/treatments/${slug}`,
    ...(lang === "fa"
      ? { title: `${t.name} در کرج و تهران`, description: `${t.name} (${t.also}): ${t.line} مطب ${doctor.name}، ${doctor.board}، در کرج و شهرک غرب تهران.` }
      : { title: `${t.title} in Tehran and Karaj`, description: `${t.title}: ${small(t.line)} At the offices of ${doctor.latin}, ${small(doctor.boardEn)}, in Karaj and in Shahrak-e Gharb, Tehran.` }),
  });
}

export async function One({ lang, slug }: { lang: Lang; slug: string }) {
  const found = bySlug(slug);
  if (!found) notFound();
  const t = treatmentIn(lang, found), w = words[lang], say = text[lang], fa = lang === "fa", path = `/treatments/${slug}`, care = careIn(lang, found.care);
  const others = inGroup(found.group).filter((x) => x.slug !== slug).map((x) => treatmentIn(lang, x));
  // Captions and articles are written in Persian, so only the Persian page shows them.
  const prices = await currentPrices(), pairs = fa ? await sitePairs(slug) : [], reads = fa ? (await sitePieces()).filter((x) => x.treatment === slug).slice(0, 6) : [];
  const rows = prices ? pricesIn(lang, priced(prices, slug)).flatMap((g) => g.items) : [];

  return (
    <>
      <JsonLd data={graph(medicalPage(found, lang), person(lang), breadcrumbs([[doctorIn(lang).name, "/"], [w.treatments, "/treatments"], [t.name, path]], lang))} />
      <Header lang={lang} path={path} />
      <main className="page">
        <nav className="crumbs" aria-label={say.path}><a href={at(lang, "/treatments")}>{w.treatments}</a><span>{groupName(lang, found.group)}</span></nav>
        <article className="one">
          <header>
            <h1>{t.name}</h1>
            <p className="lead">{t.line}</p>
          </header>
          <div className="one-visual"><Atlas lang={lang} scene={t.scene} /></div>
          <div className="one-text">
            <section>
              <h2>{say.how}</h2>
              <ol className="how">{t.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            </section>
            <section>
              <h2>{say.tell}</h2>
              <ul className="tell">{care.before.map((s) => <li key={s}>{s}</li>)}</ul>
            </section>
            <section className="warn" aria-label={say.warning}>
              {t.scene === "filler" && <p><strong>{fillerWarningIn(lang)}</strong></p>}
              <p>{care.urgent}</p>
              <p>{say.differs}</p>
            </section>
            {prices && rows.length > 0 && (
              <section>
                <h2>{say.price}</h2>
                <PriceTable lang={lang} items={rows} prices={prices} label={say.priceOf(t.name)} />
                <p className="note">{say.unit} <time dateTime={prices.asOf}>{dateIn(lang, prices.asOf)}</time>. <a href={at(lang, "/prices")}>{say.all}</a></p>
              </section>
            )}
            <div className="cta">
              <a className="btn" href={at(lang, "/book")} data-book="">{w.book}</a>
              {officeIds.map((id) => officeIn(lang, id)).map((o) => (
                <p key={o.id}><a href={at(lang, `/offices/${o.id}`)}>{o.label}</a> <span>{o.daysText}</span></p>
              ))}
            </div>
          </div>
        </article>
        {pairs.length > 0 && (
          <section className="others" aria-labelledby="pairs">
            <h2 id="pairs">قبل و بعد</h2>
            <Pairs pairs={pairs.slice(0, 6)} titles={false} />
            <p className="note">{pairNote()}</p>
          </section>
        )}
        {reads.length > 0 && (
          <section className="others" aria-labelledby="reads">
            <h2 id="reads">بیشتر بخوانید</h2>
            <ul>{reads.map((r) => <li key={r.slug}><a href={`/read/${r.slug}`}>{r.title}</a></li>)}</ul>
          </section>
        )}
        {others.length > 0 && (
          <section className="others" aria-labelledby="others">
            <h2 id="others">{say.others}</h2>
            <ul>{others.map((x) => <li key={x.slug}><a href={at(lang, `/treatments/${x.slug}`)}>{x.name}</a></li>)}</ul>
          </section>
        )}
      </main>
      <Footer lang={lang} path={path} />
    </>
  );
}
