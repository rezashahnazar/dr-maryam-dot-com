import { notFound, redirect } from "next/navigation";
import { campaignKind } from "@/content/campaigns";
import { doctor } from "@/content/practice";
import { may } from "@/lib/ai";
import { campaignOf, goTo, reach, results, troubles, type Campaign } from "@/lib/campaigns";
import { clubRules } from "@/lib/club";
import { dayDate, faDigits, near, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { isHub } from "@/lib/hub";
import { campaignDrop, campaignStop } from "../../actions";
import { need } from "../../session";
import { CampaignEdit } from "../../ui/campaign";
import { Act } from "../../ui/client";
import { Results } from "../../ui/growth/letters";
import { Hidden, money, Top } from "../../ui/parts";
import { markOf } from "@/lib/same";

const n = (x: number) => faDigits(x);
const state = (c: Campaign) => (c.state === "draft" ? "پیش‌نویس" : c.state === "on" ? "روشن" : c.state === "stopped" ? `بسته شد، ${near(today(c.ended_at!))}` : near(today(c.signed_at!)));
export default async function Campaigns({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await need(), q = await searchParams, db = pool();
  if (s.role === "assistant") redirect("/clinic");
  // The list is in the room for growth. This page is one campaign.
  if (isHub() || !q.id) redirect(isHub() ? "/clinic/growth" : "/clinic/growth?view=letters");
  return <One id={q.id} />;

  async function One({ id }: { id: string }) {
    const c = await campaignOf(db, id);
    if (!c) notFound();
    const k = campaignKind(c.kind)!, back = <a className="btn ghost" href="/clinic/growth?view=letters">همه</a>;
    if (c.state !== "draft") {
      const r = (await results(db, id))[0];
      return (
        <>
          <Top title={c.name} sub={`${k.line}، ${state(c)}`}>{back}{c.state === "on" && <Act action={campaignStop} stay><Hidden id={id} /><button className="btn" type="submit">بستن</button></Act>}</Top>
          {r ? <Results r={r} gift={Boolean(c.gift)} /> : <p className="notice">هنوز کسی در این گروه نبوده است. برنامه هر صبح دوباره نگاه می‌کند.</p>}
          <section className="letter-view slim"><b>{c.subject}</b>{c.body.split(/\n{2,}/).map((x, i) => <p key={i}>{x}</p>)}{c.gift && <p>{money(c.gift)} تومان اعتبار، {n(c.gift_days ?? 30)} روز</p>}<p className="soft">امضا: {c.by}، {dayDate(today(c.signed_at!))}</p></section>
        </>
      );
    }
    const [r, ai, rules] = await Promise.all([reach(db, c), may(db, "campaign"), clubRules(db)]), wrong = troubles(c);
    const why = [r.noEmail && `${n(r.noEmail)} نفر ایمیل ندارند`, r.silent && `${n(r.silent)} نفر خبر نخواسته‌اند`, r.recent && `${n(r.recent)} نفر تازه ایمیل گرفته‌اند`, r.open && `${n(r.open)} نفر کار بازی دارند که اول است`].filter(Boolean) as string[];
    return (
      <>
        <Top title={c.name} sub={k.line}>{back}<Act action={campaignDrop}><Hidden id={id} /><button className="text" type="submit">پاک شود</button></Act></Top>
        <dl className="strip" data-guide="camp-reach">
          <div><dt>در این گروه</dt><dd>{n(r.all)}</dd></div>
          <div title={r.names.join("، ")}><dt>ایمیل می‌گیرند</dt><dd className={r.fit ? "hot" : ""}>{n(r.fit - r.held)}</dd></div>
          <div title="به قید قرعه ایمیل نمی‌گیرند تا اثر ایمیل معلوم شود"><dt>گروه مقایسه</dt><dd>{n(r.held)}</dd></div>
          {why.length > 0 && <div title={why.join("، ")}><dt>بقیه</dt><dd className="why">{why[0]}</dd></div>}
        </dl>
        {wrong.length > 0 && <ul className="notice bad">{wrong.map((x) => <li key={x}>{x}</li>)}</ul>}
        <CampaignEdit key={`${c.id}`} c={{ id: c.id, was: markOf(c.subject, c.body, c.gift, c.gift_days, c.hold), subject: c.subject, body: c.body, gift: c.gift, giftDays: c.gift_days, hold: c.hold, standing: c.standing }} fit={r.fit} held={r.held} doctor={s.role === "doctor"} ai={ai} club={rules.on} shell={{ before: `سلام ${r.names[0] ?? "سارا رستگار"}،`, button: goTo[c.kind], after: `مطب ${doctor.name}. زیر هر ایمیل لینکی برای قطع آن هست.` }} />
      </>
    );
  }
}
