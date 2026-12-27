/** One switch stops all movement on the page. It starts stopped for people who asked their system for less motion. */
import { useSyncExternalStore } from "react";

let moving: boolean | undefined;
const listeners = new Set<() => void>();
const calm = () => matchMedia("(prefers-reduced-motion: reduce)");

const read = () => (moving ??= !calm().matches);
export function setMoving(value: boolean) {
  moving = value;
  document.documentElement.classList.toggle("still", !value);
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  const query = calm(), changed = () => setMoving(!query.matches);
  query.addEventListener("change", changed);
  return () => {
    listeners.delete(listener);
    query.removeEventListener("change", changed);
  };
}
export const useMoving = () => useSyncExternalStore(subscribe, read, () => true);
