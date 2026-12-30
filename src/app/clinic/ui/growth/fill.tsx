import { offices } from "@/content/practice";
import { faDigits, longDay, near } from "@/lib/days";
import { pool } from "@/lib/db";
import { openings } from "@/lib/fill";
import { mailOn } from "@/lib/mail";
import { demo } from "@/lib/mode";
import type { Staff } from "@/lib/staff";
import { Empty, Panel } from "../parts";
import { Offers } from "./client";

const n = (x: number | string) => faDigits(x), number = (m: string) => n(`${m.slice(0, 4)} ${m.slice(4, 7)} ${m.slice(7)}`);
/** Each empty time with whoever suits it. Shown in the room for growth, and beside the calendar to a desk that may send offers. */
export async function Fill({ s }: { s: Staff }) {
  const list = await openings(pool(), s), may = mailOn() || demo();
  // The day that can really be filled first, and the days nobody suits in one line below.
  const some = list.filter((o) => o.people.length), none = list.filter((o) => !o.people.length);
  return (
    <div data-guide="growth-fill" className="stack-panels">
      {!may && some.length > 0 && <p className="notice">فرستادن ایمیل هنوز روشن نیست. می‌توانید به این افراد زنگ بزنید.</p>}
      {some.map((o, i) => (
        <section key={o.key} id={o.key} className="panel flush opening">
          <header><h2>{longDay(o.day)}{o.clock && `، ساعت ${n(o.clock)}`}<small>{offices[o.office].name}، {near(o.day)}</small></h2><span>{o.clock ? "تازه خالی شده" : `${n(o.full ?? 0)}٪ پر`}</span></header>
          {o.sent > 0 && <p className="hint">{n(o.sent)} پیشنهاد رفته است. هر که زودتر بگیرد، وقت مال اوست.</p>}
          <Offers office={o.office} day={o.day} first={i === 0} people={o.people.map((p) => ({ id: p.id, name: p.name, tel: p.mobile, phone: number(p.mobile), clock: p.clock, why: p.why, letter: p.by === "letter" && may }))} />
        </section>
      ))}
      {!list.length && <Panel><Empty>ده روز آینده روز خلوتی ندارد. وقتی نوبتی لغو شود یا روزی کمتر از یک‌سوم پر باشد، اینجا می‌بینید چه کسی مناسب آن است.</Empty></Panel>}
      {none.length > 0 && <Panel title="خلوت، بدون کسی که وقتش باشد" className="flush"><ul className="lines">{none.map((o) => <li key={o.key}><a href={`/clinic/calendar?day=${o.day}`}><b>{longDay(o.day)}{o.clock && `، ساعت ${n(o.clock)}`}</b><small>{offices[o.office].name}</small></a><span className="soft">{o.clock ? "خالی" : `${n(o.full ?? 0)}٪ پر`}</span></li>)}</ul></Panel>}
    </div>
  );
}
