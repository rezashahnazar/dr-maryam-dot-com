import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Crumbs, trailTo } from "@/components/Crumbs";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { at, type Lang } from "@/content/lang";
import { doctor, isOfficeId, type OfficeId } from "@/content/practice";
import { doctorIn, officeHeading, officeIn, small } from "@/content/said";
import { words } from "@/content/words";
import { fitting, pageMeta } from "@/lib/meta";
import { publicFacts } from "@/lib/facts";
import { hoursText } from "@/lib/schedule";
import { currentPrices } from "@/lib/pricebook";
import { changedOn } from "@/lib/pages";
import { base, breadcrumbs, clinic, graph, webPage } from "@/lib/schema";
import { bookingOpen, publicHours } from "@/lib/site";
import { Groups } from "./Treatments";

/** Karaj has no quarter people name when they search, so its title names the crossroads. */
const about = (lang: Lang, office: OfficeId, o: ReturnType<typeof officeIn>) => (lang === "fa"
  ? { title: office === "karaj" ? `${officeHeading.fa.karaj}، چهارراه طالقانی` : officeHeading.fa[office], description: fitting(`مطب ${doctor.name}، متخصص پوست و مو در ${o.name}: ${o.address}. ${o.daysText}.`, `تلفن نوبت ${o.phone}.`) }
  : { title: office === "karaj" ? `${doctor.boardEn} in Karaj` : officeHeading.en[office], description: fitting(`${doctor.latin}, dermatologist in ${o.name}: ${o.address}. ${o.daysText}.`, `Phone ${o.phone}.`) });
export async function officeMeta(lang: Lang, office: string): Promise<Metadata> {
  if (!isOfficeId(office)) return {};
  return pageMeta({ lang, path: `/offices/${office}`, ...about(lang, office, officeIn(lang, office, (await publicFacts()).unit[office])) });
}

export async function Office({ lang, office }: { lang: Lang; office: string }) {
  if (!isOfficeId(office)) notFound();
  const facts = await publicFacts(), o = officeIn(lang, office, facts.unit[office]), w = words[lang], who = doctorIn(lang), path = `/offices/${office}`, fa = lang === "fa";
  const hours = await publicHours(), open = hoursText(office, hours, lang), other = officeIn(lang, office === "karaj" ? "tehran" : "karaj");
  const trail = trailTo(lang, [o.label, path]), says = about(lang, office, o), changed = await changedOn(path);
  const elsewhere = <a href={at(lang, `/offices/${other.id}`)}>{other.label}</a>;

  return (
    <>
      <JsonLd data={graph(webPage({ lang, path, name: says.title, description: says.description, changed, about: clinic(office)["@id"] }), ...base(lang, facts, hours, { booking: await bookingOpen(), all: true }), breadcrumbs(trail, lang))} />
      <Header lang={lang} path={path} />
      <main className="page">
        <Crumbs lang={lang} trail={trail} />
        <h1>{officeHeading[lang][office]}</h1>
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
          {(await currentPrices()) && <a className="link" href={at(lang, "/prices")}>{w.prices}</a>}
        </div>
        <Groups lang={lang} />
        <p className="other">{fa ? <>روزهای {other.daysText} در {elsewhere} هستیم.</> : <>On {other.daysText.replace(/, (\w+)$/, " and $1")} we are at the {elsewhere}.</>}</p>
      </main>
      <Footer lang={lang} path={path} />
    </>
  );
}
