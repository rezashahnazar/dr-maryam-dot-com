"use client";

import { useRetry } from "@/client/retry";
import type { Trouble } from "@/components/Sorry";

/** One screen that could not be read leaves the rest of the app standing, and tries again by itself: soon, and when the internet is back. */
export default function Broken({ error, reset }: Trouble) {
  const { again, busy } = useRetry(error, reset);
  return (
    <section className="panel broken" role="alert">
      <h1>این بخش باز نشد</h1>
      <p className="hint">چیزی از اطلاعات مطب کم نشده است. دوباره امتحان کنید.</p>
      <div className="acts"><button type="button" className="btn" onClick={again} disabled={busy}>{busy ? "در حال باز کردن…" : "امتحان دوباره"}</button><a className="btn ghost" href="/clinic/offline">کار بدون اینترنت</a></div>
    </section>
  );
}
