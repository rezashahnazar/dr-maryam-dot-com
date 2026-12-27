"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** New requests show up without anyone reloading the page. */
export function Refresh() {
  const router = useRouter();
  useEffect(() => {
    const again = () => { if (!document.hidden) router.refresh(); };
    const timer = setInterval(again, 60_000);
    document.addEventListener("visibilitychange", again);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", again);
    };
  }, [router]);
  return null;
}
