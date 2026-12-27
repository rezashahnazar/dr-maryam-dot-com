/** Signs that do not wait. Fixed words, chosen by the doctor, never by a model. */
export const signs = {
  sight: "تاری یا کم‌شدن دید",
  pain: "درد شدید یا رو به افزایش",
  colour: "سفید، کبود یا مرمری‌شدن پوست",
  breath: "تنگی نفس یا تورم صورت",
  spread: "تب، یا قرمزی و گرمی رو به گسترش",
} as const;
export type Sign = keyof typeof signs;
/** With these, the emergency department comes before the office. */
export const emergency: readonly Sign[] = ["sight", "breath"];
