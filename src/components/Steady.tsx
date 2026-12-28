"use client";

import { useEffect } from "react";
import { isMissing, limitActions, loadAgain } from "@/client/again";
import { rememberTyped } from "@/client/typed";

/** On every page: nothing asked waits forever, a new version is taken without a word lost, and typed words come back. */
export function Steady() {
  useEffect(() => {
    const free = limitActions(), forget = rememberTyped((href) => location.replace(href), (words) => window.dispatchEvent(new CustomEvent("clinic:said", { detail: words })));
    // A script or a style of this page that is gone. It is heard on the way down, because it does not come up.
    const lost = (e: Event) => { const t = e.target; if ((t instanceof HTMLScriptElement && t.src.includes("/_next/static/")) || (t instanceof HTMLLinkElement && t.rel === "stylesheet" && t.href.includes("/_next/static/"))) void loadAgain(); };
    const left = (e: PromiseRejectionEvent) => { if (isMissing(e.reason)) void loadAgain(); };
    addEventListener("error", lost, true); addEventListener("unhandledrejection", left);
    return () => { free(); forget(); removeEventListener("error", lost, true); removeEventListener("unhandledrejection", left); };
  }, []);
  return null;
}
