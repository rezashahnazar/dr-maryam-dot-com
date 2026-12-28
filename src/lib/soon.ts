/**
 * The public pages stay up when the database does not: they are made without what could not be read, and offer the
 * phones, the addresses and the treatments. Such a page is made again in half a minute instead of ten.
 */
import { unstable_cache } from "next/cache";
import { notFound } from "next/navigation";
import { cache } from "react";
import { note } from "./note";

const seen = cache(() => ({ away: false }));
/** A page's own time to live is the shortest of whatever it asked for. This asks for half a minute and keeps nothing. */
const soon = () => unstable_cache(async () => 0, ["soon"], { revalidate: 30 })().then(() => {}, () => {});
export async function orElse<T>(what: string, reading: Promise<T>, other: T): Promise<T> {
  try { return await reading; } catch (e) {
    note(what, e);
    seen().away = true;
    await soon();
    return other;
  }
}
/** A page with nothing to show does not exist, unless nobody could look. Then its last good copy stays, and no search engine is told that it is gone. */
export function nothingHere(): never {
  if (seen().away) throw new Error("The database could not be asked");
  notFound();
}
