/** Facts about the practice. Everything public on the site reads from here. */

export type OfficeId = "karaj" | "tehran";
export type Weekday = "Sat" | "Sun" | "Mon" | "Tue" | "Wed" | "Thu" | "Fri";

const school = "دانشگاه علوم پزشکی تهران", hospital = "بیمارستان رازی", schoolEn = "Tehran University of Medical Sciences", hospitalEn = "Razi Hospital";
export const doctor = {
  name: "دکتر مریم حاجی‌بابایی",
  given: "دکتر مریم",
  family: "حاجی‌بابایی",
  latin: "Dr. Maryam Hajibabaei",
  specialty: "متخصص پوست، مو، زیبایی و لیزر",
  specialtyEn: "Dermatologist: skin, hair, aesthetics and laser",
  /** Said once on a page, where someone decides whether to trust it. */
  board: "دارای بورد تخصصی پوست و مو",
  boardEn: "Board-certified dermatologist",
  training: `دانش‌آموخته‌ی ${school}، ${hospital}`,
  trainingEn: `Graduate of ${schoolEn}, ${hospitalEn}`,
  school, schoolEn, hospital, hospitalEn,
  instagram: "https://www.instagram.com/dr.maryam.hajibabaei",
} as const;

export type Office = {
  id: OfficeId;
  name: string;
  nameEn: string;
  days: readonly Weekday[];
  daysText: string;
  daysEn: string;
  address: string;
  addressEn: string;
  locality: string;
  region: string;
  regionEn: string;
  geo: { lat: number; lng: number };
  map: string;
  tel: string;
  phone: string;
  phoneEn: string;
};

export const offices: Record<OfficeId, Office> = {
  karaj: {
    id: "karaj",
    name: "کرج",
    nameEn: "Karaj",
    days: ["Sat", "Sun", "Tue"],
    daysText: "شنبه، یکشنبه، سه‌شنبه",
    daysEn: "Saturday, Sunday, Tuesday",
    address: "چهارراه طالقانی به سمت میدان شهدا، برج آراد، طبقه‌ی هشتم",
    addressEn: "8th floor, Arad Tower, Taleghani crossroads toward Shohada Square",
    locality: "کرج",
    region: "البرز",
    regionEn: "Alborz",
    geo: { lat: 35.8188658, lng: 50.9940827 },
    map: "https://maps.app.goo.gl/DsfA21macn7u19j86",
    tel: "+989911320030",
    phone: "۰۹۹۱ ۱۳۲ ۰۰۳۰",
    phoneEn: "+98 991 132 0030",
  },
  tehran: {
    id: "tehran",
    name: "تهران",
    nameEn: "Tehran",
    days: ["Mon", "Wed"],
    daysText: "دوشنبه، چهارشنبه",
    daysEn: "Monday, Wednesday",
    address: "شهرک غرب، خیابان حافظی، روبه‌روی اریکه‌ی ایرانیان",
    addressEn: "Hafezi Street, opposite Arikeh Iranian, Shahrak-e Gharb",
    locality: "تهران",
    region: "تهران",
    regionEn: "Tehran",
    geo: { lat: 35.771501, lng: 51.357074 },
    map: "https://maps.app.goo.gl/12uifSKpN1E1LvEy9",
    tel: "+989303019109",
    phone: "۰۹۳۰ ۳۰۱ ۹۱۰۹",
    phoneEn: "+98 930 301 9109",
  },
};

export const officeIds = ["karaj", "tehran"] as const satisfies readonly OfficeId[];
export const isOfficeId = (v: unknown): v is OfficeId => v === "karaj" || v === "tehran";

export const week: readonly { day: Weekday; full: string; short: string }[] = [
  { day: "Sat", full: "شنبه", short: "ش" },
  { day: "Sun", full: "یکشنبه", short: "ی" },
  { day: "Mon", full: "دوشنبه", short: "د" },
  { day: "Tue", full: "سه‌شنبه", short: "س" },
  { day: "Wed", full: "چهارشنبه", short: "چ" },
  { day: "Thu", full: "پنجشنبه", short: "پ" },
  { day: "Fri", full: "جمعه", short: "ج" },
];

export const officeOn = (day: Weekday): OfficeId | null => officeIds.find((id) => offices[id].days.includes(day)) ?? null;

/** The day the facts above were last confirmed. The sitemap reports it. */
export const factsChecked = "2026-12-26";
/** The day the words of the privacy page last changed. */
export const privacyChanged = "2026-12-28";
