import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { BookPanel } from "@/components/BookPanel";
import { doctor, isOfficeId, officeIds } from "@/content/practice";
import { DAYS_OFFERED, nextDays } from "@/lib/days";
import { hasDb, pool } from "@/lib/db";
import { offers as freeOffers } from "@/lib/schedule";
import { pageMeta } from "@/lib/meta";
import { bookingOpen } from "@/lib/site";
import type { Done, Offered } from "@/components/BookingForm";

export const generateMetadata = async (): Promise<Metadata> => pageMeta({
  title: "رزرو نوبت",
  description: `رزرو نوبت مطب ${doctor.name} در کرج و تهران، ${(await bookingOpen()) ? "آنلاین یا تلفنی" : "تلفنی"}.`,
  path: "/book",
});

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function BookPage({ searchParams }: Props) {
  const q = await searchParams;
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "");
  const office = isOfficeId(one("office")) ? (one("office") as "karaj" | "tehran") : "karaj";
  const open = await bookingOpen();
  const plain = Object.fromEntries(officeIds.map((id) => [id, nextDays(id, DAYS_OFFERED).map((day) => ({ day, times: null }))])) as Offered;
  const offers = open && hasDb() ? await freeOffers(pool()).catch(() => plain) : plain;
  // Only reached when the form is sent without scripts.
  const done: Done | null = /^[A-Z0-9]{6}$/.test(one("done")) && /^\d{4}-\d{2}-\d{2}$/.test(one("day")) ? { code: one("done"), office, day: one("day"), ...(/^\d{2}:\d{2}$/.test(one("clock")) ? { clock: one("clock") } : {}) } : null;

  return (
    <>
      <Header />
      <main className="page narrow">
        <h1>رزرو نوبت</h1>
        <BookPanel open={open} offers={offers} office={office} error={one("error")} done={done} />
      </main>
      <Footer />
    </>
  );
}
