import localFont from "next/font/local";

// Built only when scripts/licensed-font.mjs fetched the file and a licence code is set.
// One unmodified variable file for the whole site.
const family = localFont({
  src: "../assets/fonts/licensed/main.woff2", weight: "100 1000", display: "swap", variable: "--font-licensed", adjustFontFallback: false,
});

export const fontClass = `${family.variable} font-licensed`;
export const licensed = true;
