/** The time next to a time, worked out the same way in the browser and on the server. */
const minutesOf = (c: string) => Number(c.slice(0, 2)) * 60 + Number(c.slice(3)), clockOf = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** The free start just after this one, or just before it, so that two people come one after the other. */
export const beside = (times: readonly string[] | null | undefined, clock: string, minutes: number) => [minutesOf(clock) + minutes, minutesOf(clock) - minutes].filter((m) => m >= 0).map(clockOf).find((t) => times?.includes(t)) ?? null;
/** How long one visit is, read off the starts on offer: the shortest way from one to the next. */
export const stepOf = (lists: readonly (readonly string[] | null)[]) => Math.min(...lists.flatMap((l) => (l ?? []).slice(1).map((t, i) => minutesOf(t) - minutesOf(l![i]!))).filter((n) => n > 0), 120);
