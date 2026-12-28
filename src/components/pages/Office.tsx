import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { at, type Lang } from "@/content/lang";
import { doctor, isOfficeId, type OfficeId } from "@/content/practice";
import { doctorIn, officeIn, small } from "@/content/said";
import { words } from "@/content/words";
import { pageMeta } from "@/lib/meta";
import { publicFacts } from "@/lib/facts";
import { hoursText } from "@/lib/schedule";
import { breadcrumbs, clinic, graph, person } from "@/lib/schema";
import { publicHours } from "@/lib/site";
import { Groups } from "./Treatments";

const heading: Record<Lang, Record<OfficeId, string>> = {
  fa: { karaj: "متخصص پوست و مو در کرج", tehran: "متخصص پوست و مو در شهرک غرب تهران" },
  en: { karaj: "Dermatologist in Karaj", tehran: "Dermatologist in Shahrak-e Gharb, Tehran" },
};

export async function officeMeta(lang: Lang, office: string): Promise<Metadata> {
  if (!isOfficeId(office)) return {};
  const o = officeIn(lang, office, (await publicFacts()).unit[office]);
  return pageMeta({
    lang, title: lang === "fa" ? heading.fa[office] : heading.en[office].replace("Dermatologist", doctor.boardEn), path: `/offices/${office}`,
    description: lang === "fa"
      ? `مطب ${doctor.name}، ${doctor.board}، در ${o.name}: ${o.address}. ${o.daysText}. تلفن نوبت ${o.phone}.`
      : `The ${o.name} office of ${doctor.latin}, ${small(doctor.boardEn)}: ${o.address}. ${o.daysText}. Phone for appointments: ${o.phone}.`,
  });
}

export async function Office({ lang, office }: { lang: Lang; office: string }) {
  if (!isOfficeId(office)) notFound();
  const facts = await publicFacts(), o = officeIn(lang, office, facts.unit[office]), w = words[lang], who = doctorIn(lang), path = `/offices/${office}`, fa = lang === "fa";
  const hours = await publicHours(), open = hoursText(office, hours, lang), other = officeIn(lang, office === "karaj" ? "tehran" : "karaj");
  const elsewhere = <a href={at(lang, `/offices/${other.id}`)}>{other.label}</a>;

  return (
    <>
      <JsonLd data={graph(clinic(office, hours, lang, facts), person(lang, facts), breadcrumbs([[who.name, "/"], [o.label, path]], lang))} />
      <Header lang={lang} path={path} />
      <main className="page">
        <h1>{heading[lang][office]}</h1>
        <p className="lead">{fa ? `مطب ${who.name}، ${who.title}، ${who.training}.` : `The office of ${who.name}, ${small(who.board)} and ${small(who.training)}.`}</p>
        <dl className="facts">
          <div><dt>{fa ? "نشانی" : "Address"}</dt><dd><address>{o.address}{!fa && `, ${o.name}`}</address></dd></div>
          {/* For a driver, or anyone asked on the street. */}
          {!fa && <div><dt>Address in Persian</dt><dd><address lang="fa" dir="rtl">{officeIn("fa", office).name}، {officeIn("fa", office, facts.unit[office]).address}</address></dd></div>}
          {!fa && facts.english && <div><dt>Language</dt><dd>The office answers in English.</dd></div>}
          <div><dt>{fa ? "روزهای کاری" : "Working days"}</dt><dd>{o.daysText}{open && <span className="hours">{open}</span>}</dd></div>
          <div><dt>{fa ? "تلفن نوبت" : "Phone for appointments"}</dt><dd><a className="phone" href={`tel:${o.tel}`}><bdi dir="ltr">{o.phone}</bdi></a></dd></div>
        </dl>
        <div className="acts">
          <a className="btn" href={at(lang, `/book?office=${office}`)} data-book={office}>{w.bookAt(o.name)}</a>
          <a className="link" href={o.map} target="_blank" rel="noopener">{w.map}</a>
        </div>
        <Groups lang={lang} />
        <p className="other">{fa ? <>روزهای {other.daysText} در {elsewhere} هستیم.</> : <>On {other.daysText.replace(/, (\w+)$/, " and $1")} we are at the {elsewhere}.</>}</p>
      </main>
      <Footer lang={lang} path={path} />
    </>
  );
}
