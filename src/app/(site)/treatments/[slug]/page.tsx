import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Atlas } from "@/components/Atlas";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { Pairs } from "@/components/Pairs";
import { PriceTable } from "@/components/PriceTable";
import { doctor, officeIds, offices } from "@/content/practice";
import { bySlug, care, fillerWarning, groups, inGroup, treatments } from "@/content/treatments";
import { pairNote, sitePairs } from "@/lib/gallery";
import { pageMeta } from "@/lib/meta";
import { sitePieces } from "@/lib/pieces";
import { currentPrices } from "@/lib/pricebook";
import { faDate, priced } from "@/lib/prices";
import { breadcrumbs, graph, medicalPage, person } from "@/lib/schema";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => treatments.map((t) => ({ slug: t.slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = bySlug((await params).slug);
  if (!t) return {};
  const title = `${t.name} در کرج و تهران`;
  const description = `${t.name} (${t.english}): ${t.line} مطب ${doctor.name} در کرج و شهرک غرب تهران.`;
  return pageMeta({ title, description, path: `/treatments/${t.slug}` });
}

export default async function TreatmentPage({ params }: Props) {
  const t = bySlug((await params).slug);
  if (!t) notFound();
  const group = groups.find((g) => g.id === t.group)!;
  const others = inGroup(t.group).filter((x) => x.slug !== t.slug);
  const prices = await currentPrices(), pairs = await sitePairs(t.slug), reads = (await sitePieces()).filter((x) => x.treatment === t.slug).slice(0, 6);
  const rows = prices ? priced(prices, t.slug).flatMap((g) => g.items) : [];

  return (
    <>
      <JsonLd data={graph(medicalPage(t), person(), breadcrumbs([[doctor.name, "/"], ["درمان‌ها", "/treatments"], [t.name, `/treatments/${t.slug}`]]))} />
      <Header />
      <main className="page">
        <nav className="crumbs" aria-label="مسیر"><a href="/treatments">درمان‌ها</a><span>{group.name}</span></nav>
        <article className="one">
          <header>
            <h1>{t.name}</h1>
            <p className="lead">{t.line}</p>
          </header>
          <div className="one-visual"><Atlas scene={t.scene} /></div>
          <div className="one-text">
            <section>
              <h2>چطور کار می‌کند</h2>
              <ol className="how">{t.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            </section>
            <section>
              <h2>پیش از جلسه به پزشک بگویید</h2>
              <ul className="tell">{care[t.care].before.map((s) => <li key={s}>{s}</li>)}</ul>
            </section>
            <section className="warn" aria-label="هشدار">
              {t.scene === "filler" && <p><strong>{fillerWarning}</strong></p>}
              <p>{care[t.care].urgent}</p>
              <p>روش درمان و نتیجه در هر فرد فرق می‌کند و بعد از معاینه تعیین می‌شود.</p>
            </section>
            {prices && rows.length > 0 && (
              <section>
                <h2>قیمت</h2>
                <PriceTable items={rows} prices={prices} label={`قیمت ${t.name}`} />
                <p className="note">به تومان، به تاریخ <time dateTime={prices.asOf}>{faDate(prices.asOf)}</time>. <a href="/prices">همه‌ی قیمت‌ها</a></p>
              </section>
            )}
            <div className="cta">
              <a className="btn" href="/book" data-book="">رزرو نوبت</a>
              {officeIds.map((id) => (
                <p key={id}><a href={`/offices/${id}`}>مطب {offices[id].name}</a> <span>{offices[id].daysText}</span></p>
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
            <h2 id="others">دیگر درمان‌های این دسته</h2>
            <ul>{others.map((x) => <li key={x.slug}><a href={`/treatments/${x.slug}`}>{x.name}</a></li>)}</ul>
          </section>
        )}
      </main>
      <Footer />
    </>
  );
}
