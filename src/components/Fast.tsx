"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { fastLinks, fetchWhole } from "@/client/fast";

const PAGE = /^\/(?:$|book$|prices$|before-after$|privacy$|(?:treatments|offices|read)(?:\/[^/]+)?$)/;
/** The public pages are ready-made files, so each is fetched as soon as its link comes into view and opens without a wait. */
export function Fast() {
  const router = useRouter();
  useEffect(() => {
    const got = new Set<string>(), ready = (href: string) => { if (!got.has(href)) { got.add(href); fetchWhole(router, href, () => got.delete(href)); } };
    const stop = fastLinks({ inside: (u) => PAGE.test(u.pathname), ready, go: (href) => router.push(href) });
    const thrifty = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (thrifty?.saveData || /2g/.test(thrifty?.effectiveType ?? "")) return stop;
    const seen = new IntersectionObserver((list) => { for (const x of list) if (x.isIntersecting) { seen.unobserve(x.target); const u = new URL((x.target as HTMLAnchorElement).href); if (u.origin === location.origin && PAGE.test(u.pathname) && u.pathname !== location.pathname) ready(u.pathname + u.search); } }, { rootMargin: "120px" });
    const look = () => { for (const a of document.querySelectorAll('a[href^="/"]')) seen.observe(a); };
    const t = setTimeout(look, 1200), again = new MutationObserver(() => look());
    again.observe(document.body, { childList: true, subtree: true });
    return () => { stop(); clearTimeout(t); seen.disconnect(); again.disconnect(); };
  }, [router]);
  return null;
}
