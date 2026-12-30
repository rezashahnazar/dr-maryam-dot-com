import type { Metadata } from "next";
import { Crumbs, trailTo } from "@/components/Crumbs";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { doctor } from "@/content/practice";
import { bySlug } from "@/content/treatments";
import { today } from "@/lib/days";
import { publicFacts } from "@/lib/facts";
import { opening, pageMeta } from "@/lib/meta";
import { blocks, sitePieces } from "@/lib/pieces";
import { faDate } from "@/lib/prices";
import { article, base, breadcrumbs, graph } from "@/lib/schema";
import { publicHours } from "@/lib/site";
import { nothingHere } from "@/lib/soon";

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = true;
export const generateStaticParams = () => [] as { slug: string }[];
const find = async (slug: string) => (await sitePieces()).find((p) => p.slug === slug);
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await find((await params).slug);
  return p ? pageMeta({ title: p.title, description: opening(blocks(p.body).flatMap((b) => b.p ?? []).join(" ")), path: `/read/${p.slug}`, written: { first: p.published_at, last: p.updated_at } }) : {};
}
export default async function Piece({ params }: Props) {
  const p = await find((await params).slug);
  if (!p) nothingHere();
  const t = p.treatment ? bySlug(p.treatment) : undefined, day = today(p.published_at), trail = trailTo("fa", ["خواندنی‌ها", "/read"], [p.title, `/read/${p.slug}`]);
  return (
    <>
      <JsonLd data={graph(article(p, t), ...base("fa", await publicFacts(), await publicHours()), breadcrumbs(trail))} />
      <Header path={`/read/${p.slug}`} />
      <main className="page narrow prose">
        <Crumbs trail={trail} />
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
