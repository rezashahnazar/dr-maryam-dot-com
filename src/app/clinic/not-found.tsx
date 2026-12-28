import { Door } from "./ui/door";

/** A record, a card or a box that is not there, or is not this person's to see. */
export default function NotFound() {
  return <Door title="این صفحه پیدا نشد"><p>شاید نشانی تغییر کرده است.</p><a className="btn" href="/clinic">برنامه‌ی مطب</a></Door>;
}
