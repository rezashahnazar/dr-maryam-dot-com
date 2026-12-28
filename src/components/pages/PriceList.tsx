import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { PriceTable } from "@/components/PriceTable";
import { at, type Lang } from "@/content/lang";
import { doctor, officeIds } from "@/content/practice";
import { doctorIn, officeIn, pricesIn } from "@/content/said";
import { words } from "@/content/words";
import { pageMeta } from "@/lib/meta";
import { publicFacts, visitFee } from "@/lib/facts";
import { currentPrices } from "@/lib/pricebook";
import { dateIn, priced } from "@/lib/prices";
import { breadcrumbs, graph, person } from "@/lib/schema";

export async function pricesMeta(lang: Lang): Promise<Metadata> {
  const prices = await currentPrices();
  if (!prices) return {};
  const day = dateIn(lang, prices.asOf);
  return pageMeta({
    lang, path: "/prices",
    ...(lang === "fa"
      ? { title: "قیمت خدمات پوست، مو و زیبایی در کرج و تهران", description: `قیمت بوتاکس، فیلر، مزوتراپی، PRP، لیزر و جراحی‌های کوچک در مطب ${doctor.name}، کرج و تهران، به تاریخ ${day}.` }
      : { title: "Botox, filler and laser prices in Tehran and Karaj", description: `Prices of Botox, fillers, mesotherapy, PRP, laser and minor surgery at the offices of ${doctor.latin} in Karaj and Tehran, in Iranian tomans, as of ${day}.` }),
  });
}

export async function PriceList({ lang }: { lang: Lang }) {
  const prices = await currentPrices();
  if (!prices) notFound();
  const facts = await publicFacts(), fee = visitFee(facts, lang), groups = pricesIn(lang, priced(prices)), w = words[lang], day = <time dateTime={prices.asOf}>{dateIn(lang, prices.asOf)}</time>;

  return (
    <>
      <JsonLd data={graph(person(lang, facts), breadcrumbs([[doctorIn(lang).name, "/"], [w.prices, "/prices"]], lang))} />
      <Header lang={lang} path="/prices" />
      <main className="page">
        <h1>{w.prices}</h1>
        <p className="lead">
          {lang === "fa"
            ? <>قیمت‌ها به تومان و به تاریخ {day} است. روش درمان بعد از معاینه تعیین می‌شود و نتیجه در هر فرد فرق می‌کند.</>
            : <>Prices are in Iranian tomans (1 toman is 10 rials), as of {day}. The method and the result differ from person to person and are determined after the examination.</>}
        </p>
        {fee && <p className="fee"><span>{lang === "fa" ? "ویزیت پزشک، هر دو مطب" : "Consultation, both offices"}</span><b>{fee}</b></p>}
        <nav className="jump" aria-label={lang === "fa" ? "دسته‌ها" : "Groups"}>
          {groups.map((g) => <a key={g.id} href={`#${g.id}`}>{g.name}</a>)}
        </nav>
        {groups.map((g) => (
          <section className="p-group" id={g.id} key={g.id} aria-labelledby={`${g.id}-h`}>
            <h2 id={`${g.id}-h`}>{g.name}</h2>
            <PriceTable lang={lang} items={g.items} prices={prices} label={g.name} />
          </section>
        ))}
        <div className="p-cta">
          <a className="btn" href={at(lang, "/book")} data-book="">{w.book}</a>
          {officeIds.map((id) => officeIn(lang, id)).map((o) => (
            <p key={o.id}>{o.label} <a href={`tel:${o.tel}`}><bdi dir="ltr">{o.phone}</bdi></a></p>
          ))}
        </div>
      </main>
      <Footer lang={lang} path="/prices" />
    </>
  );
}
