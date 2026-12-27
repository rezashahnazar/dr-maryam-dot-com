import { doctor, officeIds, offices } from "@/content/practice";

export function Footer() {
  return (
    <footer>
      <p className="sign">{doctor.name}</p>
      <div className="f-offices">
        {officeIds.map((id) => (
          <p key={id}>
            <a href={`/offices/${id}`}>مطب {offices[id].name}</a>
            <span>{offices[id].daysText}</span>
            <a href={`tel:${offices[id].tel}`}><bdi dir="ltr">{offices[id].phone}</bdi></a>
          </p>
        ))}
      </div>
      <div className="f-row">
        <a href="/treatments">درمان‌ها</a>
        <a href="/book">رزرو نوبت</a>
        <a href={doctor.instagram} target="_blank" rel="noopener">اینستاگرام</a>
        <a href="/privacy">حریم خصوصی</a>
        <small>تصاویر تزئینی‌اند و تصویر بیمار یا نتیجه‌ی درمان نیستند.</small>
      </div>
    </footer>
  );
}
