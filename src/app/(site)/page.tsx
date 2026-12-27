import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { HomeEffects } from "@/components/HomeEffects";
import { JsonLd } from "@/components/JsonLd";
import { Treatments } from "@/components/Treatments";
import { faq } from "@/content/faq";
import { doctor, officeIds, offices } from "@/content/practice";
import { pageMeta } from "@/lib/meta";
import { currentPrices } from "@/lib/pricebook";
import { faDate } from "@/lib/prices";
import { clinic, faqPage, graph, person, website } from "@/lib/schema";
import { bookingOpen } from "@/lib/site";

export const generateMetadata = async (): Promise<Metadata> => pageMeta({
  title: `${doctor.name} | ${doctor.specialty} در کرج و تهران`,
  description: `مطب ${doctor.name}، ${doctor.specialty}، در کرج و شهرک غرب تهران. تزریقات، لیزر و جراحی‌های کوچک، درمان پوست و مو. ${(await bookingOpen()) ? "رزرو نوبت آنلاین و تلفنی." : "رزرو نوبت تلفنی."}`,
  path: "/",
});

export default async function Home() {
  const questions = faq(await bookingOpen());
  const prices = await currentPrices();

  return (
    <>
      <JsonLd data={graph(website(), person(), ...officeIds.map(clinic), faqPage(questions))} />
      <a className="skip" href="#treatments">رفتن به محتوا</a>
      <Header home />
      <main id="top">
        <Hero />

        <section className="approach wrap" aria-labelledby="ah">
          <h2 id="ah">اول معاینه، بعد تصمیم.</h2>
          <p>پیش از هر تزریق، پوست شما را معاینه می‌کنیم و درباره‌ی چیزی که می‌خواهید حرف می‌زنیم. درمان بعد از آن انتخاب می‌شود.</p>
        </section>

        <Treatments />

        {prices && (
          <section className="approach wrap" aria-labelledby="ph">
            <h2 id="ph">قیمت‌ها</h2>
            <div>
              <p>قیمت خدمات در کرج و تهران، به تاریخ <time dateTime={prices.asOf}>{faDate(prices.asOf)}</time>.</p>
              <a className="btn" href="/prices">دیدن قیمت‌ها</a>
            </div>
          </section>
        )}

        <section className="offices" id="offices" aria-labelledby="oh">
          <div className="wrap">
            <h2 id="oh">دو مطب، <span className="nw">پنج روز در هفته</span></h2>
            <div className="places">
              {officeIds.map((id) => (
                <article key={id}>
                  <h3><a href={`/offices/${id}`}>مطب {offices[id].name}</a></h3>
                  <p className="when">{offices[id].daysText}</p>
                  <p className="where">{offices[id].address}</p>
                  <a className="phone" href={`tel:${offices[id].tel}`}><bdi dir="ltr">{offices[id].phone}</bdi></a>
                  <div className="acts">
                    <a className="btn" href={`/book?office=${id}`} data-book={id}>رزرو در {offices[id].name}</a>
                    <a className="link" href={offices[id].map} target="_blank" rel="noopener">مسیریابی</a>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="faq wrap" aria-labelledby="fq">
          <h2 id="fq">پیش از اولین مراجعه</h2>
          <div>
            {questions.map((x) => (
              <details key={x.q}>
                <summary>{x.q}</summary>
                <p>{x.a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <Footer />
      <HomeEffects />
    </>
  );
}
