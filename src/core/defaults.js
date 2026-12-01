import priceCatalog from './priceCatalog.js';
import { DEFAULT_OPTIONS } from './options.js';

const unitPrices = {};
priceCatalog.forEach((entry) => {
  unitPrices[entry.cell] = entry.value;
});

const mainPriceDefaults = {
  E14: 305000000,
  E19: 350000000,
  E20: 47550000,
  E21: 76450000,
  E23: 45000000,
  E24: 4500000,
  E27: 139000000
};
Object.entries(mainPriceDefaults).forEach(([cell, value]) => {
  unitPrices[cell] = value;
});

const IGNORED_CATEGORIES = ["محاسبات پیشرفته استعلام قیمت آسانسور / شرکت آسانسور کاماک", "کارگاهی توضیحات"];

export const PRICE_LABELS = priceCatalog.filter((entry) => !IGNORED_CATEGORIES.includes(entry.category));

export const DEFAULT_SETTINGS = {
  version: 2,
  company: {
    name: "شرکت آسانسور پارا اعتماد اوج آسانبر (کاماک)",
    website: "www.camaclift.ir",
    warrantyMonths: 12,
    supportMonths: 120,
    insuranceMonths: 12
  },
  parameters: {
    advancePaymentRatio: 0.5
  },
  rates: {
    partsProfit: 0.15,
    installProfit: 0.15,
    performanceTax: 0,
    vat: 0,
    socialInsurance: 0
  },
  unitPrices,
  options: structuredClone(DEFAULT_OPTIONS),
  defaults: {
    customerName: "",
    projectName: "",
    location: "قم",
    year: 1405,
    month: "آبان",
    usageType: "مسکونی",
    capacity: 6,
    stops: 4,
    floorToFloor: 3.6,
    tallRoofDiff: 0,
    railInstalledByClient: "خیر",
    anchorType: "آهنکشی با دور باز",
    railSpec: "T5T9",
    railBrand: "چیلیک",
    bracketType: "براکت معمولی",
    landingDoorBrand: "یاران",
    doorType: "تلسکوپی",
    doorWidth: 80,
    doorHeight: 200,
    doorLeaves: 2,
    landingDoorSteel: "رنگ کوره",
    cabinDoorSteel: "رنگ کوره",
    doorStatus: "همه درب ها رنگ کوره",
    doorColorType: "کرم کوره",
    cabinDoorsCount: 1,
    cabinDoorPosition: "تونلی",
    cabinSteelColor: "استیل نقره ای",
    cabinHeight: "ارتفاع استاندارد",
    cabinStyle: "Economy",
    cabinBody: "گالوانیزه",
    cabinLightLine: "بدون لاین",
    photocellType: "پرده ای",
    counterweightPos: "پشت",
    counterweightOpening: 144,
    cabinPanelModel: "پرستیژ روکار",
    landingPanelStatus: "شاسی پیلوت معمولی",
    elevatorType: "گیربکس",
    motorBrand: "بهران بدون انکودر",
    speed: 1,
    grooves: 4,
    ropeDiameter: 10,
    controllerBrand: "HPmont",
    drive: "HPmont",
    panelPower: "7.5 KW",
    ups: "ندارد",
    travelCableBrand: "گلشنی",
    bufferType: "پلی اورتان",
    compChain: "ندارد",
    newStandardItems: "اضافه نشود",
    workshopMode: "ندارد",
    layout: "grid3"
  },
  travelCablePrices: {
    "گلشنی": 1200000,
    "MKS": 1100000,
    "ردکاوی": 950000,
    "دت وایلر": 1300000,
    "زر کابل": 1200000
  }
};

export const FORM_OPTION_GROUPS = [
  { key: "location", label: "موقعیت پروژه (ضریب اجرت)" },
  { key: "usageType", label: "نوع کاربری" },
  { key: "capacity", label: "ظرفیت‌ها (نفر)" },
  { key: "elevatorType", label: "نوع آسانسور" },
  { key: "anchorType", label: "انواع آهنکشی" },
  { key: "railSpec", label: "مشخصات ریل" },
  { key: "railBrand", label: "برند ریل" },
  { key: "bracketType", label: "نوع براکت" },
  { key: "landingDoorBrand", label: "برند درب" },
  { key: "doorType", label: "نوع درب" },
  { key: "doorWidth", label: "عرض درب (cm)" },
  { key: "doorHeight", label: "ارتفاع درب (cm)" },
  { key: "doorLeaves", label: "تعداد لته" },
  { key: "steelFinish", label: "پوشش استیل درب" },
  { key: "doorStatus", label: "وضعیت درب‌ها" },
  { key: "doorColorType", label: "نوع رنگ درب" },
  { key: "cabinDoorsCount", label: "تعداد درب کابین" },
  { key: "cabinDoorPosition", label: "موقعیت درب کابین" },
  { key: "cabinStyle", label: "نوع کابین" },
  { key: "cabinHeight", label: "ارتفاع کابین" },
  { key: "cabinBody", label: "جنس بدنه کابین" },
  { key: "cabinLightLine", label: "لاین کابین" },
  { key: "cabinSteelColor", label: "تزئینات کابین" },
  { key: "photocellType", label: "فتوسل" },
  { key: "counterweightPos", label: "جانمایی کادروزنه" },
  { key: "counterweightOpening", label: "دهنه ریل وزنه" },
  { key: "cabinPanelModel", label: "مدل شاسی کابین" },
  { key: "landingPanelStatus", label: "وضعیت شاسی طبقه" },
  { key: "motorBrand", label: "نام موتور" },
  { key: "drive", label: "درایو تابلو فرمان" },
  { key: "panelPower", label: "توان تابلو" },
  { key: "controllerBrand", label: "برند تابلو فرمان" },
  { key: "travelCableBrand", label: "تراول کابل" },
  { key: "bufferType", label: "بافر" }
];
