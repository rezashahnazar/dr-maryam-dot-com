import { existsSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";

const preview = process.env.VERCEL_ENV === "preview";
const dev = process.env.NODE_ENV === "development";
const demo = process.env.CLINIC_DEMO === "1" || (preview && process.env.VERCEL_GIT_COMMIT_REF === "demo");

// scripts/licensed-font.mjs puts the file there before the build.
const licensed =
  Boolean(process.env.FONT_LICENSE_CODE?.trim()) && existsSync(join(process.cwd(), "src/assets/fonts/licensed/main.woff2"));

const csp = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}${preview ? " https://vercel.live" : ""}`,
  "font-src 'self'",
  `connect-src 'self'${dev ? " ws:" : ""}${preview ? " https://vercel.live wss://ws-us3.pusher.com" : ""}`,
  `frame-src 'self'${preview ? " https://vercel.live" : ""}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

/** The box reader in the clinic app is WebAssembly. No public page may run any. */
const clinicCsp = csp.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'");

/** Addresses that belong to one person. */
const secret = [
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Cache-Control", value: "private, no-store" },
  { key: "Referrer-Policy", value: "no-referrer" },
];

const DAY = [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }];

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
  // Several root layouts, one for each language and part, leave no single one to hold a 404 for unknown addresses.
  experimental: { serverActions: { bodySizeLimit: "1mb" }, globalNotFound: true },
  // The embedded database is only for the demo and the tests.
  ...(demo
    ? { outputFileTracingIncludes: { "/*": ["./migrations/*.sql", "./src/assets/demo/*.jpg", "./node_modules/@electric-sql/pglite/dist/*.{wasm,data,js}"] } }
    : { outputFileTracingIncludes: { "/clinic/settings": ["./src/assets/exam/*.jpg"] }, outputFileTracingExcludes: { "/*": ["./node_modules/@electric-sql/**", "./node_modules/.pnpm/@electric-sql*/**", "./src/assets/demo/**"] } }),
  turbopack: { resolveAlias: { "site-fonts": licensed ? "./src/fonts/licensed.ts" : "./src/fonts/open.ts" } },
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
      ],
    },
    // Only her own domain may appear in search, never a *.vercel.app copy of it.
    {
      source: "/(.*)",
      has: [{ type: "host", value: "(?<vercel>.*)\\.vercel\\.app" }],
      headers: [{ key: "X-Robots-Tag", value: "noindex" }],
    },
    { source: "/clinic/:path*", headers: [{ key: "Content-Security-Policy", value: clinicCsp }] },
    // The offline worker looks after /clinic itself, one level above its own file.
    { source: "/clinic/sw.js", headers: [{ key: "Service-Worker-Allowed", value: "/clinic" }] },
    { source: "/me/sw.js", headers: [{ key: "Service-Worker-Allowed", value: "/me" }] },
    {
      source: "/:private(clinic|me|my|c|g|n|f|with|follow|how|visit|sooner|paper)/:path*",
      headers: secret,
    },
    { source: "/en/:private(visit|sooner)/:path*", headers: secret },
    // Asking for a gift is a page for everyone; a gift itself is one person's.
    { source: "/gift/:key([a-z0-9]+)", headers: secret },
    // Doors for programs and for the staff's own agents. They keep their own rules for how long an answer may be held.
    { source: "/:door(oauth|api|mcp)/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
    // Pictures for shared links and the site's signs keep their address when they are made again, so a day is long enough.
    { source: "/og/:path*", headers: DAY },
    { source: "/:sign(og\\.jpg|og-en\\.jpg|favicon\\.ico|icon\\.svg|icon-192\\.png|icon-512\\.png|icon-maskable\\.png|apple-icon\\.png)", headers: DAY },
  ],
  // The key file of IndexNow stands at the site's own address, under the key's name.
  rewrites: async () => { const key = process.env.INDEXNOW_KEY?.trim() ?? ""; return /^[A-Za-z0-9-]{8,128}$/.test(key) ? [{ source: `/${key}.txt`, destination: "/api/indexnow" }] : []; },
  // Addresses from the earlier sites.
  redirects: async () => [
    // An office computer serves the clinic app only.
    ...(process.env.CLINIC_HUB === "1" ? ["/", "/book", "/prices", "/treatments/:path*", "/offices/:path*", "/en/:path*", "/ask/:path*", "/gift/:path*", "/with/:path*", "/f/:path*", "/follow/:path*"].map((source) => ({ source, destination: "/clinic", permanent: false })) : []),
    { source: "/desk/:path*", destination: "/clinic", permanent: false },
    { source: "/gallery", destination: "/treatments", permanent: true },
    { source: "/auth/:path*", destination: "/book", permanent: false },
    { source: "/dashboard/:path*", destination: "/book", permanent: false },
    { source: "/admin/:path*", destination: "/clinic", permanent: false },
  ],
};

export default config;
