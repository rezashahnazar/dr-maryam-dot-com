"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { isMissing, loadAgain } from "./again";

/** By itself a few times, each later than the last, and at once when the internet is back. After that only by hand. */
const PAUSES = [6_000, 20_000, 60_000];
/** Outside the screen, because every try that fails draws a new one. Forgotten after some quiet minutes. */
const tried = { n: 0, at: 0 };
/** For a page that could not be read. Trying again asks the clinic again, not only this screen. */
export function useRetry(error: Error, reset: () => void) {
  const router = useRouter(), [busy, go] = useTransition(), [slow, setSlow] = useState(false);
  const again = () => go(() => { router.refresh(); reset(); });
  const now = useRef(again);
  now.current = again;
  useEffect(() => {
    // Not trouble at all: a new version came while this page was open.
    if (isMissing(error)) void loadAgain();
    if (Date.now() - tried.at > 5 * 60_000) tried.n = 0;
    tried.at = Date.now();
    const back = () => now.current(), n = tried.n++, clock = n < PAUSES.length ? setTimeout(back, PAUSES[n]) : undefined;
    addEventListener("online", back);
    return () => { clearTimeout(clock); removeEventListener("online", back); };
  }, [error]);
  // A try that hangs gives the button back.
  useEffect(() => { setSlow(false); if (!busy) return; const t = setTimeout(() => setSlow(true), 12_000); return () => clearTimeout(t); }, [busy]);
  return { again, busy: busy && !slow };
}
