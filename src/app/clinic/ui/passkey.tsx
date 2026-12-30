"use client";

import { browserSupportsWebAuthn, startAuthentication, startRegistration, type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { reach, Unreached } from "@/client/reach";
import { trouble } from "@/content/trouble";

const call = <T,>(body: object) => reach<T>("/clinic/passkey", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, { wait: 20_000 })
  .catch((e: Unreached) => { throw new Error(e.said || (e.why === "refused" || e.why === "out" ? "انجام نشد. دوباره امتحان کنید." : trouble[e.why])); });
const can = () => window.isSecureContext && browserSupportsWebAuthn();
/** Closing the phone's own question is a choice, not a fault. */
const said = (e: unknown) => (e instanceof Error ? (e.name === "NotAllowedError" || e.name === "AbortError" ? "" : e.name === "InvalidStateError" ? "این دستگاه قبلاً ثبت شده است." : /[\u0600-\u06ff]/.test(e.message) ? e.message : "روی این دستگاه نشد.") : "");
const nameOf = () => { const u = navigator.userAgent; return /iPhone/.test(u) ? "آیفون" : /iPad/.test(u) ? "آیپد" : /Android/.test(u) ? "گوشی اندروید" : /Mac/.test(u) ? "مک" : /Windows/.test(u) ? "ویندوز" : "این دستگاه"; };

export function PasskeyEnter() {
  const [on, setOn] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => setOn(can()), []);
  if (!on) return null;
  const go = async () => {
    setBusy(true); setError("");
    try {
      const response = await startAuthentication({ optionsJSON: await call<PublicKeyCredentialRequestOptionsJSON>({ step: "ask" }) });
      location.href = (await call<{ go?: string }>({ step: "enter", response })).go ?? "/clinic";
    } catch (e) { setError(said(e)); setBusy(false); }
  };
  return <><button type="button" className="btn ghost wide" disabled={busy} onClick={go}>ورود با چهره یا اثر انگشت</button>{error && <p className="err" role="alert">{error}</p>}</>;
}
export function PasskeyAdd() {
  const router = useRouter(), [on, setOn] = useState<boolean | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => setOn(can()), []);
  if (on === null) return null;
  if (!on) return <p className="hint">این مرورگر ورود با چهره یا اثر انگشت ندارد.</p>;
  const add = async () => {
    setBusy(true); setError("");
    try {
      const response = await startRegistration({ optionsJSON: await call<PublicKeyCredentialCreationOptionsJSON>({ step: "new" }) });
      await call({ step: "save", response, label: nameOf() });
      router.refresh();
    } catch (e) { setError(said(e)); } finally { setBusy(false); }
  };
  return <><button type="button" className="btn" disabled={busy} onClick={add}>ثبت همین دستگاه</button>{error && <p className="err" role="alert">{error}</p>}</>;
}
