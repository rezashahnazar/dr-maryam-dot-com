"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect } from "react";

/** One screen that could not be read leaves the rest of the app standing, and tries again by itself when the internet is back. */
export default function Broken({ reset }: { error: Error; reset: () => void }) {
  const router = useRouter(), again = () => startTransition(() => { router.refresh(); reset(); });
  useEffect(() => { addEventListener("online", again); return () => removeEventListener("online", again); });
  return (
    <section className="panel broken" role="alert">
      <h1>این بخش باز نشد</h1>
      <p className="hint">یا اینترنت قطع شده، یا سرور جواب نداد. چیزی از اطلاعات مطب کم نشده است.</p>
      <div className="acts"><button type="button" className="btn" onClick={again}>دوباره</button><a className="btn ghost" href="/clinic/offline">کار بدون اینترنت</a></div>
    </section>
  );
}
