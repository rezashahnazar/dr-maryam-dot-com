import { isOfficeId, type OfficeId } from "@/content/practice";
import { placeToday } from "@/lib/attention";
import { today } from "@/lib/days";
import { need } from "../../session";
import { Bank } from "../../ui/money/bank";
import { Day } from "../../ui/money/day";
import { Home } from "../../ui/money/home";
import { Look, Rows } from "../../ui/money/look";
import { Owed } from "../../ui/money/owed";
import { Report } from "../../ui/money/report";
import { Spent } from "../../ui/money/spent";
import { Tabs, Top } from "../../ui/parts";

/** Everyone sees the day, who owes, and what was spent. The rest is the doctor's and the administrator's. */
const all = { home: "خلاصه", day: "روز", owed: "مانده‌ها", spent: "هزینه‌ها", bank: "بانک و صندوق", report: "گزارش" } as const;
type View = keyof typeof all | "look" | "rows";
/** Where addresses from before lead. */
const old: Record<string, View> = { month: "report", practice: "report", dates: "spent" }, hers: readonly View[] = ["day", "owed", "spent", "rows"];

export default async function MoneyPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await need(), q = await searchParams, now = today(), boss = s.role !== "assistant", asked = old[q.view ?? ""] ?? q.view, plain = !q.view && (q.day || q.office) ? "day" : boss ? "home" : "day";
  const view = [...Object.keys(all), "look", "rows"].includes(asked ?? "") && (boss || hers.includes(asked as View)) ? (asked as View) : plain, tab = view === "look" ? "home" : view;
  const office: OfficeId = isOfficeId(q.office) && s.offices.includes(q.office) ? q.office : placeToday(s) ?? s.offices[0]!, day = /^\d{4}-\d{2}-\d{2}$/.test(q.day ?? "") && q.day! <= now ? q.day! : now;
  return (
    <>
      <Top title="حساب" />
      <Tabs guide="money-tabs" base="/clinic/money" now={tab} items={(Object.entries(all) as [View, string][]).filter(([k]) => boss || hers.includes(k)).map(([k, v]) => [k, k === "bank" ? <><span className="tab-long">بانک و صندوق</span><span className="tab-short">بانک</span></> : v])} />
      {view === "home" && <Home s={s} />}
      {view === "day" && <Day s={s} office={office} day={day} />}
      {view === "owed" && <Owed s={s} />}
      {view === "spent" && <Spent s={s} />}
      {view === "bank" && <Bank s={s} account={q.account} />}
      {view === "report" && <Report s={s} part={q.view === "practice" ? "practice" : q.part} at={q.at} />}
      {view === "look" && <Look s={s} />}
      {view === "rows" && <Rows s={s} q={q} />}
    </>
  );
}
