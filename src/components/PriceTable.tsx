import { officeIds, offices } from "@/content/practice";
import type { PriceItem } from "@/content/price-list";
import { toman, type Prices } from "@/lib/prices";

export function PriceTable({ items, prices, label }: { items: readonly PriceItem[]; prices: Prices; label: string }) {
  return (
    <table className="ptable" aria-label={label}>
      <thead>
        <tr>
          <th scope="col">خدمت</th>
          {officeIds.map((id) => <th scope="col" key={id} className="n">{offices[id].name}</th>)}
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.id}>
            <th scope="row">
              {item.name}
              {item.note && <small>{item.note}</small>}
            </th>
            {officeIds.map((id, i) => {
              const n = prices.figures[item.id]![i];
              return <td key={id} className="n">{n == null ? <span aria-label="ندارد">ندارد</span> : toman(n)}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
