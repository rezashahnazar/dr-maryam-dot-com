"use client";

import { useActionState } from "react";
import { useForm } from "@/client/form";
import { trouble } from "@/content/trouble";
import { answer } from "./actions";

const send: typeof answer = (before, f) => answer(before, f).catch(() => ({ error: trouble[navigator.onLine ? "slow" : "offline"] }));

export function Before({ token, questions }: { token: string; questions: [string, string][] }) {
  const [state, run, busy] = useActionState(send, {}), form = useForm(state, run);
  if (state.ok) return <div className="result" role="status"><h3>ثبت شد.</h3><p>پزشک پیش از ویزیت آن را می‌خواند.</p></div>;
  return (
    <form {...form} className="asks before">
      <input type="hidden" name="token" value={token} />
      {questions.map(([k, q]) => (
        <fieldset key={k}><legend>{q}</legend>{([["yes", "بله"], ["no", "خیر"]] as const).map(([v, name]) => <label key={v}><input type="radio" name={k} value={v} required /><span>{name}</span></label>)}</fieldset>
      ))}
      <label><span>اگر به پرسشی «بله» گفته‌اید یا نکته‌ی دیگری هست، توضیح بدهید</span><textarea name="note" rows={3} maxLength={600} /></label>
      {state.error && <p className="err" role="alert">{state.error}</p>}
      <button className="btn" type="submit" disabled={busy}>{busy ? "در حال ثبت…" : "ثبت"}</button>
    </form>
  );
}
