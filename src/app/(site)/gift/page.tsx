import type { Metadata } from "next";
import { Face } from "@/app/clinic/ui/cardface";
import { Crumbs, trailTo } from "@/components/Crumbs";
import { Footer } from "@/components/Footer";
import { GiftForm } from "@/components/GiftForm";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { designs } from "@/content/club";
import { doctor } from "@/content/practice";
import { front } from "@/lib/cardface";
import { siteParts } from "@/lib/community";
import { addDays, longDay, today } from "@/lib/days";
import { publicFacts } from "@/lib/facts";
import { pageMeta } from "@/lib/meta";
import { changedOn } from "@/lib/pages";
import { base, breadcrumbs, graph, webPage } from "@/lib/schema";
import { publicHours } from "@/lib/site";
import { nothingHere } from "@/lib/soon";

const about = { title: "کارت هدیه‌ی مطب پوست در کرج و تهران", description: `یک هدیه از مطب ${doctor.name}، متخصص پوست و مو در کرج و تهران: مبلغ، چند کلمه و روز رسیدنش را انتخاب کنید و در مطب پرداخت کنید.` };
export const metadata: Metadata = pageMeta({ ...about, path: "/gift" });
export default async function Gift() {
  if (!(await siteParts()).gifts) nothingHere();
  const trail = trailTo("fa", ["کارت هدیه", "/gift"]), now = today();
  return (
    <>
      <JsonLd data={graph(webPage({ path: "/gift", name: about.title, description: about.description, changed: await changedOn("/gift") }), ...base("fa", await publicFacts(), await publicHours()), breadcrumbs(trail))} />
      <Header path="/gift" />
      <main className="page">
        <Crumbs trail={trail} />
        <h1>کارت هدیه</h1>
        <p className="lead">به شکل اعتبار در هر دو مطب خرج می‌شود و دو سال مهلت دارد. چه کاری لازم است، بعد از معاینه مشخص می‌شود.</p>
        <GiftForm faces={designs.map((d) => ({ id: d.id, name: d.name, face: <Face shapes={front(d.id, true)} label={`کارت هدیه، طرح ${d.name}`} /> }))} days={Array.from({ length: 46 }, (_, i) => { const d = addDays(now, i); return [d, i === 0 ? `همین که پرداخت شد` : i === 1 ? `فردا، ${longDay(d)}` : longDay(d)] as [string, string]; })} />
      </main>
      <Footer path="/gift" />
    </>
  );
}
