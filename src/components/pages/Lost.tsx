import { Drawn } from "@/client/drawn";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { at, type Lang } from "@/content/lang";
import { words } from "@/content/words";

export const lostTitle: Record<Lang, string> = { fa: "صفحه پیدا نشد", en: "Page not found" };
export function Lost({ lang = "fa" }: { lang?: Lang }) {
  const w = words[lang], fa = lang === "fa";
  return (
    <>
      <Header lang={lang} path="/404" />
      <main className="page narrow lost">
        <Drawn size={88} />
        <h1>{fa ? "این صفحه پیدا نشد" : "This page was not found"}</h1>
        <p className="lead">{fa ? "شاید نشانی تغییر کرده است." : "The address may have changed."}</p>
        <div className="acts">
          <a className="btn" href={at(lang, "/")}>{w.home}</a>
          <a className="link" href={at(lang, "/treatments")}>{w.treatments}</a>
        </div>
      </main>
      <Footer lang={lang} path="/404" />
    </>
  );
}
