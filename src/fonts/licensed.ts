import localFont from "next/font/local";

// Built only when scripts/licensed-font.mjs fetched the file and a licence code is set.
// One unmodified file, used as two faces. size-adjust keeps each as tall and as wide as the
// open font it replaces, so the layout does not move.
const licensedDisplay = localFont({
  src: "../assets/fonts/licensed/main.woff2", weight: "100 950", display: "swap", variable: "--font-licensed-display", adjustFontFallback: false,
  declarations: [{ prop: "size-adjust", value: "76%" }],
});
const licensedText = localFont({
  src: "../assets/fonts/licensed/main.woff2", weight: "100 950", display: "swap", variable: "--font-licensed-text", adjustFontFallback: false,
  declarations: [{ prop: "size-adjust", value: "97%" }],
});

export const fontClass = `${licensedDisplay.variable} ${licensedText.variable} font-licensed`;
export const licensed = true;
