"use client";

import { usePathname } from "next/navigation";
import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * A page opened by a link starts at its top, or at the part the link names. The framework leaves the page where it was when
 * the new one begins with a bar that stays in view, which every page here does. Going back is not a link, so it still
 * returns to where someone was. Call what this gives right before opening a link.
 */
export function useTop() {
  const path = usePathname(), fresh = useRef(false);
  useLayoutEffect(() => {
    if (!fresh.current) return;
    fresh.current = false;
    const part = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (part) part.scrollIntoView({ behavior: "instant" }); else scrollTo({ top: 0, behavior: "instant" });
  }, [path]);
  return useCallback(() => { fresh.current = true; }, []);
}

/**
 * A link to a part of this same page glides there. Nothing else does: with smooth scrolling on for the whole page, going
 * back would travel from the top down to where someone was.
 */
export function glide() {
  const root = document.documentElement, calm = matchMedia("(prefers-reduced-motion: reduce)");
  const press = (e: MouseEvent) => {
    const a = (e.target as Element).closest?.("a[href*='#']") as HTMLAnchorElement | null;
    if (!a || calm.matches || a.pathname !== location.pathname || a.origin !== location.origin) return;
    root.style.scrollBehavior = "smooth";
    setTimeout(() => { root.style.scrollBehavior = ""; }, 900);
  };
  document.addEventListener("click", press, true);
  return () => document.removeEventListener("click", press, true);
}
