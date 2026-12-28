/** The time limits in a signed plan: read exactly, or not at all. */
import { describe, expect, it } from "vitest";
import { courseOf, limitIn } from "@/lib/course";

const SIGNED = new Date("2026-12-28T14:00:00Z"); // 17:30 in Tehran
const h = (iso: string) => Date.parse(`${iso}+03:30`), at = (s: string) => limitIn(s, SIGNED)?.end ?? null;

describe("a plan that knows the time", () => {
  it.each([
    ["تا فردا ورزش نکنید.", h("2026-12-30T00:00:00")], ["تا امشب صورتتان را نشویید", h("2026-12-29T00:00:00")], ["تا پس‌فردا آرایش نکنید", h("2026-12-31T00:00:00")],
    ["چهار ساعت دراز نکشید.", h("2026-12-28T21:30:00")], ["تا ۴ ساعت دراز نکشید", h("2026-12-28T21:30:00")], ["تا دو روز سونا و استخر نروید", h("2026-12-31T00:00:00")], ["تا یک هفته لیزر نکنید", h("2027-01-05T00:00:00")], ["تا 14 روز ماساژ صورت نگیرید", h("2027-01-12T00:00:00")], ["تا سه روز از آفتاب دوری کنید", h("2027-01-01T00:00:00")], ["تا ده روز این پماد را بزنید", h("2027-01-08T00:00:00")],
  ])("%s", (s, end) => expect(at(s)).toBe(end));
  it.each([
    "ضدآفتاب را هر دو ساعت تکرار کنید.", "روزی دو بار کرم بزنید", "مراجعه‌ی بعدی برای بررسی، دو هفته‌ی دیگر است.", "دو تا سه روز ورزش نکنید", "بعد از دو روز آرایش کنید", "اگر تا سه روز ورم داشتید تماس بگیرید", "نتیجه تا دو هفته دیده می‌شود", "تا دو روز ورزش و تا یک هفته سونا نروید", "تا دو سه روز نخوابید روی صورت", "ورزش نکنید", "امروز بوتاکس انجام شد", "حدود سه روز ورم طبیعی است", "تا دو ماه لیزر نکنید", "", "سه‌شنبه ورزش نکنید",
  ])("has no clock: %s", (s) => expect(limitIn(s, SIGNED)).toBeNull());
  it("never ends sooner than her words, whatever the hour she signed", () => {
    for (let k = 0; k < 48; k++) { const s = new Date(SIGNED.getTime() + k * 1_800_000); expect(limitIn("تا فردا ورزش نکنید", s)!.end - s.getTime()).toBeGreaterThanOrEqual(24 * 3_600_000); expect(limitIn("تا سه روز ورزش نکنید", s)!.end - s.getTime()).toBeGreaterThanOrEqual(72 * 3_600_000); }
  });
  it("keeps her words and her order, and changes nothing", () => {
    const body = "تا فردا ورزش نکنید و روی پیشانی دراز نکشید.\nضدآفتاب را هر دو ساعت تکرار کنید.\n\nچهار ساعت دراز نکشید. مراجعه‌ی بعدی دو هفته‌ی دیگر است.";
    const c = courseOf(body, SIGNED);
    expect(c.map((x) => Boolean(x.limit))).toEqual([true, false, true, false]);
    expect(c.map((x) => x.text).join(" ")).toBe(body.replace(/\n+/g, " "));
  });
});
