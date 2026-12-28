import type { Metadata } from "next";
import { Crumbs, trailTo } from "@/components/Crumbs";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { at, type Lang } from "@/content/lang";
import { doctor } from "@/content/practice";
import { listOf } from "@/content/said";
import { textChanged } from "@/content/treatments";
import { words } from "@/content/words";
import { publicFacts } from "@/lib/facts";
import { pageMeta } from "@/lib/meta";
import { base, breadcrumbs, graph, pageList, webPage } from "@/lib/schema";
import { publicHours } from "@/lib/site";

const text = {
  fa: {
    title: "درمان‌های پوست، مو و زیبایی در کرج و تهران", about: `تزریق بوتاکس و فیلر، لیزر CO2، سابسیژن، برداشتن خال، و درمان آکنه، لک و ریزش مو در مطب ${doctor.name}، متخصص پوست و مو، در کرج و شهرک غرب تهران.`,
    lead: "برای هر درمان، اول معاینه می‌کنیم. بعد درباره‌ی روشی که برای شما مناسب است تصمیم می‌گیریم.",
  },
  en: {
    title: "Skin and hair treatments in Tehran and Karaj", about: `Botox, fillers, CO2 laser, mole removal, and treatment of acne, dark spots and hair loss by ${doctor.latin}, dermatologist in Karaj and Tehran.`,
    lead: "For every treatment, we examine you first. Then we decide on the method that suits you.",
  },
};
export const treatmentsMeta = (lang: Lang): Metadata => pageMeta({ lang, title: text[lang].title, description: text[lang].about, path: "/treatments" });

/** The treatments by group, as the list page and the office pages show them. */
export function Groups({ lang }: { lang: Lang }) {
  return listOf(lang).map((g) => (
    <section key={g.id} className="index" aria-labelledby={`g-${g.id}`}>
      <h2 id={`g-${g.id}`}>{g.name}</h2>
      <ul>
        {g.items.map((t) => (
          <li key={t.slug}>
            <a href={at(lang, `/treatments/${t.slug}`)}>
              <h3>{t.name}</h3>
              <p>{t.line}</p>
            </a>
          </li>
        ))}
      </ul>
    </section>
  ));
}

export async function AllTreatments({ lang }: { lang: Lang }) {
  const facts = await publicFacts(), hours = await publicHours(), w = words[lang], trail = trailTo(lang, [w.treatments, "/treatments"]), list = pageList(lang, listOf(lang).flatMap((g) => g.items.map((t) => [t.name, `/treatments/${t.slug}`] as const)));
  return (
    <>
      <JsonLd data={graph({ ...webPage({ lang, path: "/treatments", name: text[lang].title, description: text[lang].about, changed: textChanged, type: "CollectionPage" }), mainEntity: list }, ...base(lang, facts, hours), breadcrumbs(trail, lang))} />
      <Header lang={lang} path="/treatments" />
      <main className="page">
        <Crumbs lang={lang} trail={trail} />
        <h1>{w.treatments}</h1>
        <p className="lead">{text[lang].lead}</p>
        <Groups lang={lang} />
      </main>
      <Footer lang={lang} path="/treatments" />
    </>
  );
}
