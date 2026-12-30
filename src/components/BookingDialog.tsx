"use client";

import { useCallback, useEffect, useState } from "react";
import { SheetFrame } from "@/client/sheet-frame";
import { useSheet } from "@/client/sheet";
import { forgetTimes, liveTimes } from "@/client/times";
import type { Lang } from "@/content/lang";
import { officeIds, isOfficeId, type OfficeId } from "@/content/practice";
import { words } from "@/content/words";
import { DAYS_OFFERED, nextDays } from "@/lib/days";
import { BookingForm, CallOffices, Received, type Done, type Offered } from "./BookingForm";

/** If the free times cannot be read, people can still ask for a day. */
const plain = () => Object.fromEntries(officeIds.map((id) => [id, nextDays(id, DAYS_OFFERED).map((day) => ({ day, times: null }))])) as Offered;
const linkOf = (e: Event) => (e.target as Element).closest?.<HTMLAnchorElement>("a[data-book]") ?? null;

/**
 * Every "book" link on the site points to /book. With scripts running, it opens this sheet instead, so the page underneath
 * stays where it was. The free times are asked for when a hand comes near the link, so they are usually here by the press.
 */
export function BookingDialog({ lang, open: accepting, pair }: { lang: Lang; open: boolean; pair?: boolean }) {
  const sheet = useSheet(), { show } = sheet, w = words[lang];
  const [visit, setVisit] = useState<{ n: number; office: OfficeId; day?: string; clock?: string; offers: Offered | null } | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const ahead = useCallback((): Promise<Offered> => liveTimes().then((x) => x?.offers ?? plain()), []);

  useEffect(() => {
    const near = (e: Event) => { if (accepting && linkOf(e)) void ahead(); };
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = linkOf(e);
      if (!link) return;
      e.preventDefault();
      const wanted = link.dataset.book, { day, clock } = link.dataset;
      setDone(null);
      setVisit((v) => ({ n: (v?.n ?? 0) + 1, office: isOfficeId(wanted) ? wanted : (v?.office ?? "karaj"), day, clock, offers: null }));
      if (accepting) void ahead().then((offers) => setVisit((v) => (v ? { ...v, offers } : v)));
      show();
    };
    const quiet = { passive: true } as const;
    document.addEventListener("pointerover", near, quiet); document.addEventListener("pointerdown", near, quiet); document.addEventListener("click", click);
    return () => { document.removeEventListener("pointerover", near); document.removeEventListener("pointerdown", near); document.removeEventListener("click", click); };
  }, [accepting, ahead, show]);

  return (
    <SheetFrame sheet={sheet} title={w.book} close={w.form.close}>
      {!accepting ? (
        <CallOffices lang={lang} />
      ) : done ? (
        <Received lang={lang} done={done} onClose={sheet.close} />
      ) : visit?.offers ? (
        <BookingForm lang={lang} pair={pair} key={visit.n} offers={visit.offers} office={visit.office} day={visit.day} clock={visit.clock} onDone={(d) => { forgetTimes(); setDone(d); }} />
      ) : <p className="note" role="status">{w.form.reading}</p>}
    </SheetFrame>
  );
}
