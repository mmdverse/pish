import { DEFAULT_SETTINGS } from '../core/defaults.js';

const SETTINGS_KEY = 'camac_settings_v1';
const INVOICES_KEY = 'camac_invoices_v1';

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    return { ...structuredClone(DEFAULT_SETTINGS), ...JSON.parse(raw) };
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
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
