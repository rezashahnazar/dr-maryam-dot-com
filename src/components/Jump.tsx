"use client";

import { useEffect, useRef, useState } from "react";

/** The kinds of treatment over the price list. They stay in view while the list passes under them, and say which one it is at. */
export function Jump({ items, label }: { items: readonly { id: string; name: string }[]; label: string }) {
  const bar = useRef<HTMLElement>(null), [at, setAt] = useState(items[0]?.id), held = useRef(0);
  useEffect(() => {
    let queued = 0;
    const look = () => {
      queued = 0;
      // While the page is on its way to a pressed one, the ones it passes are not lit.
      if (performance.now() < held.current) return;
      const line = (bar.current?.getBoundingClientRect().bottom ?? 0) + 24, end = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
      let now = items[0]?.id;
      for (const x of items) { const top = document.getElementById(x.id)?.getBoundingClientRect().top ?? Infinity; if (top <= line || (end && top < innerHeight)) now = x.id; }
      setAt(now);
    };
    const ask = () => { if (!queued) queued = requestAnimationFrame(look); }, done = () => { held.current = 0; ask(); };
    look();
    addEventListener("scroll", ask, { passive: true }); addEventListener("scrollend", done);
    return () => { removeEventListener("scroll", ask); removeEventListener("scrollend", done); cancelAnimationFrame(queued); };
  }, [items]);
  useEffect(() => {
    const b = bar.current, a = b?.querySelector<HTMLElement>("[aria-current]");
    if (b && a && b.scrollWidth > b.clientWidth) b.scrollBy({ left: a.getBoundingClientRect().left + a.offsetWidth / 2 - b.getBoundingClientRect().left - b.clientWidth / 2, behavior: "smooth" });
  }, [at]);
  return (
    <nav className="jump" aria-label={label} ref={bar}>
      {items.map((x) => <a key={x.id} href={`#${x.id}`} aria-current={x.id === at ? "true" : undefined} onClick={() => { held.current = performance.now() + 1500; setAt(x.id); }}>{x.name}</a>)}
    </nav>
  );
}
