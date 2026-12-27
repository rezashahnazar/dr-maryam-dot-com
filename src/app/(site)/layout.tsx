import { BookingDialog } from "@/components/BookingDialog";
import { Fast } from "@/components/Fast";
import { bookingOpen } from "@/lib/site";
import "./site.css";

/** The pages are static, and are made again now and then so prices and booking stay current. */
export const revalidate = 600;

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <BookingDialog open={await bookingOpen()} />
      <Fast />
    </>
  );
}
