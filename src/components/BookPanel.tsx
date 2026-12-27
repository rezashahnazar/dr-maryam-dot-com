"use client";

import { useState } from "react";
import type { OfficeId } from "@/content/practice";
import { problem } from "@/content/messages";
import { BookingForm, CallOffices, Received, type Days, type Done } from "./BookingForm";

export function BookPanel({ open, days, office, error, done: sent }: { open: boolean; days: Days; office: OfficeId; error: string; done: Done | null }) {
  const [done, setDone] = useState(sent);
  if (!open) return <CallOffices />;
  return done ? <Received done={done} /> : <BookingForm days={days} office={office} error={error ? problem(error) : ""} onDone={setDone} />;
}
