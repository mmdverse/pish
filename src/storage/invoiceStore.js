import { DEFAULT_SETTINGS } from '../core/defaults.js';

const SETTINGS_KEY = 'camac_settings_v1';
const INVOICES_KEY = 'camac_invoices_v1';

export function loadSettings() {
  const base = structuredClone(DEFAULT_SETTINGS);
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    // ?v=181 — اکسل قیمت‌ها آپدیت شده (نسخهٔ ۳). اگر تنظیمات ذخیره‌شده از نسخهٔ قدیمی است،
    // قیمت‌های پیش‌فرض جدید جای قیمت‌های قدیمی می‌نشینند و فقط ترجیحات کاربر حفظ می‌شود
    // (وگرنه قیمت‌های قدیمیِ ذخیره‌شده روی مرورگر کاربر باقی می‌ماند).
    if ((parsed.version ?? 1) !== base.version) {
      return {
        ...base,
        company: { ...base.company, ...(parsed.company || {}) },
        rates: { ...base.rates, ...(parsed.rates || {}) },
        parameters: { ...base.parameters, ...(parsed.parameters || {}) },
        options: { ...base.options, ...(parsed.options || {}) },
        defaults: { ...base.defaults, ...(parsed.defaults || {}) },
        formDefaults: {
          fields: { ...base.formDefaults.fields, ...((parsed.formDefaults || {}).fields || {}) },
          overrides: { ...base.formDefaults.overrides, ...((parsed.formDefaults || {}).overrides || {}) }
        },
        priceOverrides: { ...base.priceOverrides, ...(parsed.priceOverrides || {}) },
        doorPriceOverrides: { ...base.doorPriceOverrides, ...(parsed.doorPriceOverrides || {}) },
        priceTables: { ...base.priceTables, ...(parsed.priceTables || {}) }
      };
    }
    return {
      ...base,
      ...parsed,
      rates: { ...base.rates, ...(parsed.rates || {}) },
      parameters: { ...base.parameters, ...(parsed.parameters || {}) },
      unitPrices: { ...base.unitPrices, ...(parsed.unitPrices || {}) },
      priceOverrides: { ...base.priceOverrides, ...(parsed.priceOverrides || {}) },
      doorPriceOverrides: { ...base.doorPriceOverrides, ...(parsed.doorPriceOverrides || {}) },
      options: { ...base.options, ...(parsed.options || {}) },
      defaults: { ...base.defaults, ...(parsed.defaults || {}) },
      formDefaults: {
        fields: { ...base.formDefaults.fields, ...((parsed.formDefaults || {}).fields || {}) },
        overrides: { ...base.formDefaults.overrides, ...((parsed.formDefaults || {}).overrides || {}) }
      },
      travelCablePrices: { ...base.travelCablePrices, ...(parsed.travelCablePrices || {}) },
      motorPrices: { ...base.motorPrices, ...(parsed.motorPrices || {}) },
      cabinPrices: { ...base.cabinPrices, ...(parsed.cabinPrices || {}) },
      landingDoorPrices: { ...base.landingDoorPrices, ...(parsed.landingDoorPrices || {}) },
      cabinDoorPrices: { ...base.cabinDoorPrices, ...(parsed.cabinDoorPrices || {}) },
      controllerPrices: { ...base.controllerPrices, ...(parsed.controllerPrices || {}) },
      priceTables: { ...base.priceTables, ...(parsed.priceTables || {}) }
    };
  } catch {
    return base;
  }
}

export function saveSettings(settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function resetSettings() {
  localStorage.removeItem(SETTINGS_KEY);
  return structuredClone(DEFAULT_SETTINGS);
}

export function loadInvoices() {
  try {
    const raw = localStorage.getItem(INVOICES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveInvoice(invoiceRecord) {
  const list = loadInvoices();
  const idx = list.findIndex(x => x.id === invoiceRecord.id);
  const snapshot = structuredClone(invoiceRecord);
  if (idx >= 0) {
    list[idx] = snapshot;
  } else {
    list.unshift(snapshot);
  }
  localStorage.setItem(INVOICES_KEY, JSON.stringify(list));
  return snapshot;
}

export function deleteInvoice(id) {
  const list = loadInvoices().filter(x => x.id !== id);
  localStorage.setItem(INVOICES_KEY, JSON.stringify(list));
  return list;
}
