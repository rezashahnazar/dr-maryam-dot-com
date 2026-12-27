import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { BookPanel } from "@/components/BookPanel";
import { doctor, isOfficeId, officeIds } from "@/content/practice";
import { DAYS_OFFERED, nextDays } from "@/lib/days";
import { pageMeta } from "@/lib/meta";
import { bookingOpen } from "@/lib/site";
import type { Days, Done } from "@/components/BookingForm";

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
  const days = Object.fromEntries(officeIds.map((id) => [id, nextDays(id, DAYS_OFFERED)])) as Days;
  // Only reached when the form is sent without scripts.
  const done: Done | null = /^[A-Z0-9]{6}$/.test(one("done")) && /^\d{4}-\d{2}-\d{2}$/.test(one("day")) ? { code: one("done"), office, day: one("day") } : null;

  return (
    <>
      <Header />
      <main className="page narrow">
        <h1>رزرو نوبت</h1>
        <BookPanel open={await bookingOpen()} days={days} office={office} error={one("error")} done={done} />
      </main>
      <Footer />
    </>
  );
}
