"use client";

import { useEffect, useRef } from "react";
import { useMoving } from "@/client/motion";
import { Liquid } from "@/client/liquid.js";
import type { Lang } from "@/content/lang";
import { words } from "@/content/words";
import { today, weekdayOf } from "@/lib/days";

type Water = ReturnType<typeof Liquid>;

/* Positions are in the photograph's own pixels: the two gel discs, where drops ripple, and where the loose drop rests. */
const WIDE = { discs: [[546, 688, 397], [915, 683, 401]], k: 0.99, drops: [[727, 784], [1051, 799], [1073, 890], [641, 572]], lens: [1268, 1005, 116] };
const TALL = { discs: [[366, 508, 268], [615, 505, 271]], k: 0.67, drops: [[488, 573], [707, 583], [722, 645], [430, 430]], lens: [838, 752, 74] };

/** The home page's one living photograph, and today's place in the week. */
export function HomeEffects({ lang }: { lang: Lang }) {
  const moving = useMoving();
  const water = useRef<Water | null>(null);

  useEffect(() => {
    document.querySelector(`.week li[data-day="${weekdayOf(today())}"]`)?.classList.add("today");
    // The strip shows the usual week. A holiday in the coming seven days is marked on it.
    const quiet = setTimeout(() => void fetch("/api/times").then((r) => r.json()).then(({ closed }: { closed: { day: string; office: string | null }[] }) => {
      for (const c of closed) {
        const li = document.querySelector<HTMLElement>(`.week li[data-day="${weekdayOf(c.day)}"][data-office]`), b = li?.querySelector("b");
        if (li && b && (!c.office || c.office === li.dataset.office)) { li.classList.add("shut"); b.textContent = words[lang].closed; }
      }
    }).catch(() => {}), 1200);

    const img = document.querySelector<HTMLImageElement>(".hero .photo img")!;
    const host = img.closest<HTMLElement>(".hero")!;
    // On a wide screen the week lies over the foot of the photograph.
    const over = () => { const w = host.querySelector(".week")?.getBoundingClientRect(); return w ? img.getBoundingClientRect().bottom - w.top : 0; };
    const hero = Liquid(img, { host, over, mirrored: lang === "en", spec: () => (img.naturalWidth > img.naturalHeight ? WIDE : TALL) });
    water.current = hero;
    const seen = new IntersectionObserver(([e]) => hero?.see(e!.isIntersecting));
    seen.observe(host);
    return () => {
      clearTimeout(quiet);
      seen.disconnect();
      hero?.destroy();
      water.current = null;
    };
  }, [lang]);

  useEffect(() => {
    water.current?.play(moving);
  }, [moving]);

  return null;
}
