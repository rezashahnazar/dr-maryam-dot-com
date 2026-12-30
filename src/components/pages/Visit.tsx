import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { at, type Lang } from "@/content/lang";
import { officeIn } from "@/content/said";
import { publicFacts } from "@/lib/facts";
import { words } from "@/content/words";
import { dayIn, digitsIn, today } from "@/lib/days";
import { hasDb, pool } from "@/lib/db";
import { ownVisit } from "@/lib/visits";
import { Along } from "@/components/BookingForm";
import { Ring } from "@/components/Ring";
import { pairOf } from "@/lib/pairs";
import { leave } from "./actions";

const text = {
  fa: {
    title: "نوبت من", lost: "این نوبت پیدا نشد", lostText: "شاید لینک کامل نیست.",
    cancelled: "این نوبت لغو شده است", yours: "نوبت شما", past: "این نوبت گذشته است",
    day: "روز", time: "ساعت", unsure: "، هنوز قطعی نشده", phone: "تلفن",
    cannot: "نمی‌توانم بیایم", given: "این وقت به کس دیگری داده می‌شود.", cancel: "نوبت لغو شود", another: "گرفتن نوبت دیگر", along: "همراه", said: { open: "هنوز جواب نداده", yes: "می‌آید", no: "این بار نمی‌آید", ended: "جواب نداد و وقت کناری آزاد شد" },
  },
  en: {
    title: "My visit", lost: "This visit was not found", lostText: "The link may be incomplete.",
    cancelled: "This visit is cancelled", yours: "Your visit", past: "This visit has passed",
    day: "Day", time: "Time", unsure: ", not confirmed yet", phone: "Phone",
    cannot: "I cannot come", given: "This time will be given to someone else.", cancel: "Cancel the visit", another: "Book another time", along: "Companion", said: { open: "No answer yet", yes: "Coming with you", no: "Not this time", ended: "No answer, and the time beside yours is free again" },
  },
};
export const visitMeta = (lang: Lang): Metadata => ({ title: text[lang].title, robots: { index: false, follow: false }, referrer: "no-referrer" });

/** Reached from the link in someone's own letter. It shows the time and place, and no name. */
export async function Visit({ lang, id }: { lang: Lang; id: string }) {
  const v = hasDb() ? await ownVisit(pool(), id) : undefined, t = text[lang], w = words[lang], path = `/visit/${v?.id ?? ""}`;
  const open = v && ["new", "confirmed"].includes(v.status) && v.day >= today(), pair = open && v ? await pairOf(pool(), v.id) : undefined, unit = v && (await publicFacts()).unit[v.office], o = v && officeIn(lang, v.office, unit);
  return (
    <>
      <Header lang={lang} path={path} />
      <main className="page narrow">
        {!v || !o ? <><h1>{t.lost}</h1><p className="lead">{t.lostText}</p><div className="acts"><a className="btn" href={at(lang, "/book")}>{w.book}</a></div></> : (
          <>
            <h1>{v.status === "cancelled" ? t.cancelled : open ? t.yours : t.past}</h1>
            <dl className="facts">
              <div><dt>{t.day}</dt><dd>{dayIn.long(lang, v.day)}</dd></div>
              {v.clock && <div><dt>{t.time}</dt><dd><bdi dir="ltr">{digitsIn(lang, v.clock)}</bdi>{v.status === "new" && t.unsure}</dd></div>}
              {pair && <div><dt>{t.along}</dt><dd>{t.said[pair.state]}</dd></div>}
              <div><dt>{o.label}</dt><dd>{o.address}{lang === "en" && <address lang="fa" dir="rtl">{officeIn("fa", v.office).name}، {officeIn("fa", v.office, unit).address}</address>}</dd></div>
              <div><dt>{t.phone}</dt><dd><a className="phone" href={`tel:${o.tel}`}><bdi dir="ltr">{o.phone}</bdi></a></dd></div>
            </dl>
            {open ? (
              <div className="acts">
                <a className="btn" href={o.map} target="_blank" rel="noopener">{w.map}</a>
                <details className="leave"><summary className="link">{t.cannot}</summary><form action={leave}><input type="hidden" name="id" value={v.id} /><input type="hidden" name="lang" value={lang} /><p>{t.given}</p><button className="btn" type="submit">{t.cancel}</button></form></details>
              </div>
            ) : <div className="acts"><a className="btn" href={at(lang, `/book?office=${v.office}`)}>{t.another}</a></div>}
            {pair?.state === "open" && <Along lang={lang} link={pair.key} />}
            {open && <Ring who={{ as: "visit", visit: v.id }} at={v.status === "new" ? "booked" : "visit"} lang={lang} />}
          </>
        )}
      </main>
      <Footer lang={lang} path={path} />
    </>
  );
}
