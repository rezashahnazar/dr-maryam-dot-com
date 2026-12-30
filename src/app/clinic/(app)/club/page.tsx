import { redirect } from "next/navigation";
import { designs, OTHER } from "@/content/club";
import { offices, week } from "@/content/practice";
import { back, front } from "@/lib/cardface";
import { cardBatches, clubNumbers, clubRules, membersList, whatIf } from "@/lib/club";
import { dayDate, faDigits, today } from "@/lib/days";
import { many, pool } from "@/lib/db";
import { groupOf } from "@/lib/pricebook";
import { qrOf } from "@/lib/qr";
import { need } from "../../session";
import { cardsMake } from "../../actions";
import { Face } from "../../ui/cardface";
import { Act, Sheet } from "../../ui/client";
import { Members, OpenCard, Rules } from "../../ui/club";
import { GiftNew, Gifts } from "../../ui/community/desk";
import { isOpen } from "@/lib/community";
import { giftsWaiting } from "@/lib/gifts";
import { Empty, money, Panel, Tabs, Top } from "../../ui/parts";
import { markOf } from "@/lib/same";

const share = ([came, of]: [number, number]) => (of < 5 ? null : Math.round((came / of) * 100));
export default async function Club({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await need(), q = await searchParams, db = pool(), boss = s.role !== "assistant", rules = await clubRules(db);
  const gifts = await isOpen(db, "gifts"), wait = gifts ? await giftsWaiting(db) : 0, view = q.view === "cards" || q.view === "gifts" || (boss && q.view === "rules") ? q.view : boss && !rules.on && !q.view ? "rules" : "members";
  return (
    <>
      <Top title="باشگاه">{view === "gifts" && gifts && rules.on && <GiftNew s={s} />}{view === "cards" && boss && (
        <Sheet label="سفارش کارت" title="سفارش کارت" className="btn">
          <Act action={cardsMake} className="stack" wait={110_000}>
            <div className="faces">{designs.map((d, i) => <label key={d.id}><input type="radio" name="design" value={d.id} defaultChecked={!i} /><Face shapes={front(d.id)} label={d.name} /><span>{d.name}</span></label>)}</div>
            <div className="seg">{([["member", "عضویت"], ["gift", "هدیه"]] as const).map(([k, name], i) => <label key={k}><input type="radio" name="kind" value={k} defaultChecked={!i} /><span>{name}</span></label>)}</div>
            <div className="cols"><label className="f"><span>تعداد</span><input name="n" inputMode="numeric" required defaultValue={faDigits(100)} /></label><label className="f"><span>یادداشت</span><input name="note" maxLength={120} autoComplete="off" /></label></div>
            <button className="btn wide" type="submit">ساختن فایل چاپ</button>
          </Act>
        </Sheet>
      )}</Top>
      <Tabs guide="club-tabs" base="/clinic/club" now={view} items={[["members", "اعضا"], ["cards", "کارت‌ها"], ["gifts", <>هدیه‌ها{wait > 0 && <b className="n">{faDigits(wait)}</b>}</>], ...(boss ? [["rules", "قانون‌ها"]] as [string, string][] : [])] as [string, React.ReactNode][]} />
      {view === "members" && <MembersView />}
      {view === "cards" && <Cards />}
      {view === "gifts" && <Gifts s={s} />}
      {view === "rules" && <RulesView />}
    </>
  );

  async function MembersView() {
    const [n, list] = await Promise.all([boss ? clubNumbers(db) : null, membersList(db, s)]);
    const ours = n && share(n.back), rest = n && share(n.backRest);
    return (
      <div data-guide="club-members">
        {n && (
          <dl className="strip" data-guide="club-numbers">
            <div><dt>عضو</dt><dd>{faDigits(n.members)}</dd></div>
            <div title="اعتباری که دست اعضاست و هنوز خرج نشده"><dt>اعتبار خرج‌نشده</dt><dd>{money(n.owed)}</dd></div>
            <div title="تا ۴۵ روز دیگر"><dt>رو به پایان</dt><dd>{money(n.ending)}</dd></div>
            <div title="در سه ماه گذشته"><dt>خرج‌شده</dt><dd>{money(n.used)}</dd></div>
            <div title={rest === null ? undefined : `بقیه ${faDigits(rest)}٪`}><dt>به‌موقع برگشتند</dt><dd>{ours === null ? "نامشخص" : <>{faDigits(ours)}٪{rest !== null && <i>بقیه {faDigits(rest)}٪</i>}</>}</dd></div>
          </dl>
        )}
        <Members first={list} />
      </div>
    );
  }
  async function Cards() {
    const all = await cardBatches(db), sample = qrOf("https://www.dr-maryam.com/c/sample000000");
    return (
      <>
        <Panel guide="club-card" title="خواندن کارت"><OpenCard /></Panel>
        <Panel guide="club-batches" title="سفارش‌ها" className="flush">
          {all.length ? <ul className="batches">{all.map((b) => (
            <li key={b.id}><Face shapes={front(b.design, b.kind === "gift")} label="روی کارت" /><Face shapes={back(b.design, "00000000", sample, b.kind === "gift")} label="پشت کارت" />
              <span><b>{faDigits(b.n)} کارت {b.kind === "gift" ? "هدیه" : "عضویت"}</b><small>{dayDate(today(b.at))}{b.note && `، ${b.note}`}</small></span><span className="soft">{faDigits(b.given)} داده شده</span>
              {boss && <span className="do"><a className="btn ghost small" href={`/clinic/cards/${b.id}`} download>فایل چاپ</a><a className="text" href={`/clinic/cards/${b.id}?list=1`} download>فهرست</a></span>}</li>
          ))}</ul> : <Empty>هنوز کارتی سفارش داده نشده است.</Empty>}
        </Panel>
      </>
    );
  }
  async function RulesView() {
    if (!boss) redirect("/clinic/club");
    const paid = await many<{ item: string | null; n: number }>(db, `select t.item, sum(c.toman * least(1, m.n::numeric / b.n))::bigint as n from (select visit_id, sum(toman) as n from clinic.payments where void_at is null and method <> 'credit' and day >= $1::date - 90 and visit_id is not null group by 1 having sum(toman) > 0) m
      join (select visit_id, sum(toman) as n from clinic.charges where void_at is null group by 1) b on b.visit_id = m.visit_id join clinic.charges c on c.visit_id = m.visit_id and c.void_at is null left join clinic.treatments t on t.id = c.treatment_id group by 1`, [today()]);
    const by: Record<string, number> = {};
    for (const x of paid) { const g = (x.item && groupOf(x.item)) || OTHER; by[g] = (by[g] ?? 0) + x.n; }
    return <Rules rules={rules} was={markOf(rules)} paid={by} all={(await whatIf(db, rules)).paid} days={(["karaj", "tehran"] as const).flatMap((o) => offices[o].days.map((d) => ({ key: `${o}.${d}`, name: week.find((w) => w.day === d)!.full })))} />;
  }
}
