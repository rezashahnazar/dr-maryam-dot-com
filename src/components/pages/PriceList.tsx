import type { Metadata } from "next";
import { Crumbs, trailTo } from "@/components/Crumbs";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { Jump } from "@/components/Jump";
import { PriceTable } from "@/components/PriceTable";
import { at, type Lang } from "@/content/lang";
import { doctor, officeIds } from "@/content/practice";
import { officeIn, pricesIn, treatmentIn } from "@/content/said";
import { bySlug } from "@/content/treatments";
import { words } from "@/content/words";
import { pageMeta } from "@/lib/meta";
import { changedOn } from "@/lib/pages";
import { publicFacts, visitFee } from "@/lib/facts";
import { currentPrices } from "@/lib/pricebook";
import { dateIn, priced } from "@/lib/prices";
import { base, breadcrumbs, graph, webPage } from "@/lib/schema";
import { publicHours } from "@/lib/site";
import { nothingHere } from "@/lib/soon";

const about = (lang: Lang, day: string) => (lang === "fa"
  ? { title: "قیمت بوتاکس، فیلر و لیزر در کرج و تهران", description: `قیمت بوتاکس، فیلر، مزوتراپی، PRP، لیزر CO2 و جراحی‌های کوچک در مطب ${doctor.name}، کرج و شهرک غرب تهران، به تومان و به تاریخ ${day}.` }
  : { title: "Botox and filler prices in Tehran and Karaj", description: `Prices of Botox, fillers, PRP, laser and minor surgery at the offices of ${doctor.latin} in Karaj and Tehran, in Iranian tomans, as of ${day}.` });
export async function pricesMeta(lang: Lang): Promise<Metadata> {
  const prices = await currentPrices();
  if (!prices) return {};
  return pageMeta({ lang, path: "/prices", ...about(lang, dateIn(lang, prices.asOf)) });
}

export async function PriceList({ lang }: { lang: Lang }) {
  const prices = await currentPrices();
  if (!prices) nothingHere();
  const facts = await publicFacts(), fee = visitFee(facts, lang), groups = pricesIn(lang, priced(prices)), w = words[lang], trail = trailTo(lang, [w.prices, "/prices"]), says = about(lang, dateIn(lang, prices.asOf)), day = <time dateTime={prices.asOf}>{dateIn(lang, prices.asOf)}</time>;

  return (
    <>
      <JsonLd data={graph(webPage({ lang, path: "/prices", name: says.title, description: says.description, changed: await changedOn("/prices") }), ...base(lang, facts, await publicHours(), { list: { groups, prices } }), breadcrumbs(trail, lang))} />
      <Header lang={lang} path="/prices" />
      <main className="page">
        <Crumbs lang={lang} trail={trail} />
        <h1>{w.prices}</h1>
        <p className="lead">
          {lang === "fa"
            ? <>قیمت‌ها به تومان و به تاریخ {day} است. روش درمان بعد از معاینه تعیین می‌شود و نتیجه در هر فرد فرق می‌کند.</>
            : <>Prices are in Iranian tomans (1 toman is 10 rials), as of {day}. The method and the result differ from person to person and are determined after the examination.</>}
        </p>
        {fee && <p className="fee"><span>{lang === "fa" ? "ویزیت پزشک، هر دو مطب" : "Consultation, both offices"}</span><b>{fee}</b></p>}
        <Jump label={lang === "fa" ? "دسته‌ها" : "Groups"} items={groups.map(({ id, name }) => ({ id, name }))} />
        {groups.map((g) => (
          <section className="p-group" id={g.id} key={g.id} aria-labelledby={`${g.id}-h`}>
            <h2 id={`${g.id}-h`}>{g.name}</h2>
            <div>
              <PriceTable lang={lang} items={g.items} prices={prices} label={g.name} />
              <p className="note about">{w.about} {[...new Set(g.items.flatMap((i) => i.for ?? []))].map((slug) => <a key={slug} href={at(lang, `/treatments/${slug}`)}>{treatmentIn(lang, bySlug(slug)!).name}</a>)}</p>
            </div>
          </section>
        ))}
        <div className="p-cta">
          <a className="btn" href={at(lang, "/book")} data-book="">{w.book}</a>
          {officeIds.map((id) => officeIn(lang, id)).map((o) => (
            <p key={o.id}><a href={at(lang, `/offices/${o.id}`)}>{o.label}</a> <a href={`tel:${o.tel}`}><bdi dir="ltr">{o.phone}</bdi></a></p>
          ))}
        </div>
      </main>
      <Footer lang={lang} path="/prices" />
    </>
  );
}
