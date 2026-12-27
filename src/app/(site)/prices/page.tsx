import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { PriceTable } from "@/components/PriceTable";
import { doctor, officeIds, offices } from "@/content/practice";
import { pageMeta } from "@/lib/meta";
import { currentPrices } from "@/lib/pricebook";
import { faDate, priced } from "@/lib/prices";
import { breadcrumbs, graph, person } from "@/lib/schema";

export async function generateMetadata(): Promise<Metadata> {
  const prices = await currentPrices();
  if (!prices) return {};
  return pageMeta({
    title: `قیمت خدمات پوست، مو و زیبایی در کرج و تهران`,
    description: `قیمت بوتاکس، فیلر، مزوتراپی، PRP، لیزر و جراحی‌های کوچک در مطب ${doctor.name}، کرج و تهران، به تاریخ ${faDate(prices.asOf)}.`,
    path: "/prices",
  });
}

export default async function PricesPage() {
  const prices = await currentPrices();
  if (!prices) notFound();
  const groups = priced(prices);

  return (
    <>
      <JsonLd data={graph(person(), breadcrumbs([[doctor.name, "/"], ["قیمت‌ها", "/prices"]]))} />
      <Header />
      <main className="page">
        <h1>قیمت‌ها</h1>
        <p className="lead">
          قیمت‌ها به تومان و به تاریخ <time dateTime={prices.asOf}>{faDate(prices.asOf)}</time> است. روش درمان و نتیجه در هر فرد فرق می‌کند و بعد از معاینه تعیین می‌شود.
        </p>
        <nav className="jump" aria-label="دسته‌ها">
          {groups.map((g) => <a key={g.id} href={`#${g.id}`}>{g.name}</a>)}
        </nav>
        {groups.map((g) => (
          <section className="p-group" id={g.id} key={g.id} aria-labelledby={`${g.id}-h`}>
            <h2 id={`${g.id}-h`}>{g.name}</h2>
            <PriceTable items={g.items} prices={prices} label={g.name} />
          </section>
        ))}
        <div className="p-cta">
          <a className="btn" href="/book" data-book="">رزرو نوبت</a>
          {officeIds.map((id) => (
            <p key={id}>مطب {offices[id].name} <a href={`tel:${offices[id].tel}`}><bdi dir="ltr">{offices[id].phone}</bdi></a></p>
          ))}
        </div>
      </main>
      <Footer />
    </>
  );
}
