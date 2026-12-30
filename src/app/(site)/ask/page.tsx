import type { Metadata } from "next";
import { AnswerList, AskDoctor, Follow } from "@/components/AskDoctor";
import { Crumbs, trailTo } from "@/components/Crumbs";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { isTopic, topicIds, topics } from "@/content/community";
import { doctor } from "@/content/practice";
import { siteParts } from "@/lib/community";
import { today } from "@/lib/days";
import { publicFacts } from "@/lib/facts";
import { mailOn } from "@/lib/mail";
import { pageMeta } from "@/lib/meta";
import { demo } from "@/lib/mode";
import { changedOn } from "@/lib/pages";
import { faDate } from "@/lib/prices";
import { askPage, firstWords, takesEmail } from "@/lib/questions";
import { base, breadcrumbs, graph, pageList, webPage } from "@/lib/schema";
import { publicHours } from "@/lib/site";
import { nothingHere } from "@/lib/soon";

const about = { title: "از متخصص پوست بپرسید، کرج و تهران", description: `سؤالتان درباره‌ی پوست، مو و زیبایی را بی‌نام بپرسید. پاسخ را خود ${doctor.name}، متخصص پوست و مو در کرج و تهران، می‌نویسد و امضا می‌کند.` };
export const metadata: Metadata = pageMeta({ ...about, path: "/ask" });
export default async function Ask() {
  const { all, open, shown } = await askPage();
  if (!shown) nothingHere();
  const parts = await siteParts(), trail = trailTo("fa", ["از دکتر بپرسید", "/ask"]), used = topicIds.filter((t) => all.some((a) => a.topic === t));
  return (
    <>
      <JsonLd data={graph({ ...webPage({ path: "/ask", name: about.title, description: about.description, changed: await changedOn("/ask"), type: "CollectionPage" }), ...(all.length && { mainEntity: pageList("fa", all.map((a) => [a.title, `/ask/${a.slug}`] as const)) }) }, ...base("fa", await publicFacts(), await publicHours()), breadcrumbs(trail))} />
      <Header path="/ask" />
      <main className="page asking">
        <Crumbs trail={trail} />
        <div className={all.length ? "two-sides" : "one-side"}>
          <div>
            <h1>{open ? "از دکتر بپرسید" : "پرسش و پاسخ"}</h1>
            <p className="lead">{open ? "سؤالتان را بنویسید. پاسخ را خود دکتر می‌نویسد و برای همه در همین صفحه می‌آید، بدون نام شما." : `پرسش‌هایی که ${doctor.name} پاسخ داده و امضا کرده است.`}</p>
            {open && <AskDoctor mail={takesEmail()} />}
            <p className="note">پاسخ‌ها عمومی است و جای معاینه را نمی‌گیرد. درباره‌ی نوبت و کار فوری به <a href="/offices/karaj">مطب</a> زنگ بزنید.</p>
          </div>
          {all.length > 0 && (
            <section aria-labelledby="answered">
              <h2 id="answered">پاسخ داده شده</h2>
              <AnswerList all={all.map((a) => ({ href: `/ask/${a.slug}`, title: a.title, line: firstWords(a.answer, 120), topic: isTopic(a.topic) ? a.topic : "skin", day: faDate(today(a.published_at)), date: today(a.published_at) }))} topics={used.map((t) => [t, topics[t].name])} />
            </section>
          )}
        </div>
        {parts.topics && (mailOn() || demo()) && <Follow topics={topicIds.map((t) => [t, topics[t].name])} />}
      </main>
      <Footer path="/ask" />
    </>
  );
}
