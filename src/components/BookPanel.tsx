"use client";

import { useState } from "react";
import type { Lang } from "@/content/lang";
import type { OfficeId } from "@/content/practice";
import { problem } from "@/content/messages";
import { BookingForm, CallOffices, Received, type Done, type Offered } from "./BookingForm";

export function BookPanel({ lang, open, offers, office, error, done: sent, pair }: { lang: Lang; open: boolean; pair?: boolean; offers: Offered; office: OfficeId; error: string; done: Done | null }) {
  const [done, setDone] = useState(sent);
  if (!open) return <CallOffices lang={lang} />;
  return done ? <Received lang={lang} done={done} /> : <BookingForm lang={lang} pair={pair} offers={offers} office={office} error={error ? problem(error, lang) : ""} onDone={setDone} />;
}
