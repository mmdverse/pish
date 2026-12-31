// ?v=253 — نقشهٔ اتصال «جدول قیمت‌ها» (که کارفرما در جدول.xlsx ساخته) به موتور محاسبه.
// هر بلوک اکسل یک مقصد دارد:
//   ریل            → settings.unitPrices[سلول ریل در شیت]
//   درب طبقه/کابین → settings.doorPriceOverrides (همان کلید ارتفاع|برند|نوع|عرض|لته)
//   استیل درب      → ورق نقره‌ای/طلایی/دودی: unitPrices[T19/R19/P19]، کرایه و دستمزد: ذخیرهٔ ساده
//   تابلو فرمان    → settings.priceTables.controller[کلید سازنده|نوع|درایو|توان] (سلول E27)
//   فلکه هرزگرد    → settings.priceTables.sheave (فقط ذخیره؛ سلول معادلی در شیت نیست)
//   تراول کابل     → settings.travelCablePrices[برند] (سلول F89)
//   آهنکشی و ریل   → «قیمت پایه»: فرمول F153 — بقیه فقط ذخیره
//   مکانیک         → فرمول F156

import { DOOR_PRICE_LIST, DOOR_PRICE_HEIGHTS } from './doorPriceList.js';
import { doorPriceKey } from './doorPriceOverrides.js';

/* ── ریل: هر (سازنده، نوع) یک سلول قیمت در شیت «Price Analysis» دارد ── */
export const RAIL_CELLS = {
  'M.F|T5': 'P24',
  'M.F|T9': 'P26',
  'M.F|T16T90': 'P28',
  'M.F|T16T89': 'P29',
  'چیلیک|T5': 'O24',
  'چیلیک|T9': 'O26',
  'چیلیک|T16T90': 'O28',
  'چیلیک|T16T89': 'O29',
  'سوپرساورا چین|T5': 'N24',
  'سوپرساورا چین|T9': 'N26',
  'سوپرساورا چین|T16T90': 'N28',
  'سوپرساورا چین|T16T89': 'N29'
};

export function railRowKey(cells) {
  return `${String(cells[0] || '').trim()}|${String(cells[1] || '').trim()}`;
}

export function railCellFor(cells) {
  return RAIL_CELLS[railRowKey(cells)] || null;
}

/* ── استیل درب: پنج ستون قیمتِ اکسل (کرایه و چسب، دستمزد، نقره‌ای، طلابی، دودی) ── */
export const STEEL_PRICE_KEYS = ['glue', 'labor', 'silver', 'gold', 'smoke'];
/* ?v=262 — «کرایه و چسب» و «دستمزد» هم سلول دارند (P16/Q16) و داخل فرمول قیمت درب استیل
   (O20/S20) استفاده می‌شوند؛ پس مثل سه رنگ ورق، مستقیم به unitPrices وصل‌اند. */
export const STEEL_CELLS = { glue: 'P16', labor: 'Q16', silver: 'T19', gold: 'R19', smoke: 'P19' };

/* ?v=262 — عدد پیش‌فرض شیت برای سلول‌هایی که در تنظیمات قیمت واحد نیستند (P16/Q16) */
export const STEEL_CELL_DEFAULTS = { P16: 1_000_000, Q16: 4_500_000 };

/* ── تابلو فرمان: کلید هر ترکیب ── */
export function controllerKey({ brand, elevatorType, drive, power } = {}) {
  return [brand, elevatorType, drive, power].map((part) => String(part ?? '').trim()).join('|');
}

/* قیمت مؤثر تابلو فرمان: قیمت همان ترکیب، وگرنه کاتالوگ برند، وگرنه سلول E27 */
export function controllerConfigPrice(settings, inputs) {
  const table = (settings && settings.priceTables && settings.priceTables.controller) || {};
  const key = controllerKey({
    brand: inputs && inputs.controllerBrand,
    elevatorType: inputs && inputs.elevatorType,
    drive: inputs && inputs.drive,
    power: inputs && inputs.panelPower
  });
  const value = Number(table[key]);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/* ── درب: قیمت پایهٔ هر ردیف برای یک ارتفاع + مقدار دستی ── */
export function doorBasePrice(height, brand, type, width, leaves, which) {
  const h = DOOR_PRICE_HEIGHTS.includes(Number(height)) ? Number(height) : 200;
  const groups = DOOR_PRICE_LIST[String(h)] || DOOR_PRICE_LIST['200'] || [];
  const group = groups.find((g) => g.brand === brand && g.type === type);
  if (!group) return null;
  const row = group.rows.find((r) => r.w === Number(width) && r.l === Number(leaves));
  if (!row) return null;
  const value = Number(row[which]);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/* ── ارتفاع بلند درب: مبالغ اضافه‌ای که داخل فرمول‌های N12/Q12 اکسل سخت‌کد شده‌اند ── */
export const DOOR_HEIGHT_EXCEL_ADDON = {
  floor: { 200: 0, 210: 4000000, 220: 4000000, 230: 5500000, 240: 5500000 },
  cabin: { 200: 0, 210: 4100000, 220: 4100000, 230: 4700000, 240: 4700000 }
};

/* ردیف مشترک «قیمت اضافهٔ ارتفاع» در جدول کارفرما؛ خالی = همان عدد اکسل */
export function heightAddonOverride(settings, height) {
  const table = (settings && settings.priceTables && settings.priceTables.heightAddon) || {};
  const h = Number(height) > 0 ? Number(height) : 200;
  const value = Number(table[String(h)]);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/* اختلاف عددِ واردشده با عدد اکسل، برای همان ارتفاع و همان درب (طبقه/کابین) */
export function heightAddonDelta(settings, height, which) {
  const override = heightAddonOverride(settings, height);
  if (override === null) return 0;
  const h = Number(height) > 0 ? Number(height) : 200;
  const excel = (DOOR_HEIGHT_EXCEL_ADDON[which] || {})[h] || 0;
  return override - excel;
}

export function doorRowPrice(settings, height, cells, which) {
  const [brand, type, width, leaves] = cells;
  const key = doorPriceKey(height, brand, type, width, leaves);
  const manual = Number((((settings && settings.doorPriceOverrides) || {})[key] || {})[which]);
  if (Number.isFinite(manual) && manual > 0) return { value: manual, manual: true };
  const base = doorBasePrice(height, brand, type, width, leaves, which);
  if (base === null) return { value: null, manual: false };
  /* ?v=254 — عدد ردیف مشترک ارتفاع جای عدد اکسل می‌نشیند (جدول باید مثل فاکتور باشد) */
  return { value: base + heightAddonDelta(settings, height, which), manual: false };
}

/* ── آهنکشی و ریل: فقط «قیمت پایه» در فرمول F153 نشسته است ── */
export const RAIL_INSTALL_DEFAULTS = { base: 6500000, angle: 750000, t5: 750000, t9: 1500000, above240: 750000 };

export function railInstallFormula(settings) {
  const params = { ...RAIL_INSTALL_DEFAULTS, ...((settings && settings.priceTables && settings.priceTables.railInstall) || {}) };
  const base = Number(params.base);
  const safeBase = Number.isFinite(base) && base > 0 ? Math.round(base) : RAIL_INSTALL_DEFAULTS.base;
  return `${safeBase}+IF(OR(E29="T16T90",E29="T16T89"),750000,0)+IF(OR(F29="T16T90",F29="T16T89"),750000,0)+IF(E12>13,1000000,0)-IF(E10="فقط آهنکشی شده",4500000,0)+IF(E10="آهنکشی با دور بسته",1000000,0)+IF(AND(E13="روملس",E18="پشت"),1000000,0)`;
}

/* ── مکانیک: نصب مکانیکال (F156) بر اساس نوع آسانسور ── */
export const MECHANIC_DEFAULTS = { 'گیربکس': 2500000, 'گیرلس': 3000000, 'روملس': 5500000 };

export function mechanicFormula(settings) {
  const params = { ...MECHANIC_DEFAULTS, ...((settings && settings.priceTables && settings.priceTables.mechanic) || {}) };
  const money = (key) => {
    const value = Number(params[key]);
    return Number.isFinite(value) && value > 0 ? Math.round(value) : MECHANIC_DEFAULTS[key];
  };
  // «گیرلس 1:1» در اکسل کارفرما نیست؛ همان مقدار فعلی شیت برایش نگه داشته می‌شود
  return `IF(E13="گیربکس",${money('گیربکس')},IF(E13="گیرلس 1:1",${money('گیرلس')},IF(E13="گیرلس",5000000,IF(E13="روملس",${money('روملس')},"استعلام شود"))))`;
}

/* ── پیش‌فرض‌های ماندگار در تنظیمات ── */
export function defaultPriceTables() {
  return {
    controller: {},
    sheave: {},
    steelExtra: { glue: null, labor: null },
    steelRows: {},
    heightAddon: {},
    railInstall: { ...RAIL_INSTALL_DEFAULTS },
    mechanic: { ...MECHANIC_DEFAULTS }
  };
}
