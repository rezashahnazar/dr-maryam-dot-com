import type { Metadata } from "next";
import { Follow, Lines } from "@/components/AskDoctor";
import { Crumbs, trailTo } from "@/components/Crumbs";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { ShareSheet } from "@/components/ShareSheet";
import { topicName } from "@/content/community";
import { doctor } from "@/content/practice";
import { bySlug } from "@/content/treatments";
import { siteParts } from "@/lib/community";
import { today } from "@/lib/days";
import { publicFacts } from "@/lib/facts";
import { mailOn } from "@/lib/mail";
import { fitting, opening, pageMeta, ROOM } from "@/lib/meta";
import { demo } from "@/lib/mode";
import { pictureLine, shareLink, wordsFor } from "@/lib/passon";
import { faDate } from "@/lib/prices";
import { closeness, siteAnswers } from "@/lib/questions";
import { answerPage, base, breadcrumbs, graph } from "@/lib/schema";
import { publicHours } from "@/lib/site";
import { nothingHere } from "@/lib/soon";
import { alarmIn, alarmText } from "@/lib/warning";

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = true;
export const generateStaticParams = () => [] as { slug: string }[];
const find = async (slug: string) => (await siteAnswers()).find((a) => a.slug === slug);
/** The first words of the answer, and who wrote it where there is room. */
const saysOf = (answer: string) => { const o = opening(answer, ROOM.description); return o.length < 100 ? fitting(o, `پاسخ ${doctor.name}، متخصص پوست و مو در کرج و تهران، به پرسشی که در سایت پرسیده شده است.`, `پاسخ ${doctor.name}.`) : o; };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = await find((await params).slug);
  return a ? pageMeta({ title: a.title, description: saysOf(a.answer), path: `/ask/${a.slug}`, written: { first: a.published_at, last: a.updated_at } }) : {};
}
export default async function Answer({ params }: Props) {
  const a = await find((await params).slug);
  if (!a) nothingHere();
  const parts = await siteParts(), t = a.treatment ? bySlug(a.treatment) : undefined, day = today(a.published_at), trail = trailTo("fa", ["از دکتر بپرسید", "/ask"], [a.title, `/ask/${a.slug}`]), alarm = alarmIn(a.title);
  const others = (await siteAnswers()).filter((x) => x.id !== a.id).map((x) => ({ x, n: closeness(a.title, x.title) + (x.topic === a.topic ? 0.5 : 0) })).filter((o) => o.n >= 0.4).sort((p, q) => q.n - p.n).slice(0, 4).map((o) => o.x);
  return (
    <>
      <JsonLd data={graph(answerPage(a, saysOf(a.answer), t), ...base("fa", await publicFacts(), await publicHours()), breadcrumbs(trail))} />
      <Header path={`/ask/${a.slug}`} />
      <main className="page asking">
        <Crumbs trail={trail} />
        <article className="answer-of">
          <h1>{a.title}</h1>
          {alarm && <div className="stop"><p>{alarmText(alarm)}</p><Lines /></div>}
          <div className="reply-of">{a.answer.split(/\n+/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>)}</div>
          <p className="signed"><b>{doctor.name}</b><span>متخصص پوست و مو، <time dateTime={day}>{faDate(day)}</time></span></p>
          <div className="acts">{!alarm && <a className="btn" href="/book" data-book="">رزرو نوبت</a>}{parts.share && <ShareSheet className={alarm ? "btn" : "link"} poster={{ over: "پرسش و پاسخ", title: a.title, text: pictureLine({ body: a.answer }) }} words={wordsFor({ title: a.title, body: a.answer, caption: "" }, 420)} link={shareLink("question", a.id)} />}{t && <a className="link" href={`/treatments/${t.slug}`}>{t.name}</a>}</div>
          <p className="note">این پاسخ عمومی است و جای معاینه را نمی‌گیرد.</p>
        </article>
        {others.length > 0 && <section className="near" aria-labelledby="near"><h2 id="near">پرسش‌های نزدیک</h2><ul>{others.map((o) => <li key={o.id}><a href={`/ask/${o.slug}`}>{o.title}</a></li>)}</ul></section>}
        {parts.topics && (mailOn() || demo()) && <Follow topic={a.topic} name={topicName(a.topic)} />}
      </main>
      <Footer path={`/ask/${a.slug}`} />
    </>
  );
}
