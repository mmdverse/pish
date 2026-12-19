export const MONTHS = [
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند"
];

export const REMOVED_OPTIONS = {
  controllerBrand: ["HPmont"]
};

export const DEFAULT_OPTIONS = {
  month: MONTHS,
  location: ["قم", "حومه", "شهرستان"],
  usageType: ["مسکونی", "اداری", "تجاری"],
  capacity: [4, 6, 8, 9, 10, 13, 14, 16],
  elevatorType: ["گیربکس", "گیرلس 1:1", "گیرلس", "روملس"],
  anchorType: ["آهنکشی با دور باز", "آهنکشی با دور بسته", "فقط آهنکشی شده"],
  railCabin: ["T5", "T9", "T16T90", "T16T89"],
  // T5 برای کادر وزنه مجاز نیست (طبق کارفرما) — عمداً در لیست نیست
  railCw: ["T9", "T16T90", "T16T89"],
  railBrand: ["چیلیک", "M.F", "سوپر ساورا چین"],
  bracketType: ["براکت معمولی", "براکت دوبل"],
  landingDoorBrand: ["یاران", "سماتیک", "سلکوم یاران"],
  doorType: ["تلسکوپی", "سانترال"],
  doorWidth: [70, 80, 90, 100, 110, 120, 130],
  doorHeight: [200, 210, 220, 230, 240],
  doorLeaves: [2, 3],
  steelFinish: ["رنگ کوره", "استیل نقره ای", "استیل طلایی", "استیل مسی", "استیل دودی"],
  doorStatus: ["همه درب ها رنگ کوره", "درب پیلوت استیل", "همه درب ها استیل"],
  doorColorType: ["کرم کوره", "مشکی چرمی"],
  cabinDoorsCount: [1, 2, 3],
  cabinDoorPosition: ["تک درب", "تونلی", "مجاور"],
  cabinStyle: ["Advance Camac", "Economy"],
  cabinHeight: ["ارتفاع استاندارد", "ارتفاع بلند"],
  cabinBody: ["گالوانیزه", "ورق فولاد"],
  cabinLightLine: ["بدون لاین", "لاین نوری"],
  cabinSteelColor: ["استیل نقره ای", "استیل طلایی", "استیل مسی", "استیل دودی"],
  photocellType: ["پرده ای", "نقطه ای"],
  counterweightPos: ["پشت", "بغل"],
  counterweightOpening: [54, 64, 74, 84, 94, 104, 114, 124, 134, 144, 154, 164, 174, 184],
  landingPanelStatus: ["شاسی پیلوت معمولی", "شاسی پیلوت ارتفاع بلند 170cm", "شاسی همه طبقات ارتفاع بلند 170cm"],
  motorBrand: [
    "بهران بدون انکودر",
    "بهران با انکودر",
    "بهران گیرلس 1:1",
    "بهران گیرلس 2:1",
    "مونودرایو 1:1",
    "مونودرایو 2:1",
    "ماتودرایو 1:1",
    "ماتودرایو 2:1",
    "وبر",
    "بلولایت",
    "فوردر",
    "ویتور",
    "سیکور",
    "زیلابگ",
    "شیزی"
  ],
  speed: [1, 1.6],
  grooves: [4, 5, 6, 7, 8],
  ropeDiameter: [8, 10, 12],
  controllerBrand: ["آریان", "پار", "آرکل ترکیه"],
  drive: ["HPmont", "HPmont EM", "بلولایت", "Advance آریس", "Advance آرپک", "یاسکاوا", "زیما", "جفران"],
  panelPower: ["5.5 KW", "7.5 KW", "11 KW", "15 KW"],
  yesNo: ["خیر", "بله"],
  ups: ["ندارد", "دارد"],
  travelCableBrand: ["گلشنی", "دت وایلر", "زر کابل", "ردکاوی", "MKS"],
  bufferType: ["پلی اورتان", "هیدرولیک"],
  compChain: ["ندارد", "دارد"],
  newStandardItems: ["اضافه نشود", "اضافه شود"],
  workshopMode: ["ندارد", "دارد"]
};

export const LAYOUTS = [
  { id: "grid3", label: "۳ ستون", icon: "ri-grid-fill" },
  { id: "grid2", label: "۲ ستون", icon: "ri-layout-grid-line" },
  { id: "list", label: "تک‌ستونی", icon: "ri-list-check-3" },
  { id: "auto", label: "چیدمان خودکار", icon: "ri-expand-diagonal-line" }
];
