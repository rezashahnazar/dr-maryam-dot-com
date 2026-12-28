import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { doctor } from "@/content/practice";
import { bySlug } from "@/content/treatments";
import { today } from "@/lib/days";
import { pageMeta } from "@/lib/meta";
import { blocks, sitePieces } from "@/lib/pieces";
import { faDate } from "@/lib/prices";
import { article, breadcrumbs, graph, person } from "@/lib/schema";
import { nothingHere } from "@/lib/soon";

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = true;
export const generateStaticParams = () => [] as { slug: string }[];
const find = async (slug: string) => (await sitePieces()).find((p) => p.slug === slug);
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await find((await params).slug);
  return p ? pageMeta({ title: p.title, description: `${blocks(p.body).find((b) => "p" in b)?.p?.slice(0, 150)}`, path: `/read/${p.slug}` }) : {};
}
export default async function Piece({ params }: Props) {
  const p = await find((await params).slug);
  if (!p) nothingHere();
  const t = p.treatment ? bySlug(p.treatment) : undefined, day = today(p.published_at);
  return (
    <>
      <JsonLd data={graph(article(p), person(), breadcrumbs([[doctor.name, "/"], ["خواندنی‌ها", "/read"], [p.title, `/read/${p.slug}`]]))} />
      <Header path={`/read/${p.slug}`} />
      <main className="page narrow prose">
        <nav className="crumbs" aria-label="مسیر"><a href="/read">خواندنی‌ها</a></nav>
        <article>
          <h1>{p.title}</h1>
          <p className="lead">{doctor.name}، <time dateTime={day}>{faDate(day)}</time></p>
          {blocks(p.body).map((b, i) => ("h" in b ? <h2 key={i}>{b.h}</h2> : <p key={i}>{b.p}</p>))}
        </article>
        <div className="cta"><a className="btn" href="/book" data-book="">رزرو نوبت</a>{t && <p><a href={`/treatments/${t.slug}`}>{t.name}</a></p>}</div>
      </main>
      <Footer path={`/read/${p.slug}`} />
    </>
  );
}
