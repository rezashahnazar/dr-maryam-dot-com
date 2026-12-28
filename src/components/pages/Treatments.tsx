import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { at, type Lang } from "@/content/lang";
import { doctor } from "@/content/practice";
import { doctorIn, listOf, small } from "@/content/said";
import { words } from "@/content/words";
import { pageMeta } from "@/lib/meta";
import { breadcrumbs, graph } from "@/lib/schema";

const text = {
  fa: {
    title: "درمان‌های پوست، مو و زیبایی", about: `بوتاکس، فیلر، لیزر CO2، سابسیژن، برداشتن خال، درمان آکنه، لک و ریزش مو در مطب ${doctor.name}، ${doctor.board}، کرج و تهران.`,
    lead: "برای هر درمان، اول معاینه می‌کنیم. بعد درباره‌ی روشی که برای شما مناسب است تصمیم می‌گیریم.",
  },
  en: {
    title: "Skin, hair and aesthetic treatments in Tehran and Karaj", about: `Botox, fillers, CO2 laser, subcision, mole removal, and treatment of acne, dark spots and hair loss at the offices of ${doctor.latin}, ${small(doctor.boardEn)}, in Karaj and Tehran.`,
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

export function AllTreatments({ lang }: { lang: Lang }) {
  const w = words[lang];
  return (
    <>
      <JsonLd data={graph(breadcrumbs([[doctorIn(lang).name, "/"], [w.treatments, "/treatments"]], lang))} />
      <Header lang={lang} path="/treatments" />
      <main className="page">
        <h1>{w.treatments}</h1>
        <p className="lead">{text[lang].lead}</p>
        <Groups lang={lang} />
      </main>
      <Footer lang={lang} path="/treatments" />
    </>
  );
}
