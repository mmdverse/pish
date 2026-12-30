import priceCatalog from './priceCatalog.js';
import { DEFAULT_OPTIONS } from './options.js';
import { defaultPriceTables } from '../calculations/priceTableWiring.js';

const unitPrices = {};
priceCatalog.forEach((entry) => {
  unitPrices[entry.cell] = entry.value;
});

const mainPriceDefaults = {
  E14: 305000000,
  E19: 380000000,
  E20: 50350000,
  E21: 76430000,
  E23: 45000000,
  E24: 4500000,
  E27: 158000000
};
Object.entries(mainPriceDefaults).forEach(([cell, value]) => {
  unitPrices[cell] = value;
});

const IGNORED_CATEGORIES = ["محاسبات پیشرفته استعلام قیمت آسانسور / شرکت آسانسور کاماک", "کارگاهی توضیحات"];

export const PRICE_LABELS = priceCatalog.filter((entry) => !IGNORED_CATEGORIES.includes(entry.category));

const buildCatalog = (keys, value) => {
  const out = {};
  keys.forEach((k) => {
    out[k] = value;
  });
  return out;
};

export const DEFAULT_SETTINGS = {
  version: 5,
  company: {
    name: "شرکت آسانسور پارا اعتماد اوج آسانبر (کاماک)",
    website: "www.camaclift.ir",
    warrantyMonths: 12,
    supportMonths: 120,
    insuranceMonths: 12
  },
  parameters: {
    advancePaymentRatio: 0.5,
    standardAndInsurance: 50000000,
    transportBase: 12000000
  },
  rates: {
    partsProfit: 0.15,
    installProfit: 0.15,
    performanceTax: 0,
    vat: 0,
    socialInsurance: 0
  },
  unitPrices,
  priceOverrides: {},
  // ?v=222 — قیمت دستی ردیف‌های لیست قیمت درب‌ها: "ارتفاع|برند|نوع|عرض|لته" → {floor, cabin}
  doorPriceOverrides: {},
  // ?v=253 — جدول قیمت‌های اکسل کارفرما (تابلو فرمان به‌تفکیک درایو/توان، فلکه، استیل، آهنکشی، مکانیک)
  priceTables: defaultPriceTables(),
  options: structuredClone(DEFAULT_OPTIONS),
  applyDefaults: true,
  formDefaults: {
    fields: { floorToFloor: 3.6 },
    overrides: {}
  },
  defaults: {
    layout: "auto"
  },
  motorPrices: buildCatalog(DEFAULT_OPTIONS.motorBrand, mainPriceDefaults.E14),
  cabinPrices: buildCatalog(DEFAULT_OPTIONS.cabinStyle, mainPriceDefaults.E19),
  landingDoorPrices: buildCatalog(DEFAULT_OPTIONS.landingDoorBrand, mainPriceDefaults.E20),
  cabinDoorPrices: buildCatalog(DEFAULT_OPTIONS.doorType, mainPriceDefaults.E21),
  controllerPrices: buildCatalog(DEFAULT_OPTIONS.controllerBrand, mainPriceDefaults.E27),
  travelCablePrices: {
    "گلشنی": 1250000,
    "MKS": 1550000,
    "ردکاوی": 950000,
    "دت وایلر": 1300000,
    "زر کابل": 1200000
  }
};
