import type { MetadataRoute } from "next";
import { ORIGIN } from "@/lib/site";

/** Crawlers of search engines and of the assistants people ask instead of searching. They need no permission; naming them says it plainly. */
const WELCOME = ["Googlebot", "Google-Extended", "Bingbot", "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User", "Applebot", "Applebot-Extended", "Amazonbot", "meta-externalagent", "DuckAssistBot", "MistralAI-User", "CCBot"];

/**
 * Every page is open to all of them. The addresses that belong to one person are not listed here on purpose: they answer
 * with "noindex" (next.config.ts), and a crawler that is told not to open an address never gets to read that.
 */
export default function robots(): MetadataRoute.Robots {
  const rule = { allow: "/", disallow: "/api/" };
  return { rules: [{ userAgent: "*", ...rule }, { userAgent: WELCOME, ...rule }], sitemap: `${ORIGIN}/sitemap.xml` };
}
