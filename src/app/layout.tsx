import type { Metadata, Viewport } from "next";
import { BookingDialog } from "@/components/BookingDialog";
import { doctor } from "@/content/practice";
import { bookingOpen, HOST } from "@/lib/site";
import { fontClass, licensed } from "site-fonts";
import "./globals.css";

// Printed into the page, as the licence asks. Letters, digits and dashes only.
const licenceCode = process.env.FONT_LICENSE_CODE?.replace(/[^A-Za-z0-9-]/g, "");

export const metadata: Metadata = {
  metadataBase: new URL(HOST),
  title: { default: `${doctor.name} | ${doctor.specialty} در کرج و تهران`, template: `%s | ${doctor.name}` },
  applicationName: doctor.name,
  authors: [{ name: doctor.latin }],
  formatDetection: { telephone: false },
};
export const viewport: Viewport = { themeColor: "#eed5c9", colorScheme: "light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl" className={fontClass} suppressHydrationWarning>
      <head>
        {licensed && <style dangerouslySetInnerHTML={{ __html: `/*! The fonts on this site are used under licence: ${licenceCode} */` }} />}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
      </head>
      <body>
        {children}
        <BookingDialog open={bookingOpen()} />
      </body>
    </html>
  );
}
