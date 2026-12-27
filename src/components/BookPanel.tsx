"use client";

import { useState } from "react";
import type { OfficeId } from "@/content/practice";
import { problem } from "@/content/messages";
import { BookingForm, CallOffices, Received, type Done, type Offered } from "./BookingForm";

export function BookPanel({ open, offers, office, error, done: sent }: { open: boolean; offers: Offered; office: OfficeId; error: string; done: Done | null }) {
  const [done, setDone] = useState(sent);
  if (!open) return <CallOffices />;
  return done ? <Received done={done} /> : <BookingForm offers={offers} office={office} error={error ? problem(error) : ""} onDone={setDone} />;
}
