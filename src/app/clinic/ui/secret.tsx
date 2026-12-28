"use client";

import { useState } from "react";

/** One field for a new password, which can be shown, instead of writing it twice. */
export function NewPassword({ label = "رمز، دست‌کم ۱۰ حرف یا عدد", min }: { label?: string; min: number }) {
  const [on, set] = useState(false);
  return (
    <label className="f secret"><span>{label}</span>
      <span><input name="password" type={on ? "text" : "password"} dir="ltr" required minLength={min} autoComplete="new-password" autoCapitalize="none" spellCheck={false} />
        <button type="button" className="text" aria-pressed={on} onClick={() => set(!on)}>{on ? "پنهان" : "دیدن"}</button></span>
    </label>
  );
}
