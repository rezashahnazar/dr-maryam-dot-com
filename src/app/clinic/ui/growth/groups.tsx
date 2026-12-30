import { atDesk, sources } from "@/content/found";
import { offices, week } from "@/content/practice";
import { faDigits, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { listOf } from "@/lib/growth";
import { families, groups, type Group } from "@/lib/groups";
import { habit, partName, reachable, seenBy, stageName, why, matterName } from "@/lib/patient-sense";
import { Refused } from "@/lib/refused";
import type { Staff } from "@/lib/staff";
import { campaignNew, groupCall } from "../../actions";
import { Act, Sheet } from "../client";
import { Empty, Hidden, Panel, Phone, Top } from "../parts";
import { Found, GroupForm } from "./client";

const n = (x: number) => faDigits(x);
const choicesFor = (s: Staff) => ({ families: s.role === "doctor" ? families.map((f) => [f.id, f.name] as const) : [], sources: Object.entries(sources).filter(([k]) => k !== "straight"), days: week.filter((w) => (["karaj", "tehran"] as const).some((o) => offices[o].days.includes(w.day))).map((w) => [w.day, w.full] as const), parts: Object.entries(partName) });
export const NewGroup = ({ s, className = "btn" }: { s: Staff; className?: string }) => <Sheet label="گروه تازه" title="گروه تازه" className={className}><GroupForm choices={choicesFor(s)} /></Sheet>;
const Change = ({ x }: { x: number }) => (x ? <small title="نسبت به یک ماه پیش"><bdi dir="ltr">{x > 0 ? "+" : "−"}{n(Math.abs(x))}</bdi></small> : null);

export async function Groups({ s }: { s: Staff }) {
  const all = await groups(pool(), s), row = (g: Group) => (
    <li key={g.id}>
      <a href={`/clinic/growth?view=people&of=${g.id}`}><span><b>{g.name}</b><small>{g.rule}</small></span><span className="n"><b>{n(g.n)}</b><Change x={g.change} /></span></a>
      <div className="do">{g.use === "letter" && g.letters > 0 ? <Act action={campaignNew}><Hidden kind="group" group={g.id} /><button className="btn ghost small" type="submit" title={`به ${n(g.letters)} نفر می‌رسد`}>ایمیل به {n(g.letters)}</button></Act> : g.n > 0 && <a className="btn ghost small" href={`/clinic/growth?view=people&of=${g.id}`}>{g.use === "desk" ? "فهرست" : "فهرست تماس"}</a>}</div>
    </li>
  );
  const own = all.filter((g) => g.own);
  return (
    <div className="stack-panels">
      {own.length > 0 && <Panel title="گروه‌های خودم" className="flush"><ul className="groups">{own.map(row)}</ul></Panel>}
      <Panel guide="growth-groups" title="گروه‌های آماده" side={<span>همیشه تازه، از روی ویزیت‌ها</span>} className="flush"><ul className="groups">{all.filter((g) => !g.own).map(row)}</ul></Panel>
    </div>
  );
}

const SHOWN = 80;
/** The people behind a number or a group, with why each of them is there. */
export async function People({ s, of }: { s: Staff; of: string }) {
  const db = pool(), now = today();
  let got;
  try { got = await listOf(db, s, of, now); } catch (e) { if (!(e instanceof Refused)) throw e; return <><Top title="پیدا نشد"><a className="btn ghost" href="/clinic/growth?view=groups">گروه‌ها</a></Top><Empty>{e.message}</Empty></>; }
  const people = got.people.map((x) => seenBy(x, s.role)), g = got.group ? (await groups(db, s, now)).find((x) => x.id === got.group) : undefined, letters = people.filter(reachable).length, calls = people.filter((x) => !x.next).length, asks = of === "unknown" || of.startsWith("source.unknown");
  return (
    <>
      <Top title={got.title} sub={g ? g.rule : `${n(people.length)} نفر`} guide="growth-people-top">
        {g?.own && <Sheet label="شرط‌ها" title={g.name}><GroupForm g={{ id: g.id, name: g.name, rules: Object.fromEntries(Object.entries(g.rules ?? {}).map(([k, v]) => [k, v === true ? "yes" : v === false ? "no" : String(v)])) }} choices={choicesFor(s)} /></Sheet>}
        {got.group && calls > 0 && <Act action={groupCall} stay><Hidden group={got.group} /><button className={g?.use === "letter" ? "btn ghost" : "btn"} type="submit">بسپار به دستیارها</button></Act>}
        {got.group && letters > 0 && <Act action={campaignNew}><Hidden kind="group" group={got.group} /><button className={g?.use === "letter" ? "btn" : "btn ghost"} type="submit">ایمیل به {n(letters)} نفر</button></Act>}
      </Top>
      <Panel className="flush">
        {people.length ? <ul className="persons">{people.slice(0, SHOWN).map((x) => (
          <li key={x.id}>
            <a href={`/clinic/patients/${x.id}`}><b>{x.name}</b><small>{x.matter && !asks ? matterName[x.matter] : why(x, now)}</small></a>
            {asks ? <Found patient={x.id} name={x.name} choices={atDesk.map((k) => [k, sources[k]])} /> : <><small className="habit">{habit(x.usual) ?? stageName[x.stage]}</small><Phone mobile={x.mobile} /></>}
          </li>
        ))}</ul> : <Empty>الان کسی در این فهرست نیست.</Empty>}
        {people.length > SHOWN && <p className="hint rest-of">{n(people.length - SHOWN)} نفر دیگر هم هستند. {got.group ? "با یک گروه تازه می‌توانید فهرست را کوچک‌تر کنید." : ""}</p>}
      </Panel>
    </>
  );
}
