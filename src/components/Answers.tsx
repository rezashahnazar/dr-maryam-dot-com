"use client";

import { AiMark } from "@/app/clinic/ui/mark";
import type { Live } from "@/client/times";
import { at, type Lang } from "@/content/lang";
import { treatmentsIn, type Slug } from "@/content/lexicon";
import { officeIds, officeOn, type OfficeId } from "@/content/practice";
import { careIn, doctorIn, officeIn, treatmentIn } from "@/content/said";
import { bySlug } from "@/content/treatments";
import { words } from "@/content/words";
import { closeness } from "@/lib/alike";
import { cardsFor, firstFree, understand, type Card, type Found, type Site } from "@/lib/concierge";
import { addDays, dayIn, digitsIn, today, weekdayOf } from "@/lib/days";
import { dateIn, toman } from "@/lib/prices";
import { alarmIn, alarmText, flat, type Alarm } from "@/lib/warning";

export { alarmIn, understand };
/** Which treatments a question is about. For the counter, which hears nothing else of it. */
export const aboutOf = (q: string) => treatmentsIn(flat(q));
export type { Found, Site };

/** The fixed words for a sign that must not wait. In Persian they are the ones the doctor settled; these say the same. */
const warnEn = {
  harm: "I am sorry it is this hard. Please do not stay alone with it: tell someone you trust now, and in Iran call 123 or 115.",
  now: "With this sign, do not wait for an answer. Go to an emergency department now or call 115 in Iran, and let the office know.",
  call: "With this sign, do not wait for an answer. Phone the office now. If nobody answers, go to the nearest emergency department.",
};
export const warnIn = (lang: Lang, a: Alarm) => (lang === "fa" ? alarmText(a) : a === "harm" ? warnEn.harm : a === "sight" || a === "breath" || a === "faint" ? warnEn.now : warnEn.call);

type Of<K extends Card["kind"]> = Extract<Card, { kind: K }>;
const names = (lang: Lang, about: readonly Slug[]) => about.map((s) => treatmentIn(lang, bySlug(s)!));
/** "امروز", "فردا", or the day with its date. */
const said = (lang: Lang, day: string) => {
  const now = today();
  return day === now ? (lang === "fa" ? "امروز" : "Today") : day === addDays(now, 1) ? (lang === "fa" ? "فردا" : "Tomorrow") : dayIn.long(lang, day);
};
/** The next day somebody is there, holidays left out. */
function openAfter(day: string, live: Live | null, only?: OfficeId) {
  for (let i = 1, d = addDays(day, 1); i < 15; i++, d = addDays(d, 1)) { const o = officeOn(weekdayOf(d)); if (o && (!only || o === only) && !live?.closed.some((c) => c.day === d && (!c.office || c.office === o))) return { day: d, office: o }; }
  return null;
}

function Prices({ lang, c }: { lang: Lang; c: Of<"prices"> }) {
  // The title names one treatment only when every row is about it.
  const w = words[lang].ask, first = c.about[0], one = first && c.rows.every((r) => r.for?.includes(first)) ? names(lang, [first])[0] : undefined, cols = c.office ? [c.office] : officeIds, cell = (n: number | null) => (n === null ? <small>{w.notHere}</small> : <bdi>{toman(n, lang)}</bdi>);
  if (!c.rows.length) return <><h3>{w.list}</h3><p>{w.listText(dateIn(lang, c.asOf))}</p><div className="acts"><a className="link" href={at(lang, "/prices")}>{w.all}</a></div></>;
  return (
    <>
      <h3>{one ? w.priceOf(lang === "fa" ? one.name : one.inline) : w.priceBoth}{c.office && (lang === "fa" ? ` در ${officeIn(lang, c.office).name}` : ` in ${officeIn(lang, c.office).name}`)}</h3>
      <table>
        <thead><tr><td>{w.asOf(dateIn(lang, c.asOf))}</td>{cols.map((o) => <th key={o} scope="col">{c.office ? w.unit : officeIn(lang, o).name}</th>)}</tr></thead>
        <tbody>{c.rows.map((r) => <tr key={r.id}><th scope="row">{r.name}{r.note && <small>{r.note}</small>}</th>{cols.map((o) => <td key={o}>{cell(r.at[officeIds.indexOf(o)] ?? null)}</td>)}</tr>)}</tbody>
      </table>
      <div className="acts"><a className="btn" href={at(lang, c.office ? `/book?office=${c.office}` : "/book")} data-book={c.office ?? ""}>{words[lang].book}</a><a className="link" href={at(lang, "/prices")}>{w.all}</a></div>
    </>
  );
}

function Place({ lang, c, site, live }: { lang: Lang; c: Of<"office">; site: Site; live: Live | null }) {
  const w = words[lang].ask, o = officeIn(lang, c.office), shut = c.day && live?.closed.some((x) => x.day === c.day && (!x.office || x.office === c.office)), next = c.day && (shut || c.here === false) ? openAfter(c.day, live, c.here === false ? c.office : undefined) : null;
  return (
    <>
      <h3>{!c.day ? o.label : shut ? w.shut(said(lang, c.day)) : c.here ? w.here(said(lang, c.day), o.name) : w.notThere(said(lang, c.day), o.name)}</h3>
      {next ? <p>{w.next(dayIn.long(lang, next.day), officeIn(lang, next.office).name)}</p> : <p>{[c.day ? null : w.days(o.daysText), site.hours[c.office]].filter(Boolean).join(lang === "fa" ? "، " : ", ")}</p>}
      <p>{o.address}</p>
      <div className="acts"><a className="btn" href={`tel:${o.tel}`}><bdi dir="ltr">{o.phone}</bdi></a><a className="link" href={o.map} target="_blank" rel="noopener">{w.route}</a></div>
    </>
  );
}

function Times({ lang, c, site, live }: { lang: Lang; c: Of<"times">; site: Site; live: Live | null }) {
  const w = words[lang].ask, offered = site.open && live?.offers ? firstFree(live.offers as never, c.office, c.day) : [], list = offered.length || !c.day || !live?.offers ? offered : firstFree(live.offers as never, c.office);
  if (!site.open || !live?.offers) return (
    <>
      <h3>{w.byPhone}</h3>
      <ul className="phones">{(c.office ? [c.office] : officeIds).map((id) => { const o = officeIn(lang, id), next = openAfter(addDays(today(), -1), live, id); return <li key={id}><a href={`tel:${o.tel}`}><span><b>{o.label}</b>{next && <small>{w.nearest(said(lang, next.day))}</small>}</span><bdi dir="ltr">{o.phone}</bdi></a></li>; })}</ul>
    </>
  );
  if (!list.length) return <><h3>{w.none}</h3><Phones lang={lang} /></>;
  return (
    <>
      {list.map((x) => (
        <div className="free" key={x.office}>
          <h3>{w.first(officeIn(lang, x.office).name)}</h3>
          <p>{dayIn.long(lang, x.day)}</p>
          {x.times ? <div className="slots">{x.times.slice(0, 4).map((t) => <a key={t} href={at(lang, `/book?office=${x.office}`)} data-book={x.office} data-day={x.day} data-clock={t}><bdi dir="ltr">{digitsIn(lang, t)}</bdi></a>)}<a className="link" href={at(lang, `/book?office=${x.office}`)} data-book={x.office} data-day={x.day}>{w.otherTimes}</a></div>
            : <><p>{w.onlyDay}</p><div className="acts"><a className="btn" href={at(lang, `/book?office=${x.office}`)} data-book={x.office} data-day={x.day}>{words[lang].book}</a></div></>}
        </div>
      ))}
    </>
  );
}

const Phones = ({ lang }: { lang: Lang }) => <ul className="phones">{officeIds.map((id) => officeIn(lang, id)).map((o) => <li key={o.id}><a href={`tel:${o.tel}`}><span><b>{o.label}</b><small>{o.daysText}</small></span><bdi dir="ltr">{o.phone}</bdi></a></li>)}</ul>;

function Inside({ lang, c, site, live }: { lang: Lang; c: Card; site: Site; live: Live | null }) {
  const w = words[lang].ask;
  switch (c.kind) {
    case "prices": return <Prices lang={lang} c={c} />;
    case "office": return <Place lang={lang} c={c} site={site} live={live} />;
    case "times": return <Times lang={lang} c={c} site={site} live={live} />;
    case "closed": { const n = openAfter(c.day, live); return <><h3>{w.shut(said(lang, c.day))}</h3>{n && <p>{w.next(dayIn.long(lang, n.day), officeIn(lang, n.office).name)}</p>}<Phones lang={lang} /></>; }
    case "treatments": { const list = names(lang, c.about); return <>{list.length > 1 && <h3>{w.suits}</h3>}<ul className="links">{list.map((t) => <li key={t.slug}><a href={at(lang, `/treatments/${t.slug}`)}><b>{t.name}</b><span>{t.line}</span></a></li>)}</ul><p className="small">{w.exam}</p></>; }
    case "before": return <><h3>{w.tell}</h3><ul className="tell">{careIn(lang, c.about[0] ? bySlug(c.about[0])!.care : "injection").before.map((x) => <li key={x}>{x}</li>)}</ul></>;
    case "written": return <><h3>{c.q}</h3><p>{c.a}</p></>;
    case "mine": return <><h3>{w.mine}</h3><p>{w.mineText}</p><div className="acts"><a className="btn" href="/me">{w.enter}</a></div></>;
    case "doctor": { const d = doctorIn(lang); return <><h3>{d.name}</h3><p>{d.title}. {d.training}.</p></>; }
    case "person": return <><h3>{w.person}</h3><Phones lang={lang} />{lang === "fa" && site.ask && <a className="link" href="/ask">یا از خود دکتر بپرسید</a>}</>;
  }
}

export type Shown = { q: string; found: Found | null; text?: { text: string; page?: { title: string; href: string } }; warning?: string; helped?: boolean };
/** What is said while prices, hours and written answers are not here: nothing that is not known. */
const BARE: Site = { prices: null, faq: [], open: false, hours: { karaj: null, tehran: null }, fee: null };
/** `site` is undefined while it is on its way and null when it could not be read. The same card keeps its place while someone types on, so only what is new moves in. */
export function Answers({ lang, shown, site, live }: { lang: Lang; shown: Shown; site: Site | null | undefined; live: Live | null }) {
  const w = words[lang].ask, f = shown.found, waits = site === undefined && f && ["price", "pay", "result", "time"].includes(f.need), cards = !f && shown.text ? [] : cardsFor(f, site ?? BARE);
  // Someone may have asked her the very same.
  const near = lang === "fa" ? (site?.asked ?? []).map((x) => ({ x, n: closeness(shown.q, x.q) })).filter((x) => x.n >= 0.42).sort((a, b) => b.n - a.n).slice(0, 2).map((x) => x.x) : [];
  if (shown.warning) return <div className="card warn" role="alert"><p>{shown.warning}</p><Phones lang={lang} /></div>;
  return (
    <>
      {shown.helped && !shown.text && <p className="helped"><AiMark quiet />{w.helped}</p>}
      {shown.text && <div className="card made"><p className="helped"><AiMark />{w.from}</p><p>{shown.text.text}</p>{shown.text.page && <a className="link" href={shown.text.page.href}>{shown.text.page.title}</a>}</div>}
      {near.length > 0 && <div className="card asked"><h3>دکتر به این پاسخ داده</h3><ul className="links">{near.map((x) => <li key={x.href}><a href={x.href}><b>{x.q}</b><span>{x.a}</span></a></li>)}</ul></div>}
      {waits && <p className="helped wait" role="status">{w.reading}</p>}
      {cards.filter((c) => !waits || c.kind === "treatments").map((c, i) => <div className={`card ${c.kind}`} key={JSON.stringify(c)} style={{ ["--i" as string]: i }}><Inside lang={lang} c={c} site={site ?? BARE} live={live} /></div>)}
    </>
  );
}
