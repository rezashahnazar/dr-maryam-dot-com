import { BookingDialog } from "@/components/BookingDialog";
import { Fast } from "@/components/Fast";
import { Root } from "@/components/Root";
import { rootMeta, rootViewport } from "@/lib/meta";
import { bookingOpen } from "@/lib/site";
import "../(site)/site.css";

export const metadata = rootMeta("en");
export const viewport = rootViewport;
/** The pages are static, and are made again now and then so prices and booking stay current. */
export const revalidate = 600;

export default async function Layout({ children }: { children: React.ReactNode }) {
  return (
    <Root lang="en">
      {children}
      <BookingDialog lang="en" open={await bookingOpen()} />
      <Fast lang="en" />
    </Root>
  );
}
