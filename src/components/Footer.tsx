import cream from "@/assets/brand/lockup-header-cream.svg";
import { doctor, officeIds, offices } from "@/content/practice";
import { sitePairs } from "@/lib/gallery";
import { sitePieces } from "@/lib/pieces";
import { currentPrices } from "@/lib/pricebook";

export async function Footer() {
  return (
    <footer>
      <div className="wrap">
        <div className="f-top">
          <a className="brand" href="/" aria-label={doctor.name}>
            <img src={cream.src} alt="" width={658} height={112} loading="lazy" />
          </a>
          <div className="f-offices">
            {officeIds.map((id) => (
              <p key={id}>
                <a href={`/offices/${id}`}>مطب {offices[id].name}</a>
                <span>{offices[id].daysText}</span>
                <a href={`tel:${offices[id].tel}`}><bdi dir="ltr">{offices[id].phone}</bdi></a>
              </p>
            ))}
          </div>
        </div>
        <div className="f-row">
          <a href="/treatments">درمان‌ها</a>
          {(await currentPrices()) && <a href="/prices">قیمت‌ها</a>}
          {(await sitePairs()).length > 0 && <a href="/before-after">قبل و بعد</a>}
          {(await sitePieces()).length > 0 && <a href="/read">خواندنی‌ها</a>}
          <a href="/book">رزرو نوبت</a>
          <a href="/me">صفحه‌ی من</a>
          <a href={doctor.instagram} target="_blank" rel="noopener">اینستاگرام</a>
          <a href="/privacy">حریم خصوصی</a>
        </div>
      </div>
    </footer>
  );
}
