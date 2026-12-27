/**
 * The guides inside the clinic app. Each is a few steps that point at the real screen. `at` names a part of the page
 * (data-guide), and a step whose part is not there is shown in the middle, so a guide never breaks on an empty screen.
 * `{patient}` in a path becomes a real record when there is one.
 */
import type { Role } from "@/lib/staff";

export type GuideStep = { path: string; at?: string; title: string; text: string };
export type Guide = { id: string; group: string; title: string; line: string; roles?: readonly Role[]; needs?: "clinical" | "ai" | "mail"; steps: readonly GuideStep[] };
const boss = ["doctor", "admin"] as const, doctor = ["doctor"] as const, desk = ["doctor", "assistant"] as const;
const set = (view: string) => `/clinic/settings?view=${view}`;

export const guides: readonly Guide[] = [
  { id: "today", group: "هر روز", title: "امروز", line: "روز را از اینجا شروع کنید", steps: [
    { path: "/clinic", at: "today-top", title: "امروز کدام مطب باز است", text: "تاریخ، مطب امروز و تعداد کسانی که در راه‌اند همیشه بالای صفحه است." },
    { path: "/clinic", at: "today-new", title: "نوبت تازه", text: "نوبت تلفنی را از اینجا ثبت کنید. کسی که بدون نوبت آمده دکمه‌ی خودش را دارد و همان لحظه پرونده‌اش باز می‌شود." },
    { path: "/clinic", at: "today-tiles", title: "شش عدد روز", text: "نفر بعدی، پیشرفت روز، دریافتی، درخواست‌ها، پیام‌ها و پر بودن هفته. هر کدام شما را به همان بخش می‌برد." },
    { path: "/clinic", at: "today-visits", title: "نوبت‌های امروز", text: "بیمار که رسید «آمد» را بزنید. تغییر ساعت، یادآوری، نیامدن و لغو پشت سه نقطه است." },
    { path: "/clinic", at: "today-needs", title: "نیاز به توجه", text: "کارهای مانده، مهم‌ترین اول. روی هر کدام بزنید تا همان‌جا باز شود." },
  ] },
  { id: "find", group: "هر روز", title: "جست‌وجوی سریع", line: "بیمار، بخش یا راهنما، از هر صفحه", steps: [
    { path: "/clinic", at: "jump", title: "یک جعبه برای همه چیز", text: "چند حرف از نام، چند رقم موبایل، یا اسم یک بخش را بنویسید. روی رایانه با Ctrl یا ⌘ و K از هر جا باز می‌شود." },
    { path: "/clinic", at: "today-top", title: "علامت سؤال کوچک", text: "کنار هر بخش یک «؟» هست که راهنمای همان بخش را باز می‌کند." },
  ] },
  { id: "calendar", group: "هر روز", title: "تقویم و درخواست‌ها", line: "هفته، درخواست‌های سایت، وقت زودتر", steps: [
    { path: "/clinic/calendar", at: "cal-week", title: "یک هفته، هر دو مطب", text: "روی هر روز بزنید تا نوبت‌هایش پایین بیاید. عدد کوچک یعنی درخواست تازه." },
    { path: "/clinic/calendar", at: "cal-asks", title: "منتظر تماس", text: "درخواست‌های سایت اینجا می‌آید. زنگ بزنید، ساعت را بنویسید و «قطعی شد» را بزنید. بیمار همان لحظه ایمیل تأیید می‌گیرد." },
    { path: "/clinic/calendar", at: "cal-early", title: "وقت زودتر می‌خواهند", text: "وقتی نوبتی لغو می‌شود، این‌ها خبردار می‌شوند. کسی که ایمیل ندارد در «امروز» می‌آید تا به او زنگ بزنید." },
  ] },
  { id: "patients", group: "هر روز", title: "بیماران", line: "پیدا کردن و ساختن پرونده", steps: [
    { path: "/clinic/patients", at: "patients-find", title: "جست‌وجو", text: "با نام یا چند رقم از موبایل پیدا می‌شود. پرونده در هر دو مطب یکی است." },
    { path: "/clinic/patients", at: "patients-new", title: "پرونده‌ی تازه", text: "معمولاً لازم نیست: با زدن «آمد»، پرونده خودش ساخته می‌شود." },
  ] },
  { id: "record", group: "هر روز", title: "ویزیت و پرونده", line: "یادداشت، درمان، عکس، برنامه‌ی بیمار", roles: doctor, needs: "clinical", steps: [
    { path: "{patient}", at: "rec-visit", title: "مسیر ویزیت", text: "بگویید یا بنویسید چه شد. یادداشت، درمان، مقدارها و تاریخ برگشت پر می‌شود. شما می‌بینید، درست می‌کنید و ثبت می‌کنید." },
    { path: "{patient}", at: "rec-warn", title: "هشدار و رضایت", text: "حساسیت و دارو همیشه کنار پرونده است. تا رضایت ثبت نشود، عکس و درمان ثبت نمی‌شود." },
    { path: "{patient}", at: "rec-photo", title: "عکس", text: "دوربین، عکس قبلی همان زاویه را روی تصویر نشان می‌دهد تا دو عکس قابل مقایسه باشند." },
    { path: "{patient}", at: "rec-returns", title: "برگشت‌ها", text: "با ثبت درمان، تاریخ بررسی و تکرار خودش اینجا می‌آید." },
    { path: "{patient}", at: "rec-page", title: "صفحه‌ی خود بیمار", text: "با یک لینک، بیمار برنامه، سری ساخت و نوبت بعدی‌اش را می‌بیند. هر وقت بخواهید بسته می‌شود." },
  ] },
  { id: "pay", group: "هر روز", title: "پرداخت و بستن روز", line: "دریافتی، هزینه، حساب آخر شب", steps: [
    { path: "/clinic/money", at: "money-day", title: "دریافتی‌های روز", text: "پرداخت را در پرونده‌ی بیمار ثبت می‌کنید و اینجا جمع می‌شود. اشتباه را پاک نکنید؛ خط بزنید تا ردش بماند." },
    { path: "/clinic/money", at: "money-close", title: "بستن حساب روز", text: "آخر شب، پول شمرده‌شده را بنویسید. اگر با ثبت‌ها فرق داشته باشد، همان‌جا گفته می‌شود." },
    { path: "/clinic/money", at: "money-tabs", title: "هزینه‌ها و ماه", text: "هزینه‌ها جدا ثبت می‌شود. پزشک و مدیر، ماه، سررسیدها و گزارش کار مطب را هم می‌بینند." },
  ] },
  { id: "messages", group: "هر روز", title: "پیام‌ها", line: "ایمیل، پیام‌رسان و تلفن در یک فهرست", steps: [
    { path: "/clinic/messages", at: "msg-list", title: "یک فهرست برای همه", text: "پاسخ از همین‌جا به همان ایمیل یا پیام‌رسان می‌رود. اگر دو نفر هم‌زمان جواب بدهند، فقط یکی فرستاده می‌شود." },
    { path: "/clinic/messages", at: "msg-list", title: "علامت هشدار", text: "کسی که علامت هشدار بنویسد، همان لحظه می‌شنود که تماس بگیرد و پیامش به پزشک می‌رسد." },
    { path: "/clinic/messages", at: "msg-tabs", title: "لینک‌های ریل", text: "برای هر ریل یک لینک کوتاه بسازید تا ببینید چند نفر واقعاً به مطب رسیدند." },
  ] },
  { id: "returns", group: "هر روز", title: "برگشت‌ها", line: "چه کسی باید دوباره بیاید", steps: [
    { path: "/clinic/returns", at: "ret-list", title: "وقتشان رسیده", text: "کسانی که وقت بررسی یا تکرار درمانشان است. زنگ بزنید، نوبت بدهید یا با دلیل ببندید." },
  ] },
  { id: "stock", group: "هر روز", title: "انبار", line: "رسید بسته، موجودی، تاریخ مصرف", steps: [
    { path: "/clinic/stock", at: "stock-new", title: "بسته‌ی تازه رسید", text: "کد روی جعبه را با دوربین بخوانید. سری ساخت، تاریخ و کد اصالت خودش پر می‌شود." },
    { path: "/clinic/stock", at: "stock-list", title: "موجودی", text: "با ثبت هر درمان، از همان بسته کم می‌شود. نزدیک شدن تاریخ یا تمام شدن کالا در «امروز» گفته می‌شود." },
  ] },
  { id: "content", group: "سایت و محتوا", title: "از ریل تا سایت", line: "کپشن، اسلاید و صفحه از حرف‌های خودتان", roles: boss, needs: "ai", steps: [
    { path: "/clinic/content", at: "content-new", title: "از یک ریل تازه", text: "حرف‌های ریل را بگذارید. کپشن، اسلاید و متن صفحه پیش‌نویس می‌شود و ادعاها جدا می‌شود تا تک‌تک تأیید کنید." },
    { path: "/clinic/content", at: "content-list", title: "نوشته‌ها", text: "با امضای پزشک در سایت دیده می‌شود، و با یک دکمه به کانال می‌رود." },
  ] },
  { id: "online", group: "سایت و محتوا", title: "رزرو آنلاین", line: "کلید باز و بسته کردن رزرو در سایت", roles: boss, steps: [
    { path: set("online"), at: "online", title: "تا شما باز نکنید، بسته است", text: "این فهرست می‌گوید چه چیزی آماده است و چه مانده. هر وقت خواستید باز کنید یا ببندید؛ سایت همان لحظه عوض می‌شود." },
  ] },
  { id: "prices", group: "سایت و محتوا", title: "قیمت‌ها", line: "فهرست سایت، با تاریخ", roles: boss, steps: [
    { path: set("prices"), at: "prices", title: "قیمت هر مطب", text: "با ذخیره، سایت همان لحظه عوض می‌شود و تاریخ امروز کنارش می‌آید. خانه‌ی خالی یعنی آن خدمت در آن مطب نیست." },
  ] },
  { id: "gallery", group: "سایت و محتوا", title: "قبل و بعد", line: "انتشار با رضایت بیمار", roles: doctor, steps: [
    { path: set("gallery"), at: "gallery", title: "جفت تازه", text: "دو عکس را ببرید و منتشر کنید. با اولین جفت، صفحه در سایت باز می‌شود. اگر بیمار پشیمان شود، همان لحظه برداشته می‌شود." },
  ] },
  { id: "answers", group: "سایت و محتوا", title: "پاسخ به سؤال‌های سایت", line: "اول در مطب امتحان کنید، بعد برای بیماران", roles: doctor, needs: "ai", steps: [
    { path: set("guide"), at: "answers", title: "سه مرحله", text: "خاموش، آزمایش در مطب، باز برای بیماران. مرحله‌ی آخر وقتی باز می‌شود که جواب‌ها در آزمایش درست بوده باشد." },
  ] },
  { id: "team", group: "راه‌اندازی", title: "همکاران", line: "دعوت، مطب‌های هر دستیار، بستن حساب", roles: boss, steps: [
    { path: set("staff"), at: "staff-invite", title: "دعوت با ایمیل", text: "ایمیل و مطب را بنویسید. خودش ثبت‌نام می‌کند. یک دستیار می‌تواند در هر دو مطب باشد و هر مطب هر چند دستیار." },
    { path: set("staff"), at: "staff-list", title: "کارکنان", text: "مطب‌های هر کس را هر وقت خواستید عوض کنید. با بستن حساب، از همه‌ی دستگاه‌ها بیرون می‌رود." },
  ] },
  { id: "hours", group: "راه‌اندازی", title: "ساعت و تعطیلی", line: "وقت‌هایی که سایت پیشنهاد می‌دهد", steps: [
    { path: set("hours"), at: "hours", title: "ساعت کار", text: "وقت‌های آزاد سایت از روی همین ساعت‌ها و نوبت‌های ثبت‌شده ساخته می‌شود." },
    { path: set("hours"), at: "closures", title: "تعطیلی‌ها", text: "روزی که اینجا بنویسید، در سایت و تقویم بسته می‌شود." },
  ] },
  { id: "alerts", group: "راه‌اندازی", title: "خبر با ایمیل", line: "چه کسی از چه چیزی خبردار شود", roles: boss, needs: "mail", steps: [
    { path: set("mail"), at: "alerts", title: "برای هر نفر جدا", text: "علامت هشدار، و خبرهای هر مطب. در این ایمیل‌ها نام و شماره‌ی بیمار نیست." },
  ] },
  { id: "channels", group: "راه‌اندازی", title: "پیام‌های رسیده", line: "ایمیل، بله، تلگرام، واتساپ و اینستاگرام", roles: boss, steps: [
    { path: set("channels"), at: "channels-in", title: "یک صندوق برای همه", text: "هر کانال که وصل شود، پیام‌هایش در «پیام‌ها» می‌آید و جواب از همان‌جا برمی‌گردد. برای هر کدام نوشته شده چه چیزی لازم است." },
    { path: set("channels"), at: "channels-own", title: "نشانی کانال‌ها", text: "نشانی کانال‌های خودتان را بنویسید تا در محتوا و پیام‌ها درست بیاید." },
  ] },
  { id: "hub", group: "راه‌اندازی", title: "رایانه‌ی مطب", line: "وقتی اینترنت مطب قطع می‌شود", roles: boss, steps: [
    { path: set("hub"), at: "hub", title: "نسخه‌ی کامل در خود مطب", text: "یک رایانه در مطب همه‌ی برنامه را نگه می‌دارد. اینترنت که قطع شود، گوشی‌ها و رایانه‌های مطب از همان کار می‌کنند و بعد همه چیز یکی می‌شود." },
    { path: set("hub"), at: "hub-both", title: "اگر دو جا هم‌زمان عوض شد", text: "تغییر تازه‌تر می‌ماند و آن یکی اینجا نوشته می‌شود تا نگاهی بیندازید." },
  ] },
  { id: "backup", group: "راه‌اندازی", title: "نسخه‌ی پشتیبان", line: "ماهی یک بار، روی یک حافظه‌ی بیرونی", roles: doctor, steps: [
    { path: set("backup"), at: "backup", title: "یک فایل رمزشده", text: "یک عبارت رمز بگذارید و فایل را بگیرید. آن عبارت را جایی بیرون از رایانه بنویسید؛ بدون آن فایل برای هیچ‌کس باز نمی‌شود." },
  ] },
  { id: "log", group: "راه‌اندازی", title: "گزارش کارها و وضعیت", line: "چه کسی چه کرد، چه چیزی روشن است", roles: boss, steps: [
    { path: set("log"), at: "log", title: "رد هر کار", text: "باز کردن پرونده، ثبت، تغییر و خط زدن، با نام و ساعت. پاک نمی‌شود." },
    { path: set("system"), at: "system", title: "وضعیت", text: "هر بخش روشن است یا خاموش، و اگر خاموش است چه چیزی کم دارد." },
  ] },
  { id: "ai", group: "راه‌اندازی", title: "هوش مصنوعی", line: "کلید هر کار، و آزمون مدل", roles: doctor, needs: "ai", steps: [
    { path: set("ai"), at: "ai-what", title: "آماده می‌کند، شما تصمیم می‌گیرید", text: "هر کار کلید خودش را دارد. هیچ متنی خودش ثبت یا فرستاده نمی‌شود. رنگ آبی یعنی هنوز کار شما نیست." },
    { path: set("ai"), at: "ai-exam", title: "آزمون مدل", text: "پیش از اینکه به بیماران جواب بدهد، باید این آزمون را قبول شود." },
  ] },
  { id: "account", group: "حساب من", title: "ورود و این دستگاه", line: "چهره یا اثر انگشت، کار بدون اینترنت", steps: [
    { path: set("device"), at: "passkey", title: "ورود بدون رمز", text: "یک بار روی هر گوشی یا رایانه ثبت کنید. بعد از آن نه رمز لازم است نه کد." },
    { path: set("device"), at: "offline", title: "بدون اینترنت", text: "نوبت‌های یک هفته، رمزشده روی همین دستگاه می‌ماند. هر چه ثبت کنید، بعد از وصل شدن فرستاده می‌شود." },
  ] },
];
export const guideOf = (id: string) => guides.find((g) => g.id === id);
