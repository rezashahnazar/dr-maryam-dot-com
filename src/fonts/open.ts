import localFont from "next/font/local";

// The open (OFL) fallback. next.config.ts swaps this module for ./licensed.ts when the build has the licensed file.
const estedadArabic = localFont({
  src: "../assets/fonts/estedad-arabic-wght-normal.woff2", weight: "100 900", display: "swap", variable: "--font-estedad-arabic", adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0600-06FF, U+0750-077F, U+0870-08FF, U+200C-200F, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FEFC" }],
});
const estedadLatin = localFont({
  src: "../assets/fonts/estedad-latin-wght-normal.woff2", weight: "100 900", display: "swap", variable: "--font-estedad-latin", adjustFontFallback: false, preload: false,
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF, U+2000-206F" }],
});

export const fontClass = [estedadArabic, estedadLatin].map((f) => f.variable).join(" ");
export const licensed = false;
