import type { Metadata } from "next";
import { Crumbs, trailTo } from "@/components/Crumbs";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { doctor } from "@/content/practice";
import { publicFacts } from "@/lib/facts";
import { pageMeta } from "@/lib/meta";
import { blocks, sitePieces } from "@/lib/pieces";
import { faDate } from "@/lib/prices";
import { today } from "@/lib/days";
import { changedOn } from "@/lib/pages";
import { base, breadcrumbs, graph, pageList, webPage } from "@/lib/schema";
import { publicHours } from "@/lib/site";
import { nothingHere } from "@/lib/soon";

const about = { title: "خواندنی‌ها درباره‌ی پوست، مو و زیبایی", description: `نوشته‌های ${doctor.name}، متخصص پوست و مو در کرج و تهران، درباره‌ی پوست، مو و زیبایی، به زبان ساده.` };
export const metadata: Metadata = pageMeta({ ...about, path: "/read" });
export default async function Read() {
  const all = await sitePieces();
  if (!all.length) nothingHere();
  const trail = trailTo("fa", ["خواندنی‌ها", "/read"]);
  return (
    <>
      <JsonLd data={graph({ ...webPage({ path: "/read", name: about.title, description: about.description, changed: await changedOn("/read"), type: "CollectionPage" }), mainEntity: pageList("fa", all.map((p) => [p.title, `/read/${p.slug}`] as const)) }, ...base("fa", await publicFacts(), await publicHours()), breadcrumbs(trail))} />
      <Header path="/read" />
      <main className="page">
        <Crumbs trail={trail} />
        <h1>خواندنی‌ها</h1>
        <ul className="reads">{all.map((p) => <li key={p.slug}><a href={`/read/${p.slug}`}><h2>{p.title}</h2><p>{blocks(p.body).find((b) => "p" in b)?.p?.slice(0, 150)}…</p><time dateTime={today(p.published_at)}>{faDate(today(p.published_at))}</time></a></li>)}</ul>
      </main>
      <Footer path="/read" />
    </>
  );
}
