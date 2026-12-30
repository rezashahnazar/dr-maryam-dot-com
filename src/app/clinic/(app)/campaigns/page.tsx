import { notFound, redirect } from "next/navigation";
import { campaignKind, campaignKinds, seasons } from "@/content/campaigns";
import { doctor, officeIds, offices } from "@/content/practice";
import { may } from "@/lib/ai";
import { allCampaigns, campaignOf, goTo, ideas, lift, listeners, reach, results, troubles, WINDOW, type Campaign, type Result } from "@/lib/campaigns";
import { clubRules } from "@/lib/club";
import { addDays, dayDate, faDigits, longDay, near, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { isHub } from "@/lib/hub";
import { mailOn } from "@/lib/mail";
import { demo } from "@/lib/mode";
import { ORIGIN } from "@/lib/origin";
import { allPieces } from "@/lib/pieces";
import { closuresFrom, openDaysOf } from "@/lib/schedule";
import { campaignDrop, campaignNew, campaignStop } from "../../actions";
import { need } from "../../session";
import { CampaignEdit } from "../../ui/campaign";
import { Act, Sheet } from "../../ui/client";
import { Empty, Hidden, money, Panel, Top } from "../../ui/parts";
import { markOf } from "@/lib/same";

const n = (x: number) => faDigits(x);
const state = (c: Campaign) => (c.state === "draft" ? "پیش‌نویس" : c.state === "on" ? "روشن" : c.state === "stopped" ? `بسته شد، ${near(today(c.ended_at!))}` : near(today(c.signed_at!)));
export default async function Campaigns({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await need(), q = await searchParams, db = pool();
  if (s.role === "assistant") redirect("/clinic");
  if (isHub()) return <><Top title="کمپین‌ها" /><Panel title="از سایت"><div className="stack"><p>ایمیل‌ها از سایت فرستاده می‌شوند. کمپین‌ها را آنجا بسازید و ببینید.</p><div className="do start"><a className="btn" href={`${ORIGIN}/clinic/campaigns`}>باز کردن در سایت</a></div></div></Panel></>;
  if (q.id) return <One id={q.id} />;
  const [list, say, people, done, pieces, closed] = await Promise.all([allCampaigns(db), ideas(db), listeners(db), results(db), allPieces(db), closuresFrom(db)]);
  const by = new Map(done.map((r) => [r.id, r])), now = list.filter((c) => c.state === "draft" || c.state === "on"), past = list.filter((c) => !now.includes(c)), all = done.reduce((a, r) => ({ sent: a.sent + r.sent, came: a.came + r.came }), { sent: 0, came: 0 });
  const days = officeIds.flatMap((o) => openDaysOf(o, closed, addDays(today(), 1), 5).map((d) => ({ d, o }))).sort((a, b) => (a.d < b.d ? -1 : 1));
  const mine = (
        <Panel guide="camp-list" title="کمپین‌های من" className="flush">
          {now.length ? <ul className="camps">{now.map((c) => <CampRow key={c.id} c={c} r={by.get(c.id)} />)}</ul> : <Empty>هنوز کمپینی روشن نیست. از پیشنهادها شروع کنید.</Empty>}
          {past.length > 0 && <details className="fold"><summary><b>گذشته</b><span>{n(past.length)}</span></summary><ul className="camps">{past.map((c) => <CampRow key={c.id} c={c} r={by.get(c.id)} />)}</ul></details>}
        </Panel>
  );
  const next = (
        <Panel guide="camp-ideas" title="حالا به چه کسی خبر بدهیم؟" className="flush">
          {say.length ? <ul className="ideas">{say.slice(0, 5).map((x) => <li key={x.key}><span><b>{x.title}</b>{x.detail && <small>{x.detail}</small>}</span><Act action={campaignNew}><Hidden kind={x.kind} office={x.about.office} day={x.about.day} slug={x.about.slug} season={x.about.season} /><button className="btn ghost small" type="submit">آماده شود</button></Act></li>)}</ul> : <Empty>فعلاً پیشنهادی نیست. وقتی بیمار و نوبت ثبت شود، پیشنهادها اینجا می‌آید.</Empty>}
        </Panel>
  );
  return (
    <>
      <Top title="کمپین‌ها" guide="camp-top">
        <Sheet label="کمپین تازه" title="کمپین تازه" className="btn">
          <ul className="kinds">{campaignKinds.filter((k) => k.id !== "quiet" && k.id !== "season").map((k) => <li key={k.id}><Act action={campaignNew}><Hidden kind={k.id} /><button type="submit" disabled={k.id === "read" && !pieces.some((p) => p.published_at)}><b>{k.name}</b><small>{k.line}</small></button></Act></li>)}</ul>
          <details className="more"><summary>پر کردن روز خلوت</summary><ul className="kinds">{days.map(({ d, o }) => <li key={d + o}><Act action={campaignNew}><Hidden kind="quiet" day={d} office={o} /><button type="submit"><b>{longDay(d)}</b><small>{offices[o].name}</small></button></Act></li>)}</ul></details>
          <details className="more"><summary>نکته‌ی فصل</summary><ul className="kinds">{seasons.map((x) => <li key={x.id}><Act action={campaignNew}><Hidden kind="season" season={x.id} /><button type="submit"><b>{x.name}</b></button></Act></li>)}</ul></details>
        </Sheet>
      </Top>
      {!mailOn() && !demo() && <p className="notice">فرستادن ایمیل هنوز روشن نیست. کمپین را می‌شود آماده کرد.</p>}
      <dl className="strip" data-guide="camp-numbers">
        <div title="کسانی که ایمیل دارند و خبر خواسته‌اند"><dt>خبر می‌خواهند</dt><dd>{n(people.news)}<i>از {n(people.all)}</i></dd></div>
        <div><dt>ایمیل فرستاده شد</dt><dd>{n(all.sent)}</dd></div>
        <div title={`تا ${n(WINDOW)} روز بعد از ایمیل`}><dt>بعد از ایمیل آمدند</dt><dd>{n(all.came)}</dd></div>
        <div title="در سه ماه گذشته"><dt>دیگر نخواستند</dt><dd>{n(people.left)}</dd></div>
      </dl>
      <div className="two">
        {now.length ? <>{mine}{next}</> : <>{next}{mine}</>}
      </div>
    </>
  );

  async function One({ id }: { id: string }) {
    const c = await campaignOf(db, id);
    if (!c) notFound();
    const k = campaignKind(c.kind)!, back = <a className="btn ghost" href="/clinic/campaigns">همه</a>;
    if (c.state !== "draft") {
      const r = (await results(db, id))[0], extra = r ? lift(r) : null;
      return (
        <>
          <Top title={c.name} sub={`${k.line}، ${state(c)}`}>{back}{c.state === "on" && <Act action={campaignStop} stay><Hidden id={id} /><button className="btn" type="submit">بستن</button></Act>}</Top>
          {r ? (
            <>
              <dl className="strip"><div><dt>ایمیل گرفتند</dt><dd>{n(r.sent)}</dd></div><div><dt>لینک را باز کردند</dt><dd>{n(r.opened)}</dd></div><div><dt>نوبت گرفتند</dt><dd>{n(r.booked)}</dd></div><div><dt>آمدند</dt><dd>{n(r.came)}</dd></div></dl>
              <dl className="strip"><div title={`از کسانی که آمدند، تا ${n(WINDOW)} روز بعد از ایمیل`}><dt>دریافتی از آن‌ها</dt><dd>{money(r.income)}</dd></div>{c.gift && <div><dt>هدیه‌ی خرج‌شده</dt><dd>{money(r.gifts)}</dd></div>}<div title="با مقایسه با کسانی که ایمیل نگرفتند"><dt>اثر خود ایمیل</dt><dd>{extra === null ? "هنوز زود است" : extra > 0 ? `${n(extra)} ویزیت بیشتر` : "دیده نشد"}</dd></div><div><dt>دیگر نخواستند</dt><dd>{n(r.left)}</dd></div></dl>
            </>
          ) : <p className="notice">هنوز کسی در این گروه نبوده است. برنامه هر صبح دوباره نگاه می‌کند.</p>}
          <section className="letter-view slim"><b>{c.subject}</b>{c.body.split(/\n{2,}/).map((x, i) => <p key={i}>{x}</p>)}{c.gift && <p>{money(c.gift)} تومان اعتبار، {n(c.gift_days ?? 30)} روز</p>}<p className="soft">امضا: {c.by}، {dayDate(today(c.signed_at!))}</p></section>
        </>
      );
    }
    const [r, ai, rules] = await Promise.all([reach(db, c), may(db, "campaign"), clubRules(db)]), wrong = troubles(c);
    const why = [r.noEmail && `${n(r.noEmail)} نفر ایمیل ندارند`, r.silent && `${n(r.silent)} نفر خبر نخواسته‌اند`, r.recent && `${n(r.recent)} نفر تازه ایمیل گرفته‌اند`].filter(Boolean) as string[];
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
function CampRow({ c, r }: { c: Campaign; r?: Result }) {
  return <li><a href={`/clinic/campaigns?id=${c.id}`}><span><b>{c.name}</b><small className={c.state === "on" ? "on" : ""}>{state(c)}</small></span>{r && <span className="soft">{n(r.sent)} ایمیل، {n(r.came)} نفر آمدند</span>}</a></li>;
}
