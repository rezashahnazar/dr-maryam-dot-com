import type { Lang } from "@/content/lang";
import { fontClass, licensed } from "site-fonts";
import { Steady } from "./Steady";
import "@/app/base.css";

// Printed into the page, as the licence asks. Letters, digits and dashes only.
const licenceCode = process.env.FONT_LICENSE_CODE?.replace(/[^A-Za-z0-9-]/g, "");

/** The document around every page. The language has to be right in the HTML itself, so each part of the app has its own root layout, and all of them are this. */
export function Root({ lang = "fa", children }: { lang?: Lang; children: React.ReactNode }) {
  return (
    <html lang={lang} dir={lang === "fa" ? "rtl" : "ltr"} className={fontClass} suppressHydrationWarning>
      <head>
        {licensed && <style dangerouslySetInnerHTML={{ __html: `/*! The fonts on this site are used under licence: ${licenceCode} */` }} />}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
      </head>
      <body>
        {children}
        <Steady />
      </body>
    </html>
  );
}
