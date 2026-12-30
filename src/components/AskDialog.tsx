"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { SheetFrame } from "@/client/sheet-frame";
import { useSheet } from "@/client/sheet";
import type { Lang } from "@/content/lang";
import { words } from "@/content/words";
import { Concierge, remember } from "./Concierge";

/** The field on the opening page, on every other page. There it is a sheet, and it starts from the treatment being read. */
export function AskDialog({ lang, prices }: { lang: Lang; prices: boolean }) {
  const sheet = useSheet(), { show } = sheet, path = usePathname(), about = /\/treatments\/([a-z0-9-]+)$/.exec(path)?.[1], [n, setN] = useState(0);
  useEffect(() => { if (about) remember(about); }, [about]);
  useEffect(() => {
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !(e.target as Element).closest?.("a[data-ask]")) return;
      e.preventDefault();
      const here = document.querySelector<HTMLElement>("#ask input");
      if (here) { document.getElementById("ask")!.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); return here.focus({ preventScroll: true }); }
      setN((x) => x + 1); show();
    };
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, [show]);
  return <SheetFrame sheet={sheet} className="ask-sheet" title={words[lang].ask.title} close={words[lang].form.close}><Concierge key={n} lang={lang} about={about} prices={prices} sheet /></SheetFrame>;
}
