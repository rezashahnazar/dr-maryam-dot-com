import { campaignKind, campaignKinds, isJourney, seasons, type JourneyId } from "@/content/campaigns";
import { doctor, officeIds, offices } from "@/content/practice";
import { may } from "@/lib/ai";
import { allCampaigns, goTo, ideas, journeys, lift, listeners, results, timesFor, WINDOW, type Campaign, type Journey, type Result } from "@/lib/campaigns";
import { clubRules } from "@/lib/club";
import { addDays, dayDate, faDigits, longDay, near, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { stopped } from "@/lib/growth";
import { mailOn } from "@/lib/mail";
import { demo } from "@/lib/mode";
import { allPieces } from "@/lib/pieces";
import { markOf } from "@/lib/same";
import { closuresFrom, offers, openDaysOf } from "@/lib/schedule";
import type { Staff } from "@/lib/staff";
import { campaignNew, campaignStop } from "../../actions";
import { Act, Sheet } from "../client";
import { Empty, Hidden, money, Panel, Top } from "../parts";
import { JourneyEdit } from "./client";
import { effect } from "./home";

const n = (x: number) => faDigits(x);
const word: Record<string, string> = { on: "روشن", stopped: "خاموش", draft: "پیش‌نویس" };
const state = (c: Campaign) => (c.state === "draft" ? "پیش‌نویس" : c.state === "on" ? "روشن" : c.state === "stopped" ? `بسته شد، ${near(today(c.ended_at!))}` : near(today(c.signed_at!)));
/** What came of it, in the same words for a letter that goes once and one that goes by itself. */
export function Results({ r, gift }: { r: Result; gift?: boolean }) {
  const extra = lift(r);
  return (
    <>
      <dl className="strip"><div><dt>ایمیل گرفتند</dt><dd>{n(r.sent)}</dd></div><div><dt>لینک را باز کردند</dt><dd>{n(r.opened)}</dd></div><div><dt>نوبت گرفتند</dt><dd>{n(r.booked)}</dd></div><div><dt>آمدند</dt><dd>{n(r.came)}</dd></div></dl>
      <dl className="strip"><div title={r.held ? `${n(r.heldCame)} از ${n(r.held)} نفری که ایمیل نگرفتند، خودشان آمدند` : "با مقایسه با کسانی که ایمیل نگرفتند"}><dt>اثر خود ایمیل</dt><dd>{effect(extra)}</dd></div><div title={`از کسانی که آمدند، تا ${n(WINDOW)} روز بعد از ایمیل`}><dt>دریافتی از آن‌ها</dt><dd>{money(r.income)}</dd></div>{gift && <div><dt>هدیه‌ی خرج‌شده</dt><dd>{money(r.gifts)}</dd></div>}<div><dt>دیگر نخواستند</dt><dd>{n(r.left)}</dd></div></dl>
    </>
  );
}
const Row = ({ c, r }: { c: Campaign; r?: Result }) => <li><a href={`/clinic/campaigns?id=${c.id}`}><span><b>{c.name}</b><small className={c.state === "on" ? "on" : ""}>{state(c)}</small></span>{r && <span className="soft">{n(r.sent)} ایمیل، {n(r.came)} نفر آمدند</span>}</a></li>;

export async function Letters({ s }: { s: Staff }) {
  const db = pool(), done = await results(db), [js, all, say, people, off] = await Promise.all([journeys(db, done), allCampaigns(db), ideas(db), listeners(db), stopped(db)]);
  const once = all.filter((c) => !c.standing), by = new Map(done.map((r) => [r.id, r])), now = once.filter((c) => c.state === "draft" || c.state === "on"), past = once.filter((c) => !now.includes(c)), next = say.filter((x) => !campaignKind(x.kind)!.standing);
  const running = js.filter((j) => j.row?.state === "on").length;
  return (
    <>
      {off && <p className="notice">همه‌ی ایمیل‌های خبر و پیشنهاد متوقف است.<a href="/clinic/growth?view=control">کنترل</a></p>}
      {!mailOn() && !demo() && <p className="notice">فرستادن ایمیل هنوز روشن نیست. متن‌ها را می‌شود آماده کرد.</p>}
      <Panel guide="growth-journeys" title="ایمیل‌های خودکار" side={<span>{running ? `${n(running)} روشن` : "هیچ‌کدام روشن نیست"}</span>} className="flush">
        <ul className="journeys">{js.map((j) => { const k = campaignKind(j.kind)!, on = j.row?.state === "on"; return <li key={j.kind} className={on ? "on" : ""}><a href={`/clinic/growth?view=letters&journey=${j.kind}`}><i aria-hidden="true" /><span><b>{k.name}</b><small>{k.line}</small></span><span className="soft">{j.result.sent ? `${n(j.result.sent)} ایمیل، ${n(j.result.came)} نفر آمدند` : ""}</span><em>{word[j.row?.state ?? ""] ?? "خاموش"}</em></a></li>; })}</ul>
      </Panel>
      <div className="two">
        <Panel guide="camp-list" title="کمپین‌ها" className="flush">
          {now.length ? <ul className="camps">{now.map((c) => <Row key={c.id} c={c} r={by.get(c.id)} />)}</ul> : <Empty>کمپین، یک ایمیل است که یک بار به یک گروه می‌رود.</Empty>}
          {past.length > 0 && <details className="fold"><summary><b>گذشته</b><span>{n(past.length)}</span></summary><ul className="camps">{past.map((c) => <Row key={c.id} c={c} r={by.get(c.id)} />)}</ul></details>}
        </Panel>
        <Panel guide="camp-ideas" title="برای این روزها" className="flush">
          {next.length ? <ul className="ideas">{next.slice(0, 4).map((x) => <li key={x.key}><span><b>{x.title}</b><small>{x.detail || `به ${n(x.fit)} نفر می‌رسد`}</small></span><Act action={campaignNew}><Hidden kind={x.kind} office={x.about.office} day={x.about.day} slug={x.about.slug} season={x.about.season} /><button className="btn ghost small" type="submit">آماده شود</button></Act></li>)}</ul> : <Empty>فعلاً پیشنهادی نیست.</Empty>}
          <p className="line heard-by" data-guide="camp-numbers"><span title="کسانی که ایمیل دارند و خبر خواسته‌اند">خبر می‌خواهند</span><b>{n(people.news)}<small> از {n(people.all)}</small></b></p>
        </Panel>
      </div>
    </>
  );
}
/** A campaign of any kind, from the head of the page. Groups are chosen on their own page. */
export async function NewCampaign() {
  const [pieces, closed] = await Promise.all([allPieces(pool()), closuresFrom(pool())]), days = officeIds.flatMap((o) => openDaysOf(o, closed, addDays(today(), 1), 5).map((d) => ({ d, o }))).sort((a, b) => (a.d < b.d ? -1 : 1));
  return (
    <Sheet label="کمپین تازه" title="کمپین تازه" className="btn">
      <ul className="kinds"><li><a href="/clinic/growth?view=groups"><b>به یک گروه</b><small>از میان گروه‌ها انتخاب کنید</small></a></li>{campaignKinds.filter((k) => !k.standing && !["quiet", "season", "group"].includes(k.id)).map((k) => <li key={k.id}><Act action={campaignNew}><Hidden kind={k.id} /><button type="submit" disabled={k.id === "read" && !pieces.some((p) => p.published_at)}><b>{k.name}</b><small>{k.line}</small></button></Act></li>)}</ul>
      <details className="more"><summary>پر کردن روز خلوت</summary><ul className="kinds">{days.map(({ d, o }) => <li key={d + o}><Act action={campaignNew}><Hidden kind="quiet" day={d} office={o} /><button type="submit"><b>{longDay(d)}</b><small>{offices[o].name}</small></button></Act></li>)}</ul></details>
      <details className="more"><summary>نکته‌ی فصل</summary><ul className="kinds">{seasons.map((x) => <li key={x.id}><Act action={campaignNew}><Hidden kind="season" season={x.id} /><button type="submit"><b>{x.name}</b></button></Act></li>)}</ul></details>
    </Sheet>
  );
}

const first: Record<JourneyId, string> = { welcome: "فردای اولین ویزیت", second: "یک ماه بعد", due: "ده روز مانده", late: "دو هفته بعد از وقتش", lapsed: "بعد از شش ماه", birthday: "روز سالگرد", friend: "سه هفته بعد" };
export async function OneJourney({ s, kind }: { s: Staff; kind: string }) {
  if (!isJourney(kind)) return <Empty>پیدا نشد.</Empty>;
  const db = pool(), k = campaignKind(kind)!, [js, ai, rules] = await Promise.all([journeys(db), may(db, "campaign"), clubRules(db)]), j = js.find((x) => x.kind === kind) as Journey, c = j.row, on = c?.state === "on";
  const free = k.times ? timesFor(await offers(db), { usual: { office: "karaj", weekday: null, part: "evening", clock: "18:00" }, office: "karaj", expected: null }, today()) : [];
  const letters = [{ after: 0, subject: c?.subject ?? k.subject, body: c?.body ?? k.body }, ...(c?.steps ?? k.steps ?? [])];
  return (
    <>
      <Top title={k.name} sub={k.line} guide="journey-top"><a className="btn ghost" href="/clinic/growth?view=letters">همه</a>{on && <Act action={campaignStop} stay><Hidden id={c.id} /><button className="btn ghost" type="submit">خاموش شود</button></Act>}</Top>
      {on && <p className="notice">روشن است، با امضای {c.by}، {dayDate(today(c.signed_at!))}.{j.inside > 0 && ` ${n(j.inside)} نفر منتظر ایمیل بعدی‌اند.`} هر کس نوبت بگیرد، جواب بدهد یا نخواهد، همان لحظه از آن بیرون می‌آید.</p>}
      {j.result.sent > 0 && <Results r={j.result} gift={Boolean(c?.gift)} />}
      <JourneyEdit key={`${kind}${c?.state ?? ""}`} doctor={s.role === "doctor"} ai={ai} club={rules.on} times={free.map((t) => `${longDay(t.day)}، ساعت ${faDigits(t.clock)}`)} shell={{ before: "سلام سارا رستگار،", button: goTo[kind], after: `مطب ${doctor.name}. زیر هر ایمیل لینکی برای قطع آن هست.`, first: first[kind] }}
        j={{ kind, was: c ? markOf(c.subject, c.body, c.steps, c.gift, c.gift_days, c.hold, c.state) : "", state: (c?.state as "draft" | "on" | "stopped" | undefined) ?? "none", letters, gift: c?.gift ?? null, giftDays: c?.gift_days ?? null, hold: c?.hold ?? 10 }} />
    </>
  );
}
