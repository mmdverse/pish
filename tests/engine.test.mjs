import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { calculateInvoice, DEFAULT_INPUTS } from '../src/calculations/engine.js';
import { SheetModel } from '../src/calculations/formulaEngine.js';
import sheetGraph from '../src/calculations/sheetGraph.js';
import sheetLiterals from '../src/calculations/sheetLiterals.js';
import { DEFAULT_SETTINGS } from '../src/core/defaults.js';

const here = path.dirname(fileURLToPath(import.meta.url));

test('موتور فرمول با تمام سلول‌های فایل مرجع مطابقت دارد', () => {
  const cached = JSON.parse(fs.readFileSync(path.join(here, 'sheetCachedValues.json'), 'utf8'));
  const model = new SheetModel({ formulas: sheetGraph, literals: sheetLiterals });
  const diffs = [];
  const knownExcelErrors = new Set(['S12']);
  Object.entries(cached).forEach(([ref, expected]) => {
    if (knownExcelErrors.has(ref)) return;
    const got = model.getCell(ref);
    const norm = (v) => (v === null || v === undefined ? '' : typeof v === 'number' ? Math.round(v * 1000) / 1000 : String(v).trim());
    if (norm(got) !== norm(expected)) diffs.push(`${ref}: ${expected} != ${got}`);
  });
  assert.deepEqual(diffs, []);
});

test('محاسبه پیش‌فرض دقیقاً معادل Invoice.xlsx است', () => {
  const result = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  assert.equal(result.summary.partsSubtotal, 1502557500);
  assert.equal(result.summary.partsProfit, 225383625);
  assert.equal(result.summary.installSubtotal, 88500000);
  assert.equal(result.summary.installProfit, 13275000);
  assert.equal(result.summary.transportCost, 12000000);
  assert.equal(result.summary.stdCost, 50000000);
  assert.equal(result.summary.grandTotal, 1891800000);
});

test('طول مسیر و طول محاسبه ریل مطابق فایل مرجع', () => {
  const result = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  assert.equal(result.meta.railLength, 16.6);
  assert.equal(result.meta.effectiveRailLength, 17.5);
});

test('موقعیت پروژه بر اجرت و قیمت نهایی اثر می‌گذارد', () => {
  const qom = calculateInvoice({ ...DEFAULT_INPUTS, location: 'قم' }, DEFAULT_SETTINGS);
  const suburb = calculateInvoice({ ...DEFAULT_INPUTS, location: 'حومه' }, DEFAULT_SETTINGS);
  const town = calculateInvoice({ ...DEFAULT_INPUTS, location: 'شهرستان' }, DEFAULT_SETTINGS);
  assert.ok(suburb.summary.installSubtotal > qom.summary.installSubtotal);
  assert.ok(town.summary.installSubtotal > suburb.summary.installSubtotal);
  assert.equal(qom.summary.installSubtotal, 88500000);
  assert.equal(suburb.summary.installSubtotal, 127750000);
  assert.equal(town.summary.installSubtotal, 167000000);
});

test('تعداد توقف، درب طبقه و اجرت را افزایش می‌دهد', () => {
  const four = calculateInvoice({ ...DEFAULT_INPUTS, stops: 4 }, DEFAULT_SETTINGS);
  const eight = calculateInvoice({ ...DEFAULT_INPUTS, stops: 8 }, DEFAULT_SETTINGS);
  assert.ok(eight.summary.grandTotal > four.summary.grandTotal);
  const doors = eight.items.find((i) => i.name === 'درب طبقه');
  assert.equal(doors.qty, 8);
  assert.equal(doors.unitPrice, 47550000);
});

test('قیمت درب و کابین از فرم/تنظیمات قابل تغییر است', () => {
  const custom = calculateInvoice(
    { ...DEFAULT_INPUTS, landingDoorPrice: 60000000, cabinDoorPrice: 90000000, cabinPrice: 400000000 },
    DEFAULT_SETTINGS
  );
  const door = custom.items.find((i) => i.name === 'درب طبقه');
  const cabinDoor = custom.items.find((i) => i.name === 'درب کابین');
  const cabin = custom.items.find((i) => i.name === 'کابین');
  assert.equal(door.unitPrice, 60000000);
  assert.equal(cabinDoor.unitPrice, 90000000);
  assert.equal(cabin.unitPrice, 400000000);
  assert.ok(custom.summary.grandTotal > 1891800000);
});

test('قیمت هر تجهیز از کاتالوگ تنظیمات خوانده می‌شود', () => {
  const custom = structuredClone(DEFAULT_SETTINGS);
  custom.motorPrices['بهران بدون انکودر'] = 320000000;
  custom.cabinPrices['Economy'] = 360000000;
  custom.landingDoorPrices['یاران'] = 50000000;
  custom.cabinDoorPrices['تلسکوپی'] = 80000000;
  const result = calculateInvoice({ ...DEFAULT_INPUTS }, custom);
  assert.equal(result.priceInfo.motor.value, 320000000);
  assert.equal(result.priceInfo.cabin.value, 360000000);
  assert.equal(result.priceInfo.landingDoor.value, 50000000);
  assert.equal(result.priceInfo.cabinDoor.value, 80000000);
  assert.equal(result.items.find((i) => i.name === 'موتور').unitPrice, 320000000);
});

test('قیمت واردشده در فرم فقط برای همان فاکتور اعمال می‌شود', () => {
  const custom = structuredClone(DEFAULT_SETTINGS);
  custom.motorPrices['بهران بدون انکودر'] = 320000000;
  const formValue = calculateInvoice({ ...DEFAULT_INPUTS, motorPrice: 300000000 }, custom);
  assert.equal(formValue.priceInfo.motor.value, 300000000);
  assert.equal(formValue.priceInfo.motor.source, 'form');
  const settingsValue = calculateInvoice({ ...DEFAULT_INPUTS }, custom);
  assert.equal(settingsValue.priceInfo.motor.value, 320000000);
  assert.equal(settingsValue.priceInfo.motor.source, 'settings');
});

test('استیل درب طبقه، ردیف استیل را فعال می‌کند', () => {
  const steel = calculateInvoice(
    { ...DEFAULT_INPUTS, landingDoorSteel: 'استیل نقره ای', doorStatus: 'همه درب ها استیل' },
    DEFAULT_SETTINGS
  );
  const steelRow = steel.items.find((i) => i.name === 'استیل درب طبقه');
  assert.ok(steelRow.qty > 0);
  assert.ok(steelRow.unitPrice > 0);
});

test('شاسی طبقه ارتفاع بلند، ردیف اضافه و قیمت شاسی را تغییر می‌دهد', () => {
  const normal = calculateInvoice({ ...DEFAULT_INPUTS, landingPanelStatus: 'شاسی پیلوت معمولی' }, DEFAULT_SETTINGS);
  const tall = calculateInvoice({ ...DEFAULT_INPUTS, landingPanelStatus: 'شاسی همه طبقات ارتفاع بلند 170cm' }, DEFAULT_SETTINGS);
  const tallRow = tall.items.find((i) => i.name === 'شاسی طبقه ارتفاع بلند');
  assert.ok(tallRow.total > 0);
  const normalLanding = normal.items.find((i) => i.name === 'شاسی طبقه');
  const tallLanding = tall.items.find((i) => i.name === 'شاسی طبقه');
  assert.ok(normalLanding.qty > tallLanding.qty);
});

test('نصب ریل توسط کارفرما، ریل و اجرت آهنکشی را صفر می‌کند', () => {
  const client = calculateInvoice({ ...DEFAULT_INPUTS, railInstalledByClient: 'بله' }, DEFAULT_SETTINGS);
  const railT5 = client.items.find((i) => i.name === 'T5 ریل');
  assert.equal(railT5.qty, 0);
  assert.equal(client.meta.effectiveRailLength, 0);
  assert.ok(client.installItems[0].total === 0);
});

test('ضریب سود قطعات از تنظیمات روی قیمت نهایی اثر می‌گذارد', () => {
  const custom = structuredClone(DEFAULT_SETTINGS);
  custom.rates.partsProfit = 0.2;
  const result = calculateInvoice({ ...DEFAULT_INPUTS }, custom);
  assert.equal(result.summary.partsProfit, Math.round(1502557500 * 0.2));
  assert.ok(result.summary.grandTotal > 1891800000);
});

test('استاندارد جدید، حفاظ‌ها و اجرت دال بتنی را اضافه می‌کند', () => {
  const withStd = calculateInvoice({ ...DEFAULT_INPUTS, newStandardItems: 'اضافه شود' }, DEFAULT_SETTINGS);
  const guards = withStd.items.filter((i) => i.category === 'حفاظ‌ها');
  assert.ok(guards.every((g) => g.qty === 1));
  assert.ok(withStd.installItems.find((i) => i.name === 'نصب دال بتنی').total > 0);
});

test('قیمت شاسی کابین از قیمت‌های پیش‌فرض تنظیمات خوانده می‌شود', () => {
  const custom = structuredClone(DEFAULT_SETTINGS);
  custom.unitPrices.E23 = 50000000;
  const result = calculateInvoice({ ...DEFAULT_INPUTS }, custom);
  const panel = result.items.find((i) => i.name === 'شاسی کابین');
  assert.equal(panel.unitPrice, 50000000);
  assert.equal(result.priceInfo.cabinPanel.value, 50000000);
});

test('برنامه پرداخت مطابق فایل مرجع محاسبه می‌شود', () => {
  const result = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  const total = result.paymentPlan.reduce((sum, p) => sum + p.value, 0);
  assert.equal(result.paymentPlan[0].value, 705000000);
  assert.equal(total, result.summary.grandTotal);
});
