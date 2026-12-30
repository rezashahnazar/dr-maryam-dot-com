/**
 * What stands between the clinic's records and the assistant's model. Every name, mobile, address, card and record number
 * leaves as a mark, such as [P1], and becomes itself again only here, on the way back to the person. One set of marks
 * lasts a whole conversation, so "her" in the third question is still the same [P1].
 *
 * What a person types is read against lists of ordinary words, and any word on none of them is hidden. What comes out of
 * the records is structured, so its names are known by their place; inside its free text, whatever anyone here is called
 * is looked for word by word.
 */
import { campaignKinds } from "@/content/campaigns";
import { faq } from "@/content/faq";
import { familyEnd, given, ordinary, titles } from "@/content/names";
import { guides } from "@/content/guides";
import { offices, week } from "@/content/practice";
import { priceGroups } from "@/content/price-list";
import { screens, settings } from "@/content/sections";
import { treatments } from "@/content/treatments";
import { patientScope } from "./access";
import { isNumber } from "./cardno";
import { areas as places } from "./care";
import { clockNow, latinDigits, today } from "./days";
import { isId, many, type Db } from "./db";
import { wordsIn } from "./spoken";
import type { Staff } from "./staff";

export type Mark = { /** A record's number, or a person's. */ id?: string; /** What a person reads in its place. */ text: string };
export type Marks = Record<string, Mark>;
export type Piece = string | { id: string; name: string };

const set = (...texts: readonly string[]) => new Set(texts.flatMap((t) => wordsIn(t).map((w) => w.w)));
const GIVEN = set(given), TITLES = set(titles);
const COMMON = set(ordinary, titles, ...places, ...campaignKinds.map((k) => `${k.name} ${k.line}`), ...faq(true).map((x) => `${x.q} ${x.a}`), ...guides.map((g) => `${g.title} ${g.line} ${g.steps.map((x) => `${x.title} ${x.text}`).join(" ")}`), ...Object.values(offices).map((o) => `${o.name} ${o.daysText}`), ...week.map((w) => w.full), ...priceGroups.flatMap((g) => [g.name, ...g.items.map((i) => `${i.name} ${i.note ?? ""}`)]), ...screens.map((x) => `${x.name} ${x.also ?? ""}`), ...settings.flatMap((g) => g.items.map((x) => `${x.name} ${x.also ?? ""}`)), ...treatments.map((t) => `${t.name} ${t.line}`));
const ENDS = ["هایشان", "هایش", "هایم", "هایی", "های", "ها", "شان", "مان", "تان", "ترین", "تر", "اش", "ام", "ات", "اند", "ایم", "ید", "یم", "ند", "یی", "ای", "ش", "م", "ت", "ی", "ه", "و", "ن"];
const exact = (w: string) => COMMON.has(w) || /^\d/.test(w) || !/\p{Script=Arabic}/u.test(w);
/** An ordinary word with an ending on it: "نوبتش", "فیلرها". */
const bent = (w: string) => ENDS.some((e) => w.length - e.length >= 3 && w.endsWith(e) && COMMON.has(w.slice(0, -e.length))) || (/^(?:نمی|می|ن|ب)/.test(w) && COMMON.has(w.replace(/^(?:نمی|می|ن|ب)/, "")));
/** For whoever takes names out of words that a stranger typed: a first name, a word that names whoever comes after it, and a word that names nobody. */
export const isGiven = (w: string) => GIVEN.has(w), isTitle = (w: string) => TITLES.has(w), isPlain = (w: string) => !GIVEN.has(w) && (exact(w) || bent(w));

/* numbers that point to one person, wherever they stand */
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, EMAIL = /[^\s@<>،,()]+@[^\s@<>،,()]*[^\s@<>،,().]/g, LONG = /[+۰-۹٠-٩0-9][۰-۹٠-٩0-9 \u200c-]{6,}[۰-۹٠-٩0-9]/g, DAY = /^(?:20|13|14)\d\d-\d\d-\d\d/;
const mobileIn = (raw: string) => { const d = latinDigits(raw).replace(/\D/g, "").replace(/^(?:0098|98)(?=9\d{9}$)/, "0"); return /^0?9\d{9}$/.test(d) ? (d.length === 10 ? `0${d}` : d) : null; };
/** The letter of the mark for each kind of record number. */
const LETTER: Record<string, string> = { patient_id: "P", visit_id: "V", return_id: "R", message_id: "T", checkin_id: "H", line_id: "L", batch_id: "B", product_id: "G", campaign_id: "K", article_id: "A", wait_id: "Q", question_id: "S", gift_id: "F" };
const TAG = /\[[A-Z]\d+\]/g;
type Known = { id: string | null; name: string; words: string[]; mine: boolean };

export class Veil {
  private by = new Map<string, string>();
  private n: Record<string, number> = {};
  constructor(private db: Db, private s: Staff, readonly marks: Marks = {}) {
    for (const [tag, m] of Object.entries(marks)) { this.by.set(this.key(tag[1]!, m), tag); this.n[tag[1]!] = Math.max(this.n[tag[1]!] ?? 0, Number(tag.slice(2, -1))); }
  }
  private key(letter: string, m: Mark) { return `${letter} ${m.id ?? m.text}`; }
  private put(letter: string, m: Mark) {
    const k = this.key(letter, m), old = this.by.get(k);
    if (old) return old;
    const tag = `[${letter}${(this.n[letter] = (this.n[letter] ?? 0) + 1)}]`;
    this.marks[tag] = m; this.by.set(k, tag);
    return tag;
  }
  person(id: string, name: string) { return this.put("P", { id, text: name }); }

  /** Everyone here whose name shares a word with this text. */
  private async namesIn(text: string): Promise<Known[]> {
    const words = [...new Set(wordsIn(text).map((w) => w.w))].filter((w) => w.length > 1 && !/^\d/.test(w));
    if (!words.length) return [];
    const spelled = (c: string) => `string_to_array(translate(${c}, 'آأإةؤيىك\u200c،', 'اااهوییک  '), ' ')`;
    const rows = await many<{ id: string | null; name: string; mine: boolean }>(this.db, `select n.id, n.name, n.mine from (
        select p.id::text as id, p.name, ${patientScope(this.s, 2)} as mine from clinic.patients p
        union select null, name, false from clinic.visits where patient_id is null union select null, name, false from clinic.waitlist where patient_id is null
        union select null, who, false from clinic.messages union select null, name, false from clinic.staff
      ) n where (${spelled("n.name")} && $1::text[] or (n.name ~ '[A-Za-z]' and strpos($3, n.name) > 0)) and $2::text[] is not null limit 3000`, [words, this.s.offices, text]);
    return rows.map((r) => ({ ...r, words: wordsIn(r.name).map((w) => w.w) }));
  }
  /** Whoever a run of words can only mean, if this person may see them; otherwise a name that means nobody in particular. */
  private who(run: string[], said: string, known: Known[]) {
    const fit = known.filter((k) => k.words.some((_, i) => run.every((w, j) => k.words[i + j] === w))), one = fit.find((k) => k.id);
    // The same full name on a message or a request is taken for the same person; any other is not.
    return one?.mine && fit.every((k) => k.id === one.id || (!k.id && k.words.join(" ") === one.words.join(" "))) ? this.person(one.id!, one.name) : this.put("N", { text: said });
  }
  /** `typed` is what a person wrote here: every word nobody knows is hidden. In the clinic's own texts only what may be a name is. */
  private cover(raw: string, known: Known[], typed: boolean) {
    let text = raw.replace(UUID, (x) => this.put("X", { id: x.toLowerCase(), text: "" })).replace(EMAIL, (x) => this.put("E", { text: x })).replace(LONG, (x, at: number) => {
      const m = mobileIn(x), d = latinDigits(x).replace(/\D/g, "");
      if (m) return this.put("M", { text: m });
      if (DAY.test(latinDigits(x)) || d.length < 8) return x;
      return d.length > 9 || (isNumber(d) && /(?:کارت|شماره)\S*\s*$/.test(raw.slice(Math.max(0, at - 14), at))) ? this.put("C", { text: d }) : x;
    });
    // The name of an account in a messenger is looked for as it stands.
    for (const k of known) if (/[A-Za-z]/.test(k.name)) text = text.split(k.name).join(this.put("N", { text: k.name }));
    const marked = [...text.matchAll(TAG)].map((m) => [m.index, m.index + m[0].length] as const), list = wordsIn(text).filter((w) => !marked.some(([a, b]) => w.from >= a && w.to <= b));
    const parts = new Set(known.flatMap((k) => k.words)), hidden: (string | null)[] = list.map(() => null), said = (i: number, j: number) => text.slice(list[i]!.from, list[j]!.to);
    // Next to each other: nothing between them but a space or a half space.
    const joined = (i: number) => i > 0 && i < list.length && /^[\s\u200c]*$/.test(text.slice(list[i - 1]!.to, list[i]!.from));
    // Two words or more that stand together in somebody's name, the longest first.
    for (let i = 0; i < list.length; i++) for (let j = Math.min(list.length - 1, i + 4); j > i; j--) {
      const run = list.slice(i, j + 1).map((w) => w.w);
      if (run.some((_, k) => k > 0 && !joined(i + k)) || !known.some((k) => k.words.some((_, a) => run.every((w, b) => k.words[a + b] === w))) || run.every((w) => exact(w) && !GIVEN.has(w))) continue;
      const tag = this.who(run, said(i, j), known);
      for (let k = i; k <= j; k++) hidden[k] = k === i ? tag : "";
      i = j; break;
    }
    // Then every word by itself: a name for sure, a word nobody knows, or neither.
    const kind = list.map((): "name" | "odd" | null => null);
    for (const [i, { w }] of list.entries()) {
      if (hidden[i] !== null) continue;
      const near = joined(i) && (hidden[i - 1] !== null || kind[i - 1] !== null), titled = joined(i) && TITLES.has(list[i - 1]!.w), odd = !exact(w) && !bent(w);
      if (GIVEN.has(w) || (parts.has(w) && (odd || near)) || (near && !exact(w) && familyEnd.test(w)) || (odd && titled)) kind[i] = "name";
      else if (odd && (typed || (joined(i + 1) && ["هستم", "ام"].includes(list[i + 1]!.w)))) kind[i] = "odd";
    }
    // Neighbours are one name: "گلناز افشاری‌نیا" is not the Golnaz who is known here.
    for (let i = 0; i < list.length; i++) {
      if (kind[i] === null) continue;
      let j = i; while (j - i < 3 && joined(j + 1) && kind[j + 1] != null) j++;
      const names = kind.slice(i, j + 1).includes("name");
      hidden[i] = typed && i === j && parts.has(list[i]!.w) ? this.who([list[i]!.w], said(i, i), known) : this.put(names || !typed ? "N" : "W", { text: said(i, j) });
      for (let k = i + 1; k <= j; k++) hidden[k] = "";
      i = j;
    }
    let out = "", at = 0;
    for (const [i, w] of list.entries()) if (hidden[i] !== null) { if (hidden[i]) { out += text.slice(at, w.from) + hidden[i]; } at = w.to; }
    return latinDigits(out + text.slice(at));
  }
  async typed(text: string) { return this.cover(text, await this.namesIn(text), true); }

  /** What a tool found, with everyone and everything in it hidden. Empty fields go, times are written as people here read them. */
  async hide(value: unknown): Promise<unknown> {
    const texts: string[] = [];
    const gather = (v: unknown): void => { if (typeof v === "string") { if (/\p{Script=Arabic}/u.test(v)) texts.push(v); } else if (v && typeof v === "object" && !(v instanceof Date)) Object.values(v).forEach(gather); };
    gather(value);
    const known = await this.namesIn(texts.join(" ")), someone = (o: Record<string, unknown>) => ["mobile", "patient_id", "checkin_id", "role", "wait_id"].some((k) => k in o);
    const walk = (v: unknown, k: string, o: Record<string, unknown>): unknown => {
      if (v === null || v === undefined || v === "") return undefined;
      if (v instanceof Date) return `${today(v)} ${clockNow(v)}`;
      if (Array.isArray(v)) return v.map((x) => walk(x, k, o)).filter((x) => x !== undefined);
      if (typeof v === "object") { const x = v as Record<string, unknown>, all = Object.entries(x).flatMap(([a, b]) => { const y = walk(b, a, x); return y === undefined ? [] : [[a, y]]; }); return all.length ? Object.fromEntries(all) : undefined; }
      if (typeof v !== "string") return v;
      // An address of our own says nothing to a model, and holds a record's number.
      if (k === "page" || k === "url") return undefined;
      if (k === "patient_id" && isId(v)) return this.person(v, typeof o.name === "string" ? o.name : "");
      if (isId(v)) return this.put(LETTER[k] ?? "X", { id: v, text: "" });
      if (k === "mobile") return this.put("M", { text: v });
      if (k === "email") return this.put("E", { text: v });
      if (k === "card_number") return this.put("C", { text: v });
      if ((k === "name" || k === "from") && (k === "from" ? "channel" in o : someone(o))) return isId(o.patient_id) ? this.person(o.patient_id, v) : this.put("N", { text: v });
      return this.cover(v, known, false);
    };
    return walk(value, "", {}) ?? {};
  }

  /** Marks back into what they stand for, in something the model wrote for a tool. Null when it made one up. */
  openInput(value: unknown, k = ""): unknown {
    if (Array.isArray(value)) return value.map((x) => this.openInput(x, k));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null && v !== "").map(([a, b]) => [a, this.openInput(b, a)]));
    if (typeof value !== "string") return value;
    if (/_id$/.test(k)) { const m = this.marks[value.trim()]; if (!m?.id || (LETTER[k] ?? "X") !== value.trim()[1]) throw new UnknownMark(k, value.slice(0, 40)); return m.id; }
    for (const t of value.match(TAG) ?? []) if (!this.marks[t]) throw new UnknownMark(k, t);
    return this.open(value);
  }
  open(text: string) { return text.replace(TAG, (t) => this.marks[t]?.text ?? "").replace(/[ \t]{2,}/g, " ").trim(); }
  /** A sentence for a person, with each patient in it as a link to their record. */
  pieces(text: string): Piece[] {
    const out: Piece[] = [];
    const add = (s: string) => { if (s) { const last = out.at(-1); if (typeof last === "string") out[out.length - 1] = last + s; else out.push(s); } };
    let at = 0;
    for (const m of text.matchAll(TAG)) { add(text.slice(at, m.index)); at = m.index + m[0].length; const k = this.marks[m[0]]; if (k?.id && m[0][1] === "P") out.push({ id: k.id, name: k.text }); else add(k?.text ?? ""); }
    add(text.slice(at));
    return out;
  }
  /** What a found and hidden thing was before it was hidden, for drawing it on the screen. */
  reveal(value: unknown, k = ""): unknown {
    if (typeof value === "string") return (/_id$/.test(k) && this.marks[value]?.id) || this.open(value);
    if (Array.isArray(value)) return value.map((x) => this.reveal(x, k));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([a, v]) => [a, this.reveal(v, a)]));
    return value;
  }
}
export class UnknownMark extends Error { constructor(readonly field: string, readonly mark: string) { super(`${field}: ${mark} is not a mark from this conversation`); } }
export const bare = (text: string) => text.replace(TAG, " ");
