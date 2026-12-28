import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { Pairs } from "@/components/Pairs";
import { doctor } from "@/content/practice";
import { treatments } from "@/content/treatments";
import { pairNote, sitePairs } from "@/lib/gallery";
import { pageMeta } from "@/lib/meta";
import { breadcrumbs, graph, person } from "@/lib/schema";
import { nothingHere } from "@/lib/soon";

export const metadata: Metadata = pageMeta({ title: "قبل و بعد", description: `نمونه‌ی قبل و بعد از درمان در مطب ${doctor.name}، با رضایت کتبی بیمار.`, path: "/before-after" });

export default async function BeforeAfter() {
  const pairs = await sitePairs();
  if (!pairs.length) nothingHere();
  const groups = treatments.map((t) => ({ t, list: pairs.filter((p) => p.treatment === t.slug) })).filter((g) => g.list.length);
  return (
    <>
      <JsonLd data={graph(person(), breadcrumbs([[doctor.name, "/"], ["قبل و بعد", "/before-after"]]))} />
      <Header path="/before-after" />
      <main className="page">
        <h1>قبل و بعد</h1>
        <p className="lead">{pairNote()}</p>
        {groups.map(({ t, list }) => (
          <section key={t.slug} className="ba" aria-labelledby={`ba-${t.slug}`}>
            <h2 id={`ba-${t.slug}`}><a href={`/treatments/${t.slug}`}>{t.name}</a></h2>
            <Pairs pairs={list} titles={false} />
          </section>
        ))}
        <div className="p-cta"><a className="btn" href="/book" data-book="">رزرو نوبت</a></div>
      </main>
      <Footer path="/before-after" />
    </>
  );
}
