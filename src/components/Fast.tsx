"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useCount } from "@/client/count";
import { fastLinks, fetchWhole } from "@/client/fast";
import { glide, useTop } from "@/client/top";
import type { Lang } from "@/content/lang";

/** Only pages of the same language: the other one is another document, and is loaded as one. */
const PAGE: Record<Lang, RegExp> = {
  fa: /^\/(?:$|book$|prices$|before-after$|privacy$|(?:treatments|offices|read)(?:\/[^/]+)?$)/,
  en: /^\/en(?:$|\/(?:book$|prices$|privacy$|(?:treatments|offices)(?:\/[^/]+)?$))/,
};
/** The public pages are ready-made files, so each is fetched as soon as its link comes into view and opens without a wait. */
export function Fast({ lang }: { lang: Lang }) {
  const router = useRouter(), top = useTop();
  useEffect(glide, []);
  useCount();
  useEffect(() => {
    const page = PAGE[lang], got = new Set<string>(), ready = (href: string) => { if (!got.has(href)) { got.add(href); fetchWhole(router, href, () => got.delete(href)); } };
    const stop = fastLinks({ inside: (u) => page.test(u.pathname), ready, go: (href) => { top(); router.push(href); } });
    const thrifty = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (thrifty?.saveData || /2g/.test(thrifty?.effectiveType ?? "")) return stop;
    const seen = new IntersectionObserver((list) => { for (const x of list) if (x.isIntersecting) { seen.unobserve(x.target); const u = new URL((x.target as HTMLAnchorElement).href); if (u.origin === location.origin && page.test(u.pathname) && u.pathname !== location.pathname) ready(u.pathname + u.search); } }, { rootMargin: "120px" });
    const look = () => { for (const a of document.querySelectorAll('a[href^="/"]')) seen.observe(a); };
    const t = setTimeout(look, 1200), again = new MutationObserver(() => look());
    again.observe(document.body, { childList: true, subtree: true });
    return () => { stop(); clearTimeout(t); seen.disconnect(); again.disconnect(); };
  }, [router, lang, top]);
  return null;
}
