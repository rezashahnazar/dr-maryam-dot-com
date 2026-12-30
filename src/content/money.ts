/** The words of the books: ways to pay, kinds of spending, places where money is, and what is worth a look. */
export const methods = { pos: "کارت‌خوان", card: "کارت به کارت", cash: "نقد" } as const;
export type Method = keyof typeof methods;
/** Every way a bill was settled. Credit is not money, so it is in no till, no daily count and no income. */
export const methodName: Record<Method | "credit", string> = { ...methods, credit: "اعتبار باشگاه" };
export const isMethod = (v: string): v is Method => Object.hasOwn(methods, v);

export const expenseKinds = { rent: "اجاره", salary: "حقوق", stock: "خرید مواد", supplies: "ملزومات", device: "دستگاه", bills: "قبض", ads: "تبلیغات", tax: "مالیات و عوارض", bank: "کارمزد بانک", other: "دیگر" } as const;
export type ExpenseKind = keyof typeof expenseKinds;
export const isExpenseKind = (v: string): v is ExpenseKind => Object.hasOwn(expenseKinds, v);
export const periods = { once: "یک‌بار", month: "هر ماه", quarter: "هر سه ماه", year: "هر سال" } as const;
export type Period = keyof typeof periods;

/** `box` is the small cash the assistants buy tea and paper from. */
export const accountKinds = { pos: "کارت‌خوان", card: "کارت بانکی", cash: "صندوق نقد", box: "تنخواه" } as const;
export type AccountKind = keyof typeof accountKinds;

/** What the doctor should hear of. Each says what happened and never why someone is a patient. */
export const eventNames = {
  void: "پرداختی خط خورد", refund: "پول برگردانده شد", discount: "تخفیف داده شد", difference: "صندوق با ثبت‌ها فرق داشت", late: "پس از بستن روز، پرداختی ثبت شد", undo: "پرداختی همان لحظه برگشت",
  drawer: "پول نقد زیادی در صندوق مانده", expense: "هزینه‌ی بزرگی ثبت شد", month: "عددهای ماه بسته‌شده عوض شده", bank: "پرداختی در صورت‌حساب بانک نیست", deposit: "پیش‌پرداختی برای نوبت لغوشده مانده", budget: "بودجه رو به پایان است", wrong: "روش یک پرداخت اصلاح شد",
} as const;
export type EventKind = keyof typeof eventNames;

/** On a receipt, unless its patient asks for the names of the treatments. */
export const NEUTRAL = "خدمات پزشکی مطب", VISIT = "ویزیت", GIFT = "کارت هدیه", OPENING = "مانده از پیش";
