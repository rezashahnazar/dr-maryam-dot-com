import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { doctor } from "@/content/practice";
import { groups, inGroup } from "@/content/treatments";
import { pageMeta } from "@/lib/meta";
import { breadcrumbs, graph } from "@/lib/schema";

export const metadata: Metadata = pageMeta({
  title: "درمان‌های پوست، مو و زیبایی",
  description: `بوتاکس، فیلر، لیزر CO2، سابسیژن، برداشتن خال، درمان آکنه، لک و ریزش مو در مطب ${doctor.name}، کرج و تهران.`,
  path: "/treatments",
});

export default function TreatmentsPage() {
  return (
    <>
      <JsonLd data={graph(breadcrumbs([[doctor.name, "/"], ["درمان‌ها", "/treatments"]]))} />
      <Header />
      <main className="page">
        <h1>درمان‌ها</h1>
        <p className="lead">برای هر درمان، اول معاینه می‌کنیم. بعد درباره‌ی روشی که برای شما مناسب است تصمیم می‌گیریم.</p>
        {groups.map((g) => (
          <section key={g.id} className="index" aria-labelledby={`g-${g.id}`}>
            <h2 id={`g-${g.id}`}>{g.name}</h2>
            <ul>
              {inGroup(g.id).map((t) => (
                <li key={t.slug}>
                  <a href={`/treatments/${t.slug}`}>
                    <h3>{t.name}</h3>
                    <p>{t.line}</p>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
      <Footer />
    </>
  );
}
