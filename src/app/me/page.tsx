import { Drawn } from "@/client/drawn";
import { askCode, byCard } from "./actions";
import { ByCard, ByMobile } from "./enter";
import { Frame, Panel } from "./Panel";
import { mine } from "./session";

export default async function Me() {
  const m = await mine();
  if (m) return <Panel m={m} />;
  return <Frame><div className="gate"><Drawn size={64} /><h1>صفحه‌ی من</h1><p>نوبت، برنامه‌ی درمان و اعتبار باشگاه، یک‌جا.</p><ByMobile action={askCode} /><details><summary>با کارت باشگاه وارد می‌شوم</summary><ByCard action={byCard} /></details></div></Frame>;
}
