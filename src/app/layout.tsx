import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { BookingDialog } from "@/components/BookingDialog";
import { doctor } from "@/content/practice";
import { bookingOpen, HOST } from "@/lib/site";
import "./globals.css";

const markaziArabic = localFont({
  src: "../assets/fonts/markazi-text-arabic-wght-normal.woff2", weight: "400 700", display: "swap", variable: "--font-markazi-arabic", adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0600-06FF, U+0750-077F, U+0870-08FF, U+200C-200F, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FEFC" }],
});
const markaziLatin = localFont({
  src: "../assets/fonts/markazi-text-latin-wght-normal.woff2", weight: "400 700", display: "swap", variable: "--font-markazi-latin", adjustFontFallback: false, preload: false,
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF, U+2000-206F" }],
});
const estedadArabic = localFont({
  src: "../assets/fonts/estedad-arabic-wght-normal.woff2", weight: "100 900", display: "swap", variable: "--font-estedad-arabic", adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0600-06FF, U+0750-077F, U+0870-08FF, U+200C-200F, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FEFC" }],
});
const estedadLatin = localFont({
  src: "../assets/fonts/estedad-latin-wght-normal.woff2", weight: "100 900", display: "swap", variable: "--font-estedad-latin", adjustFontFallback: false, preload: false,
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF, U+2000-206F" }],
});
const fonts = [markaziArabic, markaziLatin, estedadArabic, estedadLatin].map((f) => f.variable).join(" ");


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
    <html lang="fa" dir="rtl" className={fonts} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
      </head>
      <body>
        {children}
        <BookingDialog open={bookingOpen()} />
      </body>
    </html>
  );
}
