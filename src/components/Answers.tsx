"use client";

import { AiMark } from "@/app/clinic/ui/mark";
import type { Lang } from "@/content/lang";
import { treatmentsIn } from "@/content/lexicon";
import { officeIds } from "@/content/practice";
import { replies } from "@/content/replies";
import { officeIn } from "@/content/said";
import { closeness } from "@/lib/alike";
import { subject, understand, type Found } from "@/lib/concierge";
import { offer } from "@/lib/ready";
import { BARE, replyTo, settle, type Days, type Line, type Press, type Site } from "@/lib/reply";
import { alarmIn, alarmText, flat, type Alarm } from "@/lib/warning";

export { alarmIn, offer, settle, subject, understand };
/** Which treatments a question is about. For the counter, which hears nothing else of it. */
export const aboutOf = (q: string) => treatmentsIn(flat(q));
export type { Days, Found, Site };

/** The fixed words for a sign that must not wait. In Persian they are the ones the doctor settled; these say the same. */
const warnEn = {
  harm: "I am sorry it is this hard. Please do not stay alone with it: tell someone you trust now, and in Iran call 123 or 115.",
  now: "With this sign, do not wait for an answer. Go to an emergency department now or call 115 in Iran, and let the office know.",
  call: "With this sign, do not wait for an answer. Phone the office now. If nobody answers, go to the nearest emergency department.",
};
export const warnIn = (lang: Lang, a: Alarm) => (lang === "fa" ? alarmText(a) : a === "harm" ? warnEn.harm : a === "sight" || a === "breath" || a === "faint" ? warnEn.now : warnEn.call);

const Lines = ({ list }: { list: readonly Line[] }) => (
  <ul className="phones">{list.map((x) => (
    <li key={x.href}><a href={x.href} {...(x.out && { target: "_blank", rel: "noopener" })}><span><b>{x.title}</b>{x.sub && <small>{x.sub}</small>}</span>{x.end && (x.number ? <bdi dir="ltr">{x.end}</bdi> : <em>{x.end}</em>)}</a></li>
  ))}</ul>
);
const Go = ({ to, className }: { to: Press; className?: string }) => <a className={className} href={to.href} {...(to.out && { target: "_blank", rel: "noopener" })} {...(to.book && { "data-book": to.book.office, "data-day": to.book.day, "data-clock": to.book.clock })}>{to.text}</a>;
const phones = (lang: Lang): Line[] => officeIds.map((id) => officeIn(lang, id)).map((o) => ({ href: `tel:${o.tel}`, title: o.label, sub: o.daysText, end: o.phone, number: true }));

/** What was understood, and what was known when it was asked, so an answer never changes under the reader's eyes. */
export type Shown = { q: string; found: Found | null; site: Site | null; live: Days; text?: { text: string; page?: { title: string; href: string } }; warning?: string; helped?: boolean };
export const nextOf = (lang: Lang, x: Shown) => (x.warning ? [] : replyTo(x.found, x.q, x.site ?? BARE, x.live, lang).next);

export function Answer({ lang, shown }: { lang: Lang; shown: Shown }) {
  const w = replies[lang], { found: f, site } = shown;
  if (shown.warning) return <div className="answer warn" role="alert"><div className="said"><p className="say">{shown.warning}</p></div><div className="beside"><Lines list={phones(lang)} /></div></div>;
  if (shown.text) return (
    <div className="answer made">
      <div className="said"><p className="helped"><AiMark />{w.from}</p><p className="say long">{shown.text.text}</p></div>
      {shown.text.page && <div className="acts"><a className="link" href={shown.text.page.href}>{shown.text.page.title}</a></div>}
    </div>
  );
  const r = replyTo(f, shown.q, site ?? BARE, shown.live, lang), beside = Boolean(r.table || r.slots || r.lines || r.tell);
  // Someone may have asked her the very same.
  const near = lang === "fa" ? (site?.asked ?? []).map((x) => ({ x, n: closeness(shown.q, x.q) })).filter((x) => x.n >= 0.42).sort((a, b) => b.n - a.n).slice(0, 2).map(({ x }): Line => ({ href: x.href, title: x.q, sub: x.a })) : [];
  // Where it may have been about something else, the way to a person stays in sight.
  const doubt = f && (!f.sure || shown.helped) && !r.lines?.some((x) => x.number);
  return (
    <div className="answer" data-two={beside || undefined}>
      <div className="said">
        {shown.helped && f && f.topic !== "other" && <p className="helped"><AiMark quiet />{w.understood}</p>}
        <p className="say">{r.say}</p>
        {r.more && <p>{r.more}</p>}
      </div>
      {beside && (
        <div className="beside">
          {r.table && (
            <table>
              <thead><tr><td>{r.table.head}</td>{r.table.cols.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
              <tbody>{r.table.rows.map((x) => <tr key={x.id}><th scope="row">{x.name}{x.note && <small>{x.note}</small>}</th>{x.cells.map((c, i) => <td key={i}>{c === null ? <small>{w.none}</small> : <bdi>{c}</bdi>}</td>)}</tr>)}</tbody>
            </table>
          )}
          {r.tell && <ul className="tell">{r.tell.map((x) => <li key={x}>{x}</li>)}</ul>}
          {r.slots && <div className="slots">{r.slots.map((x) => <Go key={x.text} to={x} />)}</div>}
          {r.lines && <Lines list={r.lines} />}
        </div>
      )}
      {(r.act || Boolean(r.links?.length)) && <div className="acts">{r.act && <Go to={r.act} className="btn" />}{r.links?.map((x) => <Go key={x.href} to={x} className="link" />)}</div>}
      {near.length > 0 && <div className="hers"><p>{w.hers}</p><Lines list={near} /></div>}
      {doubt && <p className="doubt">{w.unsure} {officeIds.map((id) => officeIn(lang, id)).map((o) => <a key={o.id} href={`tel:${o.tel}`}>{o.name} <bdi dir="ltr">{o.phone}</bdi></a>)}</p>}
    </div>
  );
}
