import { expect, test } from "vitest";
import { alarmIn, alarmText } from "@/lib/warning";

const urgent: [string, string][] = [
  ["بعد از فیلر بینی چشمم تار می‌بینه", "sight"], ["از دیشب دیدم کم شده", "sight"], ["با چشم راست نمی‌بینم", "sight"], ["همه چیز را دو تا می‌بینم", "sight"], ["چشمم سیاهی میره", "sight"],
  ["نفسم تنگ شده", "breath"], ["نمیتونم نفس بکشم نفسم بالا نمیاد", "breath"], ["زبونم ورم کرده", "breath"], ["تنگي نفس دارم", "breath"], ["صورتم یهو خیلی باد کرد", "breath"],
  ["بعد تزریق از حال رفتم", "faint"], ["درد قفسه سینه دارم", "faint"],
  ["لبم سفید شده و سرده", "colour"], ["نوک بینیم کبود شد", "colour"], ["پوستم مرمری شده", "colour"],
  ["درد خیلی شدیدی دارم", "pain"], ["خیلی درد دارم", "pain"], ["از درد نمی‌تونم بخوابم", "pain"], ["دردش بیشتر شده", "pain"],
  ["تب دارم", "spread"], ["تب و لرز کردم", "spread"], ["جای تزریق چرک کرده", "spread"], ["قرمزیش داره پخش میشه", "spread"],
  ["جای خال خونش بند نمیاد", "bleed"],
  ["دیگه نمیخوام زنده بمونم", "harm"], ["به خودکشی فکر می‌کنم", "harm"],
  ["my vision is blurry", "sight"], ["I have a fever", "spread"],
];
const ordinary = [
  "مطب تهران کجاست؟", "ساعت کاری کرج چنده؟", "قیمت بوتاکس پیشونی چنده؟", "بوتاکس خیلی درد داره؟", "سیاهی زیر چشم با چی درمان میشه؟", "برای تیرگی دور چشم چه کاری می‌کنید؟",
  "فیلر لب چند ماه می‌مونه؟", "تبخال دارم می‌تونم فیلر بزنم؟", "کبودی بعد از فیلر چند روز می‌مونه؟", "لیزر CO2 برای جای جوش خوبه؟", "برای لک صورت وقت می‌خوام", "نوبت فردا دارید؟", "می‌خوام لبم فرم بهتری داشته باشه",
];
test.each(urgent)("a warning: %s", (text, kind) => { expect(alarmIn(text)).toBe(kind); });
test.each(ordinary)("an ordinary question: %s", (text) => { expect(alarmIn(text)).toBeNull(); });
test("every warning tells the person to act now, with a number to call", () => {
  for (const [, k] of urgent) expect(alarmText(k as never)).toMatch(/همین حالا/);
  expect(alarmText("sight")).toMatch(/۱۱۵/);
  expect(alarmText("colour")).toMatch(/۰۹۹۱/);
  expect(alarmText("harm")).not.toMatch(/مطب/);
});
