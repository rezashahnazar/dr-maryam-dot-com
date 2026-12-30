import type { Why } from "@/client/reach";

/** What the clinic app and the patient's page say when an answer did not come. Each one says what happened and what to do next. */
export const trouble: Record<Why, string> = {
  offline: "اینترنت وصل نیست. چیزی که اینجا گذاشته‌اید می‌ماند. وقتی وصل شد، دوباره بزنید.",
  slow: "جوابی نرسید، شاید اینترنت کند است. چیزی که اینجا گذاشته‌اید می‌ماند. دوباره بزنید.",
  server: "مشکل از طرف ماست. چیزی که اینجا گذاشته‌اید می‌ماند. چند لحظه بعد دوباره بزنید.",
  out: "از برنامه خارج شده‌اید. وارد شوید و دوباره بزنید.",
  many: "تلاش‌های زیادی انجام شد. کمی بعد دوباره امتحان کنید.",
  refused: "انجام نشد. دوباره امتحان کنید.",
};
