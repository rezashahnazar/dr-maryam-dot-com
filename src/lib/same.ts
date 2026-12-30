/** Two people with the same form open. Whoever saves second is told, instead of quietly undoing what the first one did. */
import { Refused } from "./refused";
import { sha } from "./staff";

/** A short mark of what a form showed when it was opened. */
export const markOf = (...x: unknown[]) => sha(JSON.stringify(x)).slice(0, 16);
export function stillSame(was: string, ...now: unknown[]) {
  if (was && was !== markOf(...now)) throw new Refused("از وقتی این صفحه را باز کرده‌اید، کس دیگری همین‌ها را عوض کرده است و چیزی ذخیره نشد. اگر نوشته‌ی بلندی دارید کپی کنید، بعد صفحه را تازه کنید.");
}
