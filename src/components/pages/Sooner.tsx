import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { at, type Lang } from "@/content/lang";
import { officeIn } from "@/content/said";
import { publicFacts } from "@/lib/facts";
import { dayIn, digitsIn } from "@/lib/days";
import { hasDb, pool } from "@/lib/db";
import { offered } from "@/lib/sooner";
import { claim } from "./actions";

const text = {
  fa: { title: "وقت زودتر", gone: "این وقت گرفته شد", same: (when: string) => `نوبت شما همان است: ${when}.`, taken: "کس دیگری زودتر آن را گرفت.", others: "دیدن وقت‌های دیگر", head: "یک وقت زودتر", fresh: "وقت تازه", now: "نوبت فعلی شما", at: "، ساعت ", want: "همین وقت را می‌خواهم" },
  en: { title: "Earlier time", gone: "This time is taken", same: (when: string) => `Your visit stays as it was: ${when}.`, taken: "Someone else took it first.", others: "See other times", head: "An earlier time", fresh: "New time", now: "Your visit now", at: ", ", want: "I want this time" },
};
export const soonerMeta = (lang: Lang): Metadata => ({ title: text[lang].title, robots: { index: false, follow: false }, referrer: "no-referrer" });

/** Reached from a letter. Opening it takes nothing: mail programs open links by themselves, so the button does. */
export async function Sooner({ lang, id, time }: { lang: Lang; id: string; time?: string }) {
  const o = hasDb() ? await offered(pool(), id, time) : null, t = text[lang], place = o && officeIn(lang, o.office, (await publicFacts()).unit[o.office]), path = o ? `/sooner/${id}?time=${time}` : "/sooner/";
  const clock = (c: string) => <>{t.at}<bdi dir="ltr">{digitsIn(lang, c)}</bdi></>;
  return (
    <>
      <Header lang={lang} path={path} />
      <main className="page narrow">
        {!o?.free || !place ? (
          <><h1>{t.gone}</h1><p className="lead">{o?.mine ? t.same(`${dayIn.long(lang, o.mine.day)}${o.mine.clock ? `${t.at}${digitsIn(lang, o.mine.clock)}` : ""}`) : t.taken}</p><div className="acts"><a className="btn" href={at(lang, `/book${o ? `?office=${o.office}` : ""}`)}>{t.others}</a></div></>
        ) : (
          <>
            <h1>{t.head}</h1>
            <dl className="facts">
              <div><dt>{t.fresh}</dt><dd>{dayIn.long(lang, o.day)}{clock(o.clock)}</dd></div>
              {o.mine && <div><dt>{t.now}</dt><dd>{dayIn.long(lang, o.mine.day)}{o.mine.clock && clock(o.mine.clock)}</dd></div>}
              <div><dt>{place.label}</dt><dd>{place.address}</dd></div>
            </dl>
            <form action={claim} className="acts"><input type="hidden" name="id" value={id} /><input type="hidden" name="time" value={time} /><input type="hidden" name="lang" value={lang} /><button className="btn" type="submit">{t.want}</button></form>
          </>
        )}
      </main>
      <Footer lang={lang} path={path} />
    </>
  );
}
