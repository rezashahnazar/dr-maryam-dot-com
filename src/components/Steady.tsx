"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { isMissing, limitActions, loadAgain } from "@/client/again";
import { bringTyped, hearTyped } from "@/client/typed";

const say = (words: string) => window.dispatchEvent(new CustomEvent("clinic:said", { detail: words }));

/** On every page: nothing asked waits forever, a new version is taken without a word lost, and typed words come back. */
export function Steady() {
  const path = usePathname();
  useEffect(() => {
    const free = limitActions(), deaf = hearTyped();
    // A script or a style of this page that is gone. It is heard on the way down, because it does not come up.
    const lost = (e: Event) => { const t = e.target; if ((t instanceof HTMLScriptElement && t.src.includes("/_next/static/")) || (t instanceof HTMLLinkElement && t.rel === "stylesheet" && t.href.includes("/_next/static/"))) void loadAgain(); };
    const left = (e: PromiseRejectionEvent) => { if (isMissing(e.reason)) void loadAgain(); };
    addEventListener("error", lost, true); addEventListener("unhandledrejection", left);
    return () => { free(); deaf(); removeEventListener("error", lost, true); removeEventListener("unhandledrejection", left); };
  }, []);
  // Someone who signs in again arrives without the document being loaded anew.
  useEffect(() => { bringTyped((href) => location.replace(href), say); }, [path]);
  return null;
}
