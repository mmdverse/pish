/**
 * ساخت دادهٔ نمونهٔ واقعی برای موتور PDF از همان موتور محاسبات برنامه.
 * هیچ عددی دستی نوشته نشده است؛ خروجی دقیقاً چیزی است که برنامه محاسبه می‌کند.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { calculateInvoice, DEFAULT_INPUTS } from '../src/calculations/engine.js';
import { DEFAULT_SETTINGS } from '../src/core/defaults.js';

const FA = '۰۱۲۳۴۵۶۷۸۹';
const toFa = (v) => String(v ?? '').replace(/[0-9]/g, (d) => FA[Number(d)]);

const inputs = {
  ...DEFAULT_INPUTS,
  customerName: 'آقای شاکری',
  projectName: 'الغدیر',
  location: 'قم',
  month: 'آذر',
  year: 1405,
  capacity: 6,
  stops: 4,
  floorToFloor: 3.6
};

const result = calculateInvoice(inputs, DEFAULT_SETTINGS);

const data = {
  ...inputs,
  railLength: result.meta?.railLength ?? null,
  totalText: toFa(Math.round(result.summary.grandTotal).toLocaleString('en-US')) + ' تومان',
  grandTotal: result.summary.grandTotal,
  totalInWords: result.summary?.grandTotalInWords ?? null,
  meta: result.meta ?? null
};

const out = process.argv[2] || 'engine/data/sample_invoice.json';
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(data, null, 1), 'utf8');
console.log('wrote', out, 'total', data.totalText, 'railLength', data.railLength);
console.log('meta keys', Object.keys(result.meta || {}));
