import type { Lang } from "@/content/lang";
import { officeIds } from "@/content/practice";
import type { PriceItem } from "@/content/price-list";
import { officeIn } from "@/content/said";
import { words } from "@/content/words";
import { toman, type Prices } from "@/lib/prices";

export function PriceTable({ lang, items, prices, label }: { lang: Lang; items: readonly PriceItem[]; prices: Prices; label: string }) {
  const { service, none } = words[lang];
  return (
    <table className="ptable" aria-label={label}>
      <thead>
        <tr>
          <th scope="col">{service}</th>
          {officeIds.map((id) => <th scope="col" key={id} className="n">{officeIn(lang, id).name}</th>)}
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
              return <td key={id} className="n">{n == null ? (lang === "fa" ? <span aria-label={none}>—</span> : <span className="none">{none}</span>) : toman(n, lang)}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
