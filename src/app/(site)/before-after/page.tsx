import type { Metadata } from "next";
import { Crumbs, trailTo } from "@/components/Crumbs";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { Pairs } from "@/components/Pairs";
import { doctor } from "@/content/practice";
import { treatments } from "@/content/treatments";
import { pairNote, sitePairs } from "@/lib/gallery";
import { publicFacts } from "@/lib/facts";
import { pageMeta } from "@/lib/meta";
import { changedOn } from "@/lib/pages";
import { base, breadcrumbs, graph, webPage } from "@/lib/schema";
import { publicHours } from "@/lib/site";
import { nothingHere } from "@/lib/soon";

const about = { title: "نمونه‌ی قبل و بعد از درمان پوست", description: `عکس‌های قبل و بعد از درمان در مطب ${doctor.name}، متخصص پوست و مو در کرج و تهران، با رضایت کتبی بیمار و بدون ویرایش. نتیجه در هر فرد فرق می‌کند.` };
export const metadata: Metadata = pageMeta({ ...about, path: "/before-after" });

export default async function BeforeAfter() {
  const pairs = await sitePairs();
  if (!pairs.length) nothingHere();
  const groups = treatments.map((t) => ({ t, list: pairs.filter((p) => p.treatment === t.slug) })).filter((g) => g.list.length);
  const trail = trailTo("fa", ["قبل و بعد", "/before-after"]);
  return (
    <>
      <JsonLd data={graph(webPage({ path: "/before-after", name: about.title, description: about.description, changed: await changedOn("/before-after"), type: "CollectionPage" }), ...base("fa", await publicFacts(), await publicHours()), breadcrumbs(trail))} />
      <Header path="/before-after" />
      <main className="page">
        <Crumbs trail={trail} />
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
