"use client";

import { useEffect, useState, type FormEvent } from "react";
import { device, keepPage, queue, type Kept } from "@/client/device";
import { lock, newPair, seal, WHOLE } from "@/client/vault";
import { reach, reachText, Unreached, whyNot } from "@/client/reach";
import { trouble } from "@/content/trouble";
import { faDigits, latinDigits, when } from "@/lib/days";
import type { Snapshot } from "@/lib/offline";

const fetchCopy = () => reach<Snapshot>("/clinic/offline/data", {}, { wait: 30_000 });

/** Keeps this device's sealed copy fresh while there is internet, and says when entries are waiting. */
export function Keeper() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const again = async () => {
      const k = await device.get().catch(() => null);
      if (!k) return;
      setN((await queue.all()).length);
      if (document.hidden || !navigator.onLine) return;
      const s = await fetchCopy().catch(() => null);
      // Someone else signed in here does not replace the copy of the person it was set up for.
      if (s && s.staff.id === k.staff) { await device.set({ ...k, copy: await seal(k.pair, s), at: Date.now() }); await keepPage().catch(() => {}); }
    };
    void again();
    const t = setInterval(() => void again(), 300_000);
    return () => clearInterval(t);
  }, []);
  return n ? <p className="notice top-note"><a href="/clinic/offline">{faDigits(n)} مورد از زمان قطعی اینترنت روی این دستگاه مانده. باز کردن و ارسال</a></p> : null;
}

export function DeviceSetup() {
  const [kept, setKept] = useState<Kept | null | undefined>(undefined), [error, setError] = useState(""), [busy, setBusy] = useState(false), [left, setLeft] = useState(0);
  useEffect(() => { void device.get().then(setKept, () => setKept(null)); void queue.all().then((q) => setLeft(q.length), () => {}); }, []);
  if (kept === undefined) return null;
  const start = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), pin = latinDigits(String(f.get("pin"))), again = latinDigits(String(f.get("again")));
    if (!/^\d{6,12}$/.test(pin)) return setError("رمز باید ۶ تا ۱۲ رقم باشد.");
    if (/^(\d)\1+$/.test(pin) || "01234567890".includes(pin) || "09876543210".includes(pin)) return setError("این رمز خیلی ساده است.");
    if (pin !== again) return setError("دو رمز یکی نیستند.");
    setBusy(true); setError("");
    try {
      const s = await fetchCopy(), pair = await newPair(pin);
      await keepPage();
      const k: Kept = { staff: s.staff.id, name: s.staff.name, pair, copy: await seal(pair, s), at: Date.now(), tries: 0 };
      await device.set(k);
      await navigator.storage?.persist?.().catch(() => false);
      setKept(k);
    } catch (x) {
      setError((x as Error).name === "Unreached" ? trouble[whyNot(x)] : (x as Error).name === "QuotaExceededError" ? "روی این دستگاه جا نیست. چند عکس یا برنامه را پاک کنید و دوباره بزنید." : "روی این دستگاه روشن نشد. در پنجره‌ی خصوصی کار نمی‌کند؛ در پنجره‌ی معمولی و با نسخه‌ی تازه‌ی مرورگر امتحان کنید.");
    } finally { setBusy(false); }
  };
  if (kept) return (
    <div className="stack">
      <p>روشن است، برای {kept.name}. آخرین نسخه: {when(new Date(kept.at))}.</p>
      <p className="hint">وقتی اینترنت قطع است، هر صفحه‌ای از برنامه را باز کنید همین فهرست می‌آید و با رمز این دستگاه باز می‌شود. نوبت، آمدن بیمار، پرداخت و یادداشت ثبت می‌شود و بعد از وصل شدن فرستاده می‌شود.</p>
      <div className="acts"><a className="btn ghost" href="/clinic/offline">دیدن حالت بدون اینترنت</a>
        <details className="more"><summary>خاموش کردن</summary><p>{left ? `${faDigits(left)} مورد ارسال‌نشده هم پاک می‌شود.` : "فهرست ذخیره‌شده روی این دستگاه پاک می‌شود."}</p><button className="btn danger small" type="button" onClick={async () => { await device.forget(); setKept(null); setLeft(0); }}>پاک شود</button></details></div>
    </div>
  );
  return (
    <form onSubmit={start} className="stack">
      <p className="hint">نام، شماره و ساعت نوبت‌های یک هفته، رمزشده روی همین دستگاه می‌ماند. یادداشت، درمان و عکس بیماران روی دستگاه ذخیره نمی‌شود.</p>
      <div className="cols"><label className="f"><span>رمز این دستگاه، ۶ تا ۱۲ رقم</span><input name="pin" type="password" inputMode="numeric" required autoComplete="new-password" dir="ltr" /></label><label className="f"><span>دوباره</span><input name="again" type="password" inputMode="numeric" required autoComplete="new-password" dir="ltr" /></label></div>
      <button className="btn" type="submit" disabled={busy}>{busy ? "در حال آماده کردن…" : "روشن کردن"}</button>
      <p className="err" role="alert">{error}</p>
    </form>
  );
}

export function BackupMake() {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [ok, setOk] = useState(false);
  const make = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), pass = String(f.get("pass"));
    if (pass.length < 14) return setError("عبارت باید دست‌کم ۱۴ حرف باشد. چند کلمه‌ی بی‌ربط کنار هم خوب است.");
    if (pass !== String(f.get("again"))) return setError("دو عبارت یکی نیستند.");
    setBusy(true); setError(""); setOk(false);
    try {
      const all = await reachText("/clinic/backup", { method: "POST" }, { wait: 280_000 });
      // A copy that was cut on the way must never look like a whole one.
      if (!all.endsWith(WHOLE)) throw new Unreached("slow");
      const file = new Blob([JSON.stringify(await lock(pass, all))], { type: "application/json" }), a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = `clinic-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      setOk(true);
    } catch (x) { const why = whyNot(x); setError(why === "refused" ? "نسخه آماده نشد. دوباره امتحان کنید." : why === "slow" ? "نسخه کامل نرسید. با اینترنت بهتر دوباره بگیرید." : trouble[why]); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={make} className="stack">
      <p className="hint">بدون این عبارت، فایل برای هیچ‌کس باز نمی‌شود، حتی خودتان.</p>
      <div className="cols"><label className="f"><span>عبارت رمز</span><input name="pass" type="password" required autoComplete="new-password" /></label><label className="f"><span>دوباره</span><input name="again" type="password" required autoComplete="new-password" /></label></div>
      <button className="btn" type="submit" disabled={busy}>{busy ? "در حال آماده کردن…" : "گرفتن نسخه"}</button>
      <p className={error ? "err" : "ok"} role="status">{error || (ok ? "فایل ذخیره شد. آن را جایی بیرون از این رایانه هم نگه دارید." : "")}</p>
    </form>
  );
}
