import { officeIds, type OfficeId } from "@/content/practice";
import { mayWorkAt } from "./access";
import { whole } from "./books";
import { addDays, today } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { goodGtin } from "./gs1";
import { sameId } from "./ids";
import { writeExpense } from "./money";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

export type Product = { id: string; name: string; unit: string; items: string[]; low: number; gtins: string[] };
export type Batch = { id: string; product_id: string; product: string; unit: string; items: string[]; office: OfficeId; lot: string; expires: string; code: string | null; left: number; paid: number | null };
export const EXPIRY_NOTICE = 45;

export const products = (q: Q) => many<Product>(q, "select id, name, unit, items, low, gtins from clinic.products where active order by name");
/** Batches with what is left of each. Empty ones are left out unless asked for. */
export const batches = (q: Q, offices: readonly OfficeId[], all = false) =>
  many<Batch>(q, `select b.id, b.product_id, p.name as product, p.unit, p.items, b.office, b.lot, b.expires, b.code, b.paid, coalesce(sum(m.qty) filter (where m.void_at is null), 0) as left
    from clinic.batches b join clinic.products p on p.id = b.product_id left join clinic.stock_moves m on m.batch_id = b.id
    where b.office = any($1) group by b.id, p.id ${all ? "" : "having coalesce(sum(m.qty) filter (where m.void_at is null), 0) > 0"} order by p.name, b.expires`, [offices]);
export const batchOf = async (q: Q, id: string) => (isId(id) ? (await many<Batch>(q, `select b.id, b.product_id, p.name as product, p.unit, p.items, b.office, b.lot, b.expires, b.code, b.paid,
  (select coalesce(sum(qty), 0) from clinic.stock_moves m where m.batch_id = b.id and m.void_at is null) as left from clinic.batches b join clinic.products p on p.id = b.product_id where b.id = $1`, [id]))[0] : undefined);

export type Trouble = { kind: "expired" | "expiring" | "low" | "out"; office: OfficeId; product: string; unit: string; left: number; batch?: string; expires?: string };
/** What at these offices is running out, or about to expire. */
export async function stockTrouble(q: Q, offices: readonly OfficeId[], now = today()): Promise<Trouble[]> {
  const [list, all] = await Promise.all([products(q), batches(q, offices, true)]);
  const out: Trouble[] = [];
  for (const office of offices) for (const p of list) {
    const mine = all.filter((b) => b.product_id === p.id && b.office === office);
    if (!mine.length) continue;
    const usable = mine.filter((b) => b.expires >= now).reduce((n, b) => n + Math.max(0, b.left), 0);
    for (const b of mine) if (b.left > 0 && b.expires <= addDays(now, EXPIRY_NOTICE)) out.push({ kind: b.expires < now ? "expired" : "expiring", office, product: p.name, unit: p.unit, left: b.left, batch: b.id, expires: b.expires });
    if (usable <= 0) out.push({ kind: "out", office, product: p.name, unit: p.unit, left: 0 });
    else if (usable <= p.low) out.push({ kind: "low", office, product: p.name, unit: p.unit, left: usable });
  }
  return out;
}

export async function addProduct(db: Db, s: Staff, name: string, unit: string, low: number, items: string[]) {
  if (name.trim().length < 2 || !unit.trim()) throw new Refused("نام و واحد کالا را بنویسید.");
  const row = await one<{ id: string }>(db, "insert into clinic.products (id, name, unit, low, items) values ($5, $1, $2, $3, $4) on conflict do nothing returning id", [name.trim().slice(0, 80), unit.trim().slice(0, 20), low, items, sameId("product", name.trim().slice(0, 80))]);
  if (!row) throw new Refused("کالایی با این نام هست.");
  await log(db, s.id, "product.add", { detail: { name: name.trim() } });
  return row.id;
}

/** A delivery. The same lot arriving again adds to what is there. */
export async function receive(db: Db, s: Staff, d: { product: string; office: string; lot: string; expires: string; code: string; qty: number; gtin?: string; /** What was paid for it, and whether that is written down as spending too. */ paid?: number | null; spend?: boolean }) {
  mayWorkAt(s, d.office);
  const paid = s.role === "assistant" ? null : d.paid ?? null;
  if (paid !== null && whole(paid) <= 0) throw new Refused("مبلغ خرید درست نیست.");
  if (!isId(d.product) || !d.lot.trim()) throw new Refused("کالا و سری ساخت را وارد کنید.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.expires)) throw new Refused("تاریخ انقضا درست نیست.");
  if (d.expires < today()) throw new Refused("تاریخ انقضای این سری گذشته است.");
  return transaction(db, async (c) => {
    const lot = d.lot.trim().toUpperCase().slice(0, 40);
    const row = (await one<{ id: string; expires: string }>(c, `insert into clinic.batches (product_id, office, lot, expires, code, created_by, id) values ($1, $2, $3, $4, $5, $6, $7)
      on conflict (product_id, office, lot) do update set code = coalesce(clinic.batches.code, excluded.code) returning id, expires`, [d.product, d.office, lot, d.expires, d.code.trim().slice(0, 60) || null, s.id, sameId("batch", d.product, d.office, lot)]))!;
    if (row.expires !== d.expires) throw new Refused("این سری قبلاً با تاریخ انقضای دیگری ثبت شده است.");
    await c.query("insert into clinic.stock_moves (batch_id, kind, qty, staff_id) values ($1, 'in', $2, $3)", [row.id, d.qty, s.id]);
    if (paid) await c.query("update clinic.batches set paid = coalesce(paid, 0) + $2 where id = $1", [row.id, paid]);
    if (paid && d.spend) await writeExpense(c, s.id, { office: d.office, day: today(), kind: "stock", label: `خرید ${(await one<{ name: string }>(c, "select name from clinic.products where id = $1", [d.product]))!.name}`, toman: paid });
    // The number on the box belongs to one product. Scanned for another, it moves there.
    if (d.gtin && goodGtin(d.gtin)) {
      await c.query("update clinic.products set gtins = array_remove(gtins, $2) where id <> $1 and $2 = any(gtins)", [d.product, d.gtin]);
      await c.query("update clinic.products set gtins = gtins || $2::text where id = $1 and not $2 = any(gtins)", [d.product, d.gtin]);
    }
    await log(c, s.id, "stock.in", { detail: { lot, qty: d.qty } });
    return row.id;
  });
}

/** What a whole lot was bought for, when it was not known on the day it came. A treatment's material is counted from it. */
export async function priceBatch(db: Db, s: Staff, batch: string, toman: number | null) {
  if (s.role === "assistant") throw new Refused("قیمت خرید را پزشک می‌نویسد.");
  if (toman !== null && whole(toman) < 0) throw new Refused("مبلغ خرید درست نیست.");
  const b = isId(batch) ? await batchOf(db, batch) : undefined;
  if (!b) throw new Refused("این سری پیدا نشد.");
  mayWorkAt(s, b.office);
  await db.query("update clinic.batches set paid = $2 where id = $1", [batch, toman]);
  await log(db, s.id, "stock.paid", { detail: { lot: b.lot, toman } });
}

/** Throwing some away, or correcting the count after looking at the shelf. */
export async function adjust(db: Db, s: Staff, batch: string, kind: "waste" | "count", qty: number, note: string) {
  await transaction(db, async (c) => {
    if (isId(batch)) await c.query("select 1 from clinic.batches where id = $1 for update", [batch]);
    const b = await batchOf(c, batch);
    if (!b) throw new Refused("این سری پیدا نشد.");
    mayWorkAt(s, b.office);
    const delta = kind === "waste" ? -qty : Math.round((qty - b.left) * 1000) / 1000;
    if (delta === 0) return;
    if (kind === "waste" && qty > b.left) throw new Refused("بیشتر از موجودی است.");
    await c.query("insert into clinic.stock_moves (batch_id, kind, qty, note, staff_id) values ($1, $2, $3, $4, $5)", [batch, kind, delta, note.trim().slice(0, 200) || null, s.id]);
    await log(c, s.id, `stock.${kind}`, { detail: { lot: b.lot, qty: delta } });
  });
}

export type Move = { id: string; kind: "in" | "use" | "waste" | "count"; qty: number; note: string | null; at: Date; by: string | null; void_at: Date | null };
export const movesOf = (q: Q, batch: string) =>
  many<Move>(q, "select m.id, m.kind, m.qty, m.note, m.at, s.name as by, m.void_at from clinic.stock_moves m left join clinic.staff s on s.id = m.staff_id where m.batch_id = $1 order by m.at desc", [batch]);
/** Everyone who received this lot, at either office. For a recall. */
export const recipients = (q: Q, product: string, lot: string) =>
  many<{ patient_id: string; name: string; mobile: string; day: string; office: OfficeId; amount: number | null; unit: string | null }>(q, `select t.patient_id, p.name, p.mobile, t.day, t.office, t.amount, t.unit from clinic.treatments t join clinic.batches b on b.id = t.batch_id join clinic.patients p on p.id = t.patient_id
    where b.product_id = $1 and b.lot = $2 and t.void_at is null order by t.day desc, p.name`, [product, lot]);
export const otherOffice = (o: OfficeId) => officeIds.find((x) => x !== o)!;
