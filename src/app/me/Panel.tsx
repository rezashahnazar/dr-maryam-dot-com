import lockup from "@/assets/brand/lockup-header-burgundy.svg";
import { Roll } from "@/client/roll";
import { Act, Sheet } from "@/app/clinic/ui/client";
import { Face } from "@/app/clinic/ui/cardface";
import { officeIds, offices } from "@/content/practice";
import { care, fillerWarning } from "@/content/treatments";
import { planOf } from "@/lib/ai";
import { returnKind, returnsOf, treatmentsOf } from "@/lib/care";
import { back, front } from "@/lib/cardface";
import { cardNumber } from "@/lib/cardno";
import { cardUrl, clubRules, memberOf } from "@/lib/club";
import { courseOf } from "@/lib/course";
import { dayDate, daysBetween, faDigits, longDay, near, shortDay, today } from "@/lib/days";
import { one, pool } from "@/lib/db";
import { stageOf } from "@/lib/guide";
import { comingOf, receiptsOf, type Mine } from "@/lib/me";
import { clinicalOn, demo } from "@/lib/mode";
import { ORIGIN } from "@/lib/origin";
import { careFor, intakeQuestions, isFiller, signs, wantsIntake } from "@/lib/passes";
import { qrOf } from "@/lib/qr";
import { receiptsFor } from "@/lib/receipts";
import { offers } from "@/lib/schedule";
import { bookingOpen } from "@/lib/site";
import { Before } from "../my/[token]/Before";
import { Tell } from "../my/[token]/Tell";
import { eraseMine, giftMine, goOut, joinMine, saveMine } from "./actions";
import { isTopic, topicIds, topics } from "@/content/community";
import { inviteAs } from "@/lib/club";
import { openParts } from "@/lib/community";
import { keepersOf, wardsOf } from "@/lib/families";
import { followsOf } from "@/lib/follow";
import { Asks, Family, Invite, Topics, Wards } from "./together";
import { Born } from "./enter";
import { Course } from "./course";
import { AskMine, Book, Phones, Share, Turn } from "./ui";
import { ChoiceList } from "@/app/n/choices";
import { Ring } from "@/components/Ring";
import { choicesBy, toldPatient } from "@/lib/notice-room";
import { MineBell } from "./told";

const money = (n: number) => n.toLocaleString("fa-IR");
export const Frame = ({ children, side }: { children: React.ReactNode; side?: React.ReactNode }) => <main className="me-page"><header className="me-top"><a href="/" aria-label="سایت مطب"><img src={lockup.src} alt="دکتر مریم حاجی‌بابایی" width={199} height={40} /></a>{side}</header>{children}</main>;
const Line = ({ name, value }: { name: string; value: React.ReactNode }) => <div><dt>{name}</dt><dd>{value}</dd></div>;

/** One person's page. What to do next comes first, then the card, then what the doctor wrote; everything else waits closed. */
export async function Panel({ m, token }: { m: Mine; token?: string }) {
  const db = pool(), full = m.scope === "full", health = full && clinicalOn();
  const [rules, club, open, stage] = await Promise.all([clubRules(db), memberOf(db, m.id), bookingOpen(), stageOf(db)]);
  const [next, due, plan, all, ask, paid] = await Promise.all([full ? comingOf(db, m.id) : [], health ? returnsOf(db, m.id) : [], health ? planOf(db, m.id) : undefined, health ? treatmentsOf(db, m.id) : [], health && wantsIntake(db, m.id), full ? receiptsOf(db, m.id) : []]);
  const told = await toldPatient(db, m), choices = full ? await choicesBy(db, (await one<{ news_key: string }>(db, "select news_key from clinic.patients where id = $1", [m.id]))!.news_key) : null, who = { as: "me", token } as const;
  const parts = await openParts(db), self = full && !token, [keepers, wards, follows, as] = await Promise.all([self && parts.family ? keepersOf(db, m.id) : [], self && parts.family ? wardsOf(db, m.id) : [], self && parts.topics ? followsOf(db, m.email) : [], self && parts.invite && club ? inviteAs(db, m.id) : null]);
  const slips = full && !token ? (await receiptsFor(db, m.id, officeIds, 12)).filter((r) => !r.void) : [];
  const done = all.filter((t) => !t.void_at), first = next[0], back1 = due.find((r) => !r.booked && r.kind !== "call"), times = open && (!(first && next.length > 2) || wards.length) ? await offers(db) : null;
  const fresh = done.filter((t) => daysBetween(t.day, today()) <= 14), kinds = [...new Set(fresh.map((t) => careFor(t.item)).filter((x) => x !== null))], card = club?.cards[0];
  const hidden = <input type="hidden" name="token" value={token ?? ""} />, phones = officeIds.map((o) => ({ name: offices[o].name, tel: offices[o].tel, phone: offices[o].phone }));
  const level = club?.level, step = level?.next ? Math.min(1, (club!.visits - level.visits) / (level.next.visits - level.visits)) : 1;
  return (
    <Frame side={<div className="side"><MineBell first={told} token={token} demo={demo()} />{!token && <form action={goOut}><button className="text" type="submit">خروج</button></form>}</div>}>
      <h1>{m.name}</h1>
      <div className="me-grid">
        <div>
          <Asks list={keepers} />
          <section className="now" id="next">
            {first ? (
              <>
                <small>{first.status === "new" ? "درخواست شما، منتظر تماس مطب" : "نوبت بعدی"}</small>
                <p className="big">{longDay(first.day)}{first.clock && <>، <bdi dir="ltr">{faDigits(first.clock)}</bdi></>}</p>
                <p className="soft">مطب {offices[first.office].name}، {near(first.day)}</p>
                <div className="acts"><a className="btn" href={offices[first.office].map} target="_blank" rel="noopener">مسیریابی</a><a className="btn ghost" href={`/visit/${first.id}`}>تغییر یا لغو</a></div>
                {full && <Ring who={who} at={first.status === "new" ? "booked" : "visit"} />}
              </>
            ) : (
              <>
                <small>{back1 ? (back1.kind === "review" ? "وقت بررسی" : "وقت تکرار") : "نوبت"}</small>
                <p className="big">{back1 ? `حدود ${longDay(back1.due)}` : "نوبتی ندارید"}</p>
                {back1 && <p className="soft">{near(back1.due)}</p>}
                <div className="acts"><Book offers={times} office={back1?.office ?? m.office} token={token} pair={parts.pair} /></div>
              </>
            )}
          </section>
          {(ask || full) && (
            <ul className="todo">
              {ask && <li><Sheet className="row hot" title="پیش از ویزیت" label={<><b>چند پرسش پیش از ویزیت</b><span>یک دقیقه</span></>}><Before token={token ?? ""} questions={Object.entries(intakeQuestions)} /></Sheet></li>}
              {health && <li><Sheet className="row" title="حالتان چطور است؟" label={<><b>سؤال یا مشکلی دارم</b><span>به مطب می‌رسد</span></>}><Tell token={token ?? ""} signs={Object.entries(signs)} phones={phones} /></Sheet></li>}
              {stage === "patients" && <li><Sheet className="row" title="بپرسید" label={<><b>بپرسید</b><span>{plan ? "پاسخ از برنامه‌ی شما و سایت" : "پاسخ از نوشته‌های سایت"}</span></>}><AskMine token={token} examples={[...(plan ? ["تا کی ورزش نکنم؟"] : []), ...(first ? ["نوبت بعدی من کی است؟"] : []), "مطب تهران چه روزهایی باز است؟"]} /></Sheet></li>}
            </ul>
          )}
          {wards.length > 0 && <Wards list={wards} offers={times} />}
          {plan && (
            <section className="plan" id="plan">
              <h2>برنامه‌ی شما</h2>
              <Course lines={courseOf(plan.body, plan.signed_at)} signed={plan.signed_at.getTime()} at={Date.now()} />
              <small>{plan.by}، {shortDay(today(plan.signed_at))}</small>
              {kinds.length > 0 && <details className="must"><summary>با این علامت‌ها منتظر نمانید</summary>{fresh.some((t) => isFiller(t.item)) && <p>{fillerWarning}</p>}{kinds.map((k) => <p key={k}>{care[k].urgent}</p>)}</details>}
            </section>
          )}
        </div>

        <div>
          {club && (
            <section className="club">
              {card && <Turn front={<Face shapes={front(card.design)} label="کارت باشگاه" />} back={<Face shapes={back(card.design, card.number, qrOf(cardUrl(card.code)))} label={`کارت شماره‌ی ${cardNumber(card.number)}`} />} />}
              <div className="credit"><span><small>اعتبار شما</small><b><Roll>{money(club.ready)}</Roll></b><i>تومان</i></span>{club.coming > 0 && <small>{money(club.coming)} تومان دیگر به‌زودی فعال می‌شود</small>}</div>
              {club.ending && <p className="ends">{money(club.ending.toman)} تومان تا {dayDate(club.ending.day)} مهلت دارد</p>}
              <div className="level"><p><b>{level!.name}</b>{level!.next && <span>{faDigits(Math.max(0, level!.next.visits - club.visits))} ویزیت تا {level!.next.name}</span>}</p><i><em style={{ width: `${step * 100}%` }} /></i></div>
            </section>
          )}
          {!club && rules.on && full && (
            <section className="join">
              <h2>باشگاه مطب</h2><p>بخشی از هر پرداخت به شکل اعتبار برمی‌گردد.</p>
              <Sheet label="عضو می‌شوم" title="باشگاه مطب" className="btn">
                <Act action={joinMine} className="stack">{hidden}<Born /><label className="f"><span>معرف، اگر کسی شما را فرستاده</span><input name="friend" placeholder="شماره‌ی کارت یا موبایل او" autoComplete="off" /></label><label className="check"><input type="checkbox" name="news" value="1" /><span>خبر و پیشنهاد هم برایم بفرستید</span></label><button className="btn wide" type="submit">عضویت</button></Act>
              </Sheet>
            </section>
          )}

        </div>

        <div>
          <section className="more-of">
            {first && <Book offers={times} office={m.office} token={token} pair={parts.pair} label={<Row name="نوبت دیگر" />} className="row" />}
            {next.length > 1 && <details><summary><Row name="نوبت‌های دیگر" side={faDigits(next.length - 1)} /></summary><dl>{next.slice(1).map((v) => <Line key={v.id} name={longDay(v.day)} value={<a href={`/visit/${v.id}`}>{v.clock ? faDigits(v.clock) : "منتظر تماس"}، {offices[v.office].name}</a>} />)}</dl></details>}
            {done.length > 0 && (
              <details><summary><Row name="درمان‌های من" side={faDigits(done.length)} /></summary>
                <ol className="pass">{done.map((t) => (
                  <li key={t.id}><details><summary><b>{t.name}</b><time dateTime={t.day}>{shortDay(t.day)}</time></summary>
                    <dl>{t.amount ? <Line name="مقدار" value={`${faDigits(t.amount)} ${t.unit}`} /> : null}{t.areas.length > 0 && <Line name="محل" value={t.areas.map((a) => a.area).join("، ")} />}{t.product && <Line name="محصول" value={t.product} />}{t.lot && <Line name="سری ساخت" value={<bdi dir="ltr">{t.lot}</bdi>} />}{t.expires && <Line name="انقضا" value={<bdi dir="ltr">{t.expires.slice(0, 7).replace("-", "/")}</bdi>} />}{t.code && <Line name="کد اصالت" value={<bdi dir="ltr">{t.code}</bdi>} />}</dl>
                  </details></li>
                ))}</ol>
              </details>
            )}
            {paid.length > 0 && <details><summary><Row name="پرداخت‌ها" /></summary><dl>{paid.map((r) => <Line key={`${r.day}${r.office}`} name={dayDate(r.day)} value={<>{money(r.paid)}{r.credit > 0 && <small>{money(r.credit)} با اعتبار</small>}{r.billed > r.paid + r.credit && <small className="owes">{money(r.billed - r.paid - r.credit)} مانده</small>}</>} />)}</dl>{slips.length > 0 && <ul className="slips">{slips.map((r) => <li key={r.id}><a href={`/me/receipt/${r.id}`} target="_blank" rel="noopener">رسید {r.no}</a><a href={`/me/receipt/${r.id}?names=1`} target="_blank" rel="noopener">با نام خدمات</a></li>)}</ul>}</details>}
            {self && parts.invite && <Sheet className="row" title="دعوت یک نفر" label={<Row name="دعوت یک نفر" side="تصویر و لینک آماده" />}><Invite link={club ? `${ORIGIN}/f/${club.invite}` : ORIGIN} as={as} member={Boolean(club)} thanks={club && rules.friend.giver ? money(rules.friend.giver) : null} /></Sheet>}
            {parts.gifts && <a className="row" href="/gift"><Row name="هدیه دادن" side="برای یک نفر دیگر" /></a>}
            {self && parts.family && <details id="ties"><summary><Row name="خانواده" side={keepers.some((k) => !k.asked) || wards.length ? undefined : "نوبت‌های مادر یا همسر"} /></summary><Family keepers={keepers} wards={wards} /></details>}
            {club && !(self && parts.invite) && <details><summary><Row name="دعوت دوستان" /></summary><div className="stack"><p className="soft">{rules.friend.giver ? `اولین ویزیت هر دوست، ${money(rules.friend.giver)} تومان اعتبار برای شما.` : "با این لینک، مطب می‌داند چه کسی معرف بوده است."}</p><Share url={`${ORIGIN}/f/${club.invite}`} words="مطب دکتر مریم حاجی‌بابایی" /></div></details>}
            {club && <details><summary><Row name="کارت هدیه دارم" /></summary><Act action={giftMine} className="set">{hidden}<input name="card" required inputMode="numeric" dir="ltr" placeholder="شماره‌ی کارت" aria-label="شماره‌ی کارت هدیه" autoComplete="off" /><button className="btn" type="submit">اضافه شود</button></Act></details>}
            {choices && <details id="told-what"><summary><Row name="چه خبرهایی برایم بیاید" /></summary><div className="stack"><ChoiceList c={{ key: choices.key, on: choices.on, record: true, devices: choices.devices, lang: "fa" }} />{self && parts.topics && m.email && <Topics all={topicIds.map((t) => [t, topics[t].name])} on={follows.filter(isTopic)} />}<Ring who={who} at="mine" always /></div></details>}
            {full && (
              <details><summary><Row name="اطلاعات من" /></summary><div className="stack">
                <Act action={saveMine} className="stack" stay>{hidden}{club && <Born value={club.born} />}<input type="hidden" name="news" value={m.news ? "1" : ""} />{club && <button className="btn ghost" type="submit">ذخیره</button>}</Act>
                <form method="post" action="/me/file">{hidden}<button className="btn ghost wide" type="submit">گرفتن همه‌ی اطلاعات من</button></form>
                <Sheet label="درخواست حذف اطلاعات" title="حذف اطلاعات" className="text"><p>مطب با شما تماس می‌گیرد. طبق قانون، پرونده‌ی پزشکی باید تا مدتی نگه داشته شود. بقیه حذف می‌شود.</p><Act action={eraseMine}>{hidden}<button className="btn wide" type="submit">درخواست حذف</button></Act></Sheet>
              </div></details>
            )}
            {!full && <a className="row" href="/me/in?full=1"><Row name="نوبت و پرونده‌ی من" side="ورود با موبایل" /></a>}
          </section>
        </div>
      </div>
      <footer><Phones />{demo() ? <p className="soft">نسخه‌ی نمایشی، با اطلاعات ساختگی</p> : token ? <p className="soft">این لینک فقط برای شماست. اگر آن را به کسی بدهید، همین‌ها را می‌بیند.</p> : null}</footer>
    </Frame>
  );
}
const Row = ({ name, side }: { name: string; side?: string }) => <><b>{name}</b>{side && <span>{side}</span>}</>;
