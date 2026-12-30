/** What the field on the public site says. Each sentence answers by itself; the facts put into it are the practice's own. Dr. Maryam should read the list. */
import type { Lang } from "./lang";

const fa = {
  // questions the field can answer, offered while someone types and after an answer
  price: (t: string) => `قیمت ${t}`, before: (t: string) => `پیش از ${t} چه بگویم؟`, what: (t: string) => `${t} برای چیست؟`,
  today: "امروز کجا هستید؟", soonest: "نزدیک‌ترین وقت", soonestIn: (o: string) => `نزدیک‌ترین وقت ${o}`, prices: "قیمت‌ها", offices: "آدرس مطب‌ها", hours: "ساعت کار مطب‌ها", phones: "شماره‌ی مطب‌ها", studied: "دکتر کجا درس خوانده؟", board: "دکتر متخصص پوست است؟", services: "چه درمان‌هایی انجام می‌دهید؟", pay: "چطور پرداخت کنم؟", result: "نتیجه برای همه یکسان است؟", visitFee: "هزینه‌ی ویزیت", spots: "برای لک صورت", scars: "برای جای جوش", hair: "برای ریزش مو",
  // the doctor
  family: "دکتر حاجی‌بابایی",
  didStudy: (d: string, school: string, hospital: string) => `${d} دانش‌آموخته‌ی ${school} (${hospital}) است و بورد تخصصی پوست و مو دارد.`,
  isBoard: (d: string, school: string) => `${d} متخصص پوست و مو با بورد تخصصی و دانش‌آموخته‌ی ${school} است.`,
  who: (d: string, school: string) => `${d} متخصص پوست و مو با بورد تخصصی و دانش‌آموخته‌ی ${school} است.`, whoMore: "در دو مطب، کرج و شهرک غرب تهران، بیمار می‌بیند.",
  years: (d: string, school: string) => `سال‌های سابقه‌ی کار در سایت نوشته نشده است. ${d} بورد تخصصی پوست و مو دارد و دانش‌آموخته‌ی ${school} است.`,
  number: (d: string) => `شماره‌ی نظام پزشکی ${d} در سایت نوشته نشده است. مطب به شما می‌گوید.`,
  insta: "صفحه‌ی اینستاگرام دکتر این است:", open: "باز کردن اینستاگرام", woman: (d: string) => `${d} خانم است.`,
  // the offices
  two: "دو مطب داریم: یکی در کرج، یکی در شهرک غرب تهران.", isAt: (o: string, a: string) => `مطب ${o}: ${a}.`, only: "فقط در کرج و تهران مطب داریم.",
  phoneOf: (o: string, n: string) => `شماره‌ی مطب ${o} ${n} است.`, phonesAre: "برای هر مطب با شماره‌ی خودش تماس بگیرید.",
  open1: (o: string, days: string, h: string | null) => `مطب ${o} ${days}${h ? `، ${h}` : ""} باز است.`, openBoth: (h: string) => `هر دو مطب ${h} باز است، هر کدام در روزهای خودش.`, openDays: "هر مطب در روزهای خودش باز است.",
  here: (d: string, o: string, h: string | null) => `${d} در ${o} هستیم${h ? `، ${h}` : ""}.`, notHere: (d: string, o: string, on: string) => `${d} در ${o} نیستیم، در ${on} هستیم.`, shut: (d: string) => `${d} مطب تعطیل است.`,
  over: (o: string) => `کار امروز مطب ${o} تمام شده است.`, nextIn: (d: string, o: string) => `روز بعد: ${d}، ${o}.`, days: (d: string, h: string | null) => `${d}${h ? `، ${h}` : ""}`, today_: "امروز", tomorrow: "فردا", route: "مسیریابی", call: "تماس",
  // prices
  costs: (name: string, a: string | null, b: string | null) => (a && b ? (a === b ? `${name} در هر دو مطب ${a} تومان است.` : `${name} در کرج ${a} و در تهران ${b} تومان است.`) : `${name} فقط در ${a ? "کرج" : "تهران"} انجام می‌شود: ${a ?? b} تومان.`),
  costsIn: (name: string, o: string, a: string) => `${name} در ${o} ${a} تومان است.`, notIn: (name: string, o: string) => `${name} در ${o} انجام نمی‌شود.`,
  range: (name: string, o: string | null, a: string, b: string) => `${name}${o ? ` در ${o}` : ""} از ${a} تا ${b} تومان است.`, these: "این درمان‌ها",
  noPrice: (name: string) => `برای درمان ${name} قیمت ثابتی در فهرست نیست. درمان بعد از معاینه انتخاب می‌شود.`, noSuch: "این را در فهرست قیمت‌ها پیدا نکردیم.", list: (day: string) => `قیمت همه‌ی خدمات هر دو مطب، به تاریخ ${day}، در یک صفحه است.`, asOf: (day: string) => `به تاریخ ${day}، به تومان`, priceAt: (day: string) => `قیمت به تاریخ ${day}.`, seeAll: "همه‌ی قیمت‌ها", noList: "قیمت‌ها همین حالا خوانده نشد. مطب به شما می‌گوید.", noFee: "هزینه‌ی ویزیت در سایت نوشته نشده است. مطب به شما می‌گوید.", none: "ندارد",
  // time
  first: (d: string, c: string, o: string) => `اولین وقت خالی: ${d}، ساعت ${c}، ${o}.`, firstDay: (d: string, o: string) => `اولین روز خالی: ${d}، ${o}. ساعت را مطب هماهنگ می‌کند.`, notThen: (d: string) => `${d} وقت خالی نیست. `, byPhone: (d: string, o: string) => `نوبت تلفنی داده می‌شود. نزدیک‌ترین روز: ${d}، ${o}.`, byPhoneOnly: "نوبت تلفنی داده می‌شود.", full: "در روزهای پیش رو وقت خالی نیست. مطب شاید زودتر جایی باز کند.", others: "وقت‌های دیگر", book: "رزرو نوبت",
  // treatments
  isFor: (name: string, line: string) => (line.startsWith("برای ") ? `${name} ${line}` : `${name}: ${line}`), several: "برای این، یکی از این درمان‌ها انجام می‌شود:", exam: "انتخاب درمان بعد از معاینه است.", about: (name: string) => `بیشتر درباره‌ی ${name}`,
  kinds: "تزریقات، لیزر و جراحی کوچک، و درمان پوست و مو انجام می‌دهیم.", all: "همه‌ی درمان‌ها",
  tell: (name?: string) => (name ? `پیش از ${name} این‌ها را به دکتر بگویید:` : "پیش از درمان این‌ها را به دکتر بگویید:"),
  carrying: "اگر باردارید یا شیر می‌دهید، پیش از هر درمان به دکتر بگویید. بعد از معاینه، تصمیم با اوست.",
  after: "دستور بعد از درمان را مطب به شما می‌دهد و در سایت نوشته نشده است.",
  // the rest
  parts: "درباره‌ی پرداخت قسطی از مطب بپرسید.", mine: "نوبت، پرونده و برنامه‌ی بعد از درمان در صفحه‌ی خودتان است. با شماره‌ی موبایل وارد می‌شوید.", enter: "ورود به صفحه‌ی من",
  exam2: "جواب این به معاینه بستگی دارد و در سایت نوشته نشده است.", ask: "پرسیدن از دکتر", askOr: "بی‌نام از دکتر بپرسید، یا تلفنی از مطب:",
  other: { parking: "درباره‌ی پارکینگ در سایت چیزی نوشته نشده است.", insurance: "درباره‌ی بیمه در سایت چیزی نوشته نشده است.", online: "مشاوره‌ی آنلاین در فهرست خدمات سایت نیست. معاینه در مطب است.", messenger: "در سایت فقط شماره‌ی تلفن مطب‌ها نوشته شده است.", gift: "درباره‌ی کارت هدیه از مطب بپرسید.", giftOpen: "کارت هدیه را از همین سایت می‌توانید بخواهید.", lift: "درباره‌ی آسانسور و ویلچر در سایت چیزی نوشته نشده است.", kids: "درباره‌ی درمان کودکان در سایت چیزی نوشته نشده است.", unlisted: "این در فهرست درمان‌های سایت نیست.", other: "جواب این در سایت نوشته نشده است." } as Record<string, string>, toOffice: "مطب به شما می‌گوید:", gift: "کارت هدیه",
  hello: "سلام. درباره‌ی درمان‌ها، قیمت‌ها، مطب‌ها یا نوبت بپرسید.", thanks: "خواهش می‌کنیم.", self: "این کادر از نوشته‌های همین سایت جواب می‌دهد. وقتی منظورتان روشن نباشد، هوش مصنوعی کمک می‌کند.",
  lost: "جواب این را در سایت پیدا نکردیم.", unsure: "اگر منظورتان این نبود، از مطب بپرسید:", understood: "منظورتان را این‌طور فهمیدیم", from: "از نوشته‌های همین سایت", hers: "دکتر به این جواب داده است", thinking: "در حال خواندن سؤال…", reading: "در حال خواندن…",
};
/** A day in the middle of an English sentence: "today", "on Monday, January 4". */
const mid = (d: string) => (d === "Today" || d === "Tomorrow" ? d.toLowerCase() : `on ${d}`);
const en: typeof fa = {
  price: (t) => `${t} price`, before: (t) => `What should I say before ${t}?`, what: (t) => `What is ${t} for?`,
  today: "Which office is open today?", soonest: "Earliest free time", soonestIn: (o) => `Earliest free time in ${o}`, prices: "Prices", offices: "Where are the offices?", hours: "Opening hours", phones: "Phone numbers", studied: "Where did the doctor study?", board: "Is she board-certified?", services: "What treatments do you offer?", pay: "How do I pay?", result: "Is the result guaranteed?", visitFee: "How much is a visit?", spots: "Dark spots", scars: "Acne scars", hair: "Hair loss",
  family: "Dr. Hajibabaei",
  didStudy: (d, school, hospital) => `${d} graduated from ${school} (${hospital}) and is a board-certified dermatologist.`,
  isBoard: (d, school) => `${d} is a board-certified dermatologist and a graduate of ${school}.`,
  who: (d, school) => `${d} is a board-certified dermatologist (skin, hair, aesthetics and laser) and a graduate of ${school}.`, whoMore: "She sees patients at two offices, in Karaj and in Shahrak-e Gharb, Tehran.",
  years: (d, school) => `Her years of experience are not written on this site. ${d} is a board-certified dermatologist and a graduate of ${school}.`,
  number: (d) => `The medical council number of ${d} is not written on this site. The office can tell you.`,
  insta: "This is the doctor's Instagram page:", open: "Open Instagram", woman: (d) => `${d} is a woman.`,
  two: "There are two offices: one in Karaj and one in Shahrak-e Gharb, Tehran.", isAt: (o, a) => `The ${o} office: ${a}.`, only: "The offices are only in Karaj and Tehran.",
  phoneOf: (o, n) => `The number of the ${o} office is ${n}.`, phonesAre: "Each office has its own number.",
  open1: (o, days, h) => `The ${o} office is open on ${days}${h ? `, ${h}` : ""}.`, openBoth: (h) => `Both offices are open ${h}, each on its own days.`, openDays: "Each office is open on its own days.",
  here: (d, o, h) => `${d === "Today" || d === "Tomorrow" ? d : `On ${d}`} we are in ${o}${h ? `, ${h}` : ""}.`, notHere: (d, o, on) => `${d === "Today" || d === "Tomorrow" ? d : `On ${d}`} we are not in ${o} but in ${on}.`, shut: (d) => `The offices are closed ${mid(d)}.`,
  over: (o) => `The ${o} office has closed for today.`, nextIn: (d, o) => `The next day: ${d}, ${o}.`, days: (d, h) => `${d}${h ? `, ${h}` : ""}`, today_: "Today", tomorrow: "Tomorrow", route: "Directions", call: "Call",
  costs: (name, a, b) => (a && b ? (a === b ? `${name} is ${a} tomans at both offices.` : `${name} is ${a} tomans in Karaj and ${b} tomans in Tehran.`) : `${name} is offered only in ${a ? "Karaj" : "Tehran"}, for ${a ?? b} tomans.`),
  costsIn: (name, o, a) => `${name} in ${o} is ${a} tomans.`, notIn: (name, o) => `${name} is not offered in ${o}.`,
  range: (name, o, a, b) => `${name}${o ? ` in ${o}` : ""} costs from ${a} to ${b} tomans.`, these: "These treatments",
  noPrice: (name) => `The list has no fixed price for treating ${name}. The treatment is chosen after an examination.`, noSuch: "We did not find this in the price list.", list: (day) => `The prices of every service at both offices, as of ${day}, are on one page.`, asOf: (day) => `As of ${day}, in tomans`, priceAt: (day) => `Price as of ${day}.`, seeAll: "All prices", noList: "The prices could not be read just now. The office can tell you.", noFee: "The fee of a visit is not written on this site. The office can tell you.", none: "Not offered",
  first: (d, c, o) => `The earliest free time is ${mid(d)} at ${c} in ${o}.`, firstDay: (d, o) => `The earliest free day is ${mid(d).replace(/^on /, "")} in ${o}. The office will arrange the time with you.`, notThen: (d) => `There is no free time ${mid(d)}. `, byPhone: (d, o) => `Visits are booked by phone. The nearest day is ${mid(d).replace(/^on /, "")} in ${o}.`, byPhoneOnly: "Visits are booked by phone.", full: "There is no free time in the coming days. The office may know of an earlier one.", others: "Other times", book: "Book a visit",
  isFor: (name, line) => `${name}: ${line}`, several: "One of these treatments is used for this:", exam: "The treatment is chosen after an examination.", about: (name) => `More about ${name}`,
  kinds: "Injectables, laser and minor surgery, and treatments for skin and hair.", all: "All treatments",
  tell: (name) => (name ? `Before ${name}, tell the doctor about:` : "Before a treatment, tell the doctor about:"),
  carrying: "If you are pregnant or breastfeeding, tell the doctor before any treatment. She decides after an examination.",
  after: "The office gives you the instructions for after a treatment. They are not written on this site.",
  parts: "Please ask the office about paying in instalments.", mine: "Your visits, your record and your plan after a treatment are on your own page, in Persian. You enter with your mobile number.", enter: "Go to my page",
  exam2: "The answer depends on an examination and is not written on this site.", ask: "Ask the doctor", askOr: "The office can tell you:",
  other: { parking: "This site says nothing about parking.", insurance: "This site says nothing about insurance.", online: "Online consultations are not among the services on this site. Examinations take place at the office.", messenger: "Only the phone numbers of the offices are written on this site.", gift: "Please ask the office about gift cards.", giftOpen: "Please ask the office about gift cards.", lift: "This site says nothing about an elevator or wheelchair access.", kids: "This site says nothing about treating children.", unlisted: "This is not in the list of treatments on this site.", other: "The answer to this is not written on this site." }, toOffice: "The office can tell you:", gift: "Gift card",
  hello: "Hello. Ask about treatments, prices, the offices or a visit.", thanks: "You are welcome.", self: "This field answers from what is written on this site. When your meaning is not clear, AI helps.",
  lost: "We did not find the answer to this on the site.", unsure: "If this is not what you meant, please ask the office:", understood: "This is how we understood you", from: "From what is written on this site", hers: "The doctor has answered this", thinking: "Reading your question…", reading: "Reading…",
};
export const replies: Record<Lang, typeof fa> = { fa, en };
