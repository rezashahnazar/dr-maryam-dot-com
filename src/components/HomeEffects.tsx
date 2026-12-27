"use client";

import { useEffect, useRef } from "react";
import { useMoving } from "@/client/motion";
import { Liquid } from "@/client/liquid.js";

type Water = ReturnType<typeof Liquid>;

/** The home page's one living photograph. */
export function HomeEffects() {
  const moving = useMoving();
  const water = useRef<Water | null>(null);

  useEffect(() => {
    const host = document.querySelector<HTMLElement>(".hero-media")!;
    const hero = Liquid(host.querySelector("img")!, {
      host,
      spec: () => ({ discs: [[366, 508, 268], [615, 505, 271]], k: 0.67, drops: [[488, 573], [707, 583], [722, 645], [430, 430]] }),
    });
    water.current = hero;
    const seen = new IntersectionObserver(([e]) => hero?.see(e!.isIntersecting));
    seen.observe(host);
    return () => {
      seen.disconnect();
      hero?.destroy();
      water.current = null;
    };
  }, []);

  useEffect(() => {
    water.current?.play(moving);
  }, [moving]);

  return null;
}
