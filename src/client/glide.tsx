"use client";

import { useEffect } from "react";

/**
 * In a list marked `data-glide`, a row that finds itself in another place travels there, and a new one arrives. Someone
 * who marks a visit as done sees where it went. It watches the page itself, so any list can have it by one word.
 */
export function Glides() {
  useEffect(() => {
    const calm = matchMedia("(prefers-reduced-motion: reduce)"), places = new WeakMap<HTMLElement, Map<Element, number>>();
    const read = (list: HTMLElement) => new Map([...list.children].map((x) => [x, (x as HTMLElement).offsetTop]));
    const keep = () => { for (const l of document.querySelectorAll<HTMLElement>("[data-glide]")) places.set(l, read(l)); };
    keep();
    const seen = new MutationObserver((all) => {
      const lists = new Set<HTMLElement>();
      for (const m of all) { const l = (m.target as Element).closest?.<HTMLElement>("[data-glide]"); if (l) lists.add(l); }
      for (const l of lists) {
        const was = places.get(l), now = read(l);
        // A list that has just come with its page has nothing to travel from.
        if (was?.size && !calm.matches && !document.hidden) for (const [x, y] of now) {
          const from = was.get(x);
          if (from === undefined) x.animate([{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(.23,1,.32,1)" });
          else if (Math.abs(from - y) > 1) x.animate([{ transform: `translateY(${from - y}px)` }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(.32,.72,0,1)" });
        }
      }
      keep();
    });
    seen.observe(document.body, { childList: true, subtree: true });
    const wide = new ResizeObserver(keep);
    wide.observe(document.body);
    return () => { seen.disconnect(); wide.disconnect(); };
  }, []);
  return null;
}
