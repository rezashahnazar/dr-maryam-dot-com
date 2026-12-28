import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { doctor } from "@/content/practice";
import { pageMeta } from "@/lib/meta";
import { blocks, sitePieces } from "@/lib/pieces";
import { faDate } from "@/lib/prices";
import { today } from "@/lib/days";
import { breadcrumbs, graph, person } from "@/lib/schema";
import { nothingHere } from "@/lib/soon";

export const metadata: Metadata = pageMeta({ title: "خواندنی‌ها", description: `نوشته‌های ${doctor.name} درباره‌ی پوست، مو و زیبایی.`, path: "/read" });
export default async function Read() {
  const all = await sitePieces();
  if (!all.length) nothingHere();
  return (
    <>
      <JsonLd data={graph(person(), breadcrumbs([[doctor.name, "/"], ["خواندنی‌ها", "/read"]]))} />
      <Header path="/read" />
      <main className="page">
        <h1>خواندنی‌ها</h1>
        <ul className="reads">{all.map((p) => <li key={p.slug}><a href={`/read/${p.slug}`}><h2>{p.title}</h2><p>{blocks(p.body).find((b) => "p" in b)?.p?.slice(0, 150)}…</p><time dateTime={today(p.published_at)}>{faDate(today(p.published_at))}</time></a></li>)}</ul>
      </main>
      <Footer path="/read" />
    </>
  );
}
