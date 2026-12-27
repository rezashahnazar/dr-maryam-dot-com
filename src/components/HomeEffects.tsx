"use client";

import { useEffect, useRef } from "react";
import { officeIds } from "@/content/practice";
import { longDay, nextDays, today, weekdayOf } from "@/lib/days";
import { useMoving } from "@/client/motion";
import { Liquid } from "@/client/liquid.js";

type Water = ReturnType<typeof Liquid>;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** The movement of the home page: the opening, what scrolling does, and the two living photographs. */
export function HomeEffects() {
  const moving = useMoving();
  const water = useRef<Water[]>([]);

  useEffect(() => {
    const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
    const root = document.documentElement;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const stacked = matchMedia("(max-width:760px),(orientation:portrait)");

    /* next working day at each office, and today in the week strip */
    for (const id of officeIds) {
      // Only while requests can be made online: the first day one can be made for.
      const el = $(`[data-next="${id}"]`), day = nextDays(id, 1)[0], label = el?.previousElementSibling as HTMLElement | null;
      if (el && day && label?.dataset.nextLabel) {
        label.textContent = label.dataset.nextLabel;
        el.textContent = longDay(day);
      }
    }
    $(`#week [data-day="${weekdayOf(today())}"]`)?.classList.add("today");

    /* opening */
    let frameId = 0;
    const start = () => { frameId = requestAnimationFrame(() => root.classList.add("ready")); };
    const heroImg = $<HTMLImageElement>(".hero-media img")!;
    let started = false;
    const once = () => { if (!started) { started = true; start(); } };
    void Promise.all([document.fonts?.ready, heroImg.decode().catch(() => {})]).then(once);
    const fallback = setTimeout(once, 1400);

    /* one scroll loop */
    const bar = $("#bar")!, media = $("#heroMedia")!, copy = $("#heroCopy")!, shade = $("#heroShade")!;
    const statement = $(".statement h2")!, words = Array.from(statement.querySelectorAll<HTMLElement>(".w"));
    const offices = $("#offices")!, obg = $("#obg")!, photo = $("#stPhoto")!;
    let queued = 0;
    const frame = () => {
      queued = 0;
      const vh = innerHeight;
      bar.classList.toggle("solid", scrollY > vh * 0.6);
      const edge = offices.getBoundingClientRect();
      bar.classList.toggle("dark", edge.top < 40 && edge.bottom > 60);
      if (calm.matches) { words.forEach((w) => (w.style.opacity = "1")); return; }

      const p = clamp(scrollY / vh);
      media.style.transform = `translate3d(0,${p * 3}%,0) scale(${1 + p * 0.08})`;
      shade.style.opacity = String(p * 0.34);
      if (!stacked.matches) {
        copy.style.transform = `translate3d(0,${p * -60}px,0)`;
        copy.style.opacity = String(1 - clamp((p - 0.15) * 1.8));
      } else { copy.style.transform = ""; copy.style.opacity = ""; }

      const s = statement.getBoundingClientRect();
      const sp = clamp((vh * 0.96 - s.top) / (vh * 0.44));
      words.forEach((w, i) => (w.style.opacity = String(0.13 + 0.87 * clamp(sp * words.length - i))));

      const o = offices.getBoundingClientRect();
      const k = 1 - clamp((vh - o.top) / (vh * 0.75));
      obg.style.clipPath = `inset(${k * 4}% ${k * 5}% 0 ${k * 5}% round ${k * 28}px)`;
      (obg.firstElementChild as HTMLElement).style.transform = `scale(${1 + k * 0.14})`;

      const r = photo.getBoundingClientRect();
      (photo.firstElementChild as HTMLElement).style.transform = `translate3d(0,${(clamp((vh - r.top) / (vh + r.height)) - 0.5) * -12}%,0) scale(1.16)`;
      if (r.top < vh * 0.86) photo.classList.add("seen");
    };
    const ask = () => { if (!queued) queued = requestAnimationFrame(frame); };
    addEventListener("scroll", ask, { passive: true });
    addEventListener("resize", ask);
    frame();

    /* the two living photographs */
    const hero = Liquid(heroImg, {
      host: $(".hero")!,
      spec: (src) => src.includes("hero-tall")
        ? { discs: [[366, 508, 268], [615, 505, 271]], k: 0.67, drops: [[488, 573], [707, 583], [722, 645], [430, 430]] }
        : { discs: [[545, 690, 397], [917, 684, 401]], k: 1, drops: [[725, 782], [1052, 800], [1076, 885], [640, 560]] },
    });
    const dark = Liquid($<HTMLImageElement>(".o-bg img")!, { flow: 95, spec: () => ({ k: 1 }) });
    water.current = [hero, dark];
    const heroSeen = () => hero?.see(scrollY < innerHeight * 0.98);
    addEventListener("scroll", heroSeen, { passive: true });
    heroSeen();
    const officesSeen = new IntersectionObserver(([e]) => dark?.see(e!.isIntersecting));
    officesSeen.observe(offices);

    return () => {
      removeEventListener("scroll", ask);
      removeEventListener("resize", ask);
      removeEventListener("scroll", heroSeen);
      officesSeen.disconnect();
      cancelAnimationFrame(queued);
      cancelAnimationFrame(frameId);
      clearTimeout(fallback);
      hero?.destroy();
      dark?.destroy();
      water.current = [];
    };
  }, []);

  useEffect(() => {
    water.current.forEach((w) => w?.play(moving));
  }, [moving]);

  return null;
}
