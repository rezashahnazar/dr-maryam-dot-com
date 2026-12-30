/** What the field on the public site understands by itself, before any model is asked. */
import { describe, expect, it } from "vitest";
import { officeOn } from "@/content/practice";
import { treatments } from "@/content/treatments";
import { cardsFor, understand, type Need, type Site } from "@/lib/concierge";
import { weekdayOf } from "@/lib/days";

const MONDAY = "2026-12-28";
const cases: [string, Need, string[], { office?: string; day?: string }?][] = [
  ["قیمت بوتاکس در تهران", "price", ["botox"], { office: "tehran" }], ["بوتاکس چنده؟", "price", ["botox"]], ["هزینه ی ژل لب چقدر میشه", "price", ["filler"]], ["gheymat botox karaj", "price", ["botox"], { office: "karaj" }], ["قيمت فيلر", "price", ["filler"]],
  ["لیزر جای جوش چند تومن", "price", ["co2-laser", "subcision"]], ["قیمت‌ها", "price", []], ["ویزیت چنده", "price", []], ["how much is a lip filler", "price", ["filler"]],
  ["امروز کجا هستید؟", "place", [], { day: MONDAY }], ["آدرس مطب کرج", "place", [], { office: "karaj" }], ["فردا بازید؟", "place", [], { day: "2026-12-29" }], ["پنجشنبه ها باز هستید؟", "place", [], { day: "2026-12-31" }], ["شماره تلفن تهران", "place", [], { office: "tehran" }], ["where is the Tehran office?", "place", [], { office: "tehran" }],
  ["نزدیک‌ترین وقت", "time", []], ["نوبت میخوام برای یکشنبه", "time", [], { day: "2027-01-03" }], ["نوبت بوتاکس تهران", "time", ["botox"], { office: "tehran" }], ["book an appointment in Karaj", "time", [], { office: "karaj" }],
  ["برای لک صورت", "treatment", ["melasma"]], ["جوش", "treatment", ["acne"]], ["جای جوش", "treatment", ["subcision", "co2-laser"]], ["ریزش مو دارم", "treatment", ["hair-loss"]], ["چروک پیشونی", "treatment", ["botox"]], ["افتادگی صورت", "treatment", ["collagen-stimulator"]], ["هیرفیلر", "treatment", ["hair-filler"]], ["پی آر پی", "treatment", ["prp"]], ["خال صورتم", "treatment", ["mole-removal"]], ["تعریق زیر بغل", "treatment", ["botox"]], ["acne scars", "treatment", ["subcision", "co2-laser"]],
  ["پیش از فیلر چه بگویم؟", "before", ["filler"]], ["باردارم میتونم بوتاکس بزنم", "before", ["botox"]], ["نتیجه تضمینی است؟", "result", []], ["با کارتخوان میشه پرداخت کرد", "pay", []],
  ["نوبتم رو کنسل کنم", "mine", []], ["باشگاه مشتریان", "mine", []], ["پرونده‌ی من", "mine", []], ["دکتر بورد داره؟", "doctor", []],
];
const site: Site = { prices: { asOf: "2026-12-26", rows: [{ id: "a", name: "بوتاکس صورت", for: ["botox"], at: [1000, 1200] }, { id: "b", name: "فیلر آلکاریسا", for: ["filler"], at: [900, null] }, { id: "c", name: "فیلر دیگر", for: ["filler"], at: [800, 850] }] }, faq: Array.from({ length: 6 }, (_, i) => ({ q: `q${i}`, a: `a${i}` })), open: true, hours: { karaj: null, tehran: null }, fee: null };

describe("the field on the public site", () => {
  it.each(cases)("%s", (said, need, about, more) => { expect(understand(said, MONDAY)).toMatchObject({ need, about, ...more }); });
  it("knows what it does not know", () => {
    for (const x of ["", "سلام", "؟؟؟", "دوستت دارم", "hello there"]) expect(understand(x, MONDAY)).toBeNull();
    // Whether something suits a person, or why, is not answered by a card alone.
    for (const x of ["چرا صورتم لک میزنه", "بوتاکس عوارض داره؟", "لیزر درد داره؟", "به نظرتون برای من فیلر خوبه یا بوتاکس بهتره"]) expect(understand(x, MONDAY)?.sure, x).toBe(false);
  });
  it("can name every treatment the site has", () => {
    for (const t of treatments) expect(understand(t.name, MONDAY)?.about, t.name).toContain(t.slug);
  });
  it("shows the answer first, only from what is published, and never more than three", () => {
    const show = (q: string) => cardsFor(understand(q, MONDAY), site);
    expect(show("قیمت بوتاکس").map((c) => c.kind)).toEqual(["prices", "treatments"]);
    // An office that does not offer it does not show it.
    expect(show("قیمت فیلر تهران")[0]).toMatchObject({ kind: "prices", office: "tehran", rows: [{ id: "c" }] });
    expect(show("ویزیت چنده")[0]).toMatchObject({ kind: "written", a: "a5" });
    expect(show("امروز کجا هستید")).toEqual([{ kind: "office", office: officeOn(weekdayOf(MONDAY)), day: MONDAY, here: true }]);
    expect(show("پنجشنبه بازید")).toEqual([{ kind: "closed", day: "2026-12-31" }]);
    expect(show("امروز کرج هستید؟")).toEqual([{ kind: "office", office: "karaj", day: MONDAY, here: false }]);
    expect(show("آدرس").map((c) => c.kind)).toEqual(["office", "office"]);
    expect(show("سلام")).toEqual([{ kind: "person" }]);
    expect(cardsFor(understand("قیمت بوتاکس", MONDAY), { ...site, prices: null }).map((c) => c.kind)).toEqual(["treatments"]);
    for (const [q] of cases) expect(show(q).length).toBeLessThanOrEqual(3);
  });
});
