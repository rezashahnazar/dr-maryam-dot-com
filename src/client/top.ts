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
