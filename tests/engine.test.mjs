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
import { DOOR_PRICE_LIST, DOOR_PRICE_HEIGHTS } from '../src/calculations/doorPriceList.js';
import { doorPriceKey } from '../src/calculations/doorPriceOverrides.js';
import { RAIL_CELLS } from '../src/calculations/priceTableWiring.js';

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
  assert.equal(result.summary.partsSubtotal, 1237001500);
  assert.equal(result.summary.partsProfit, 185550225);
  assert.equal(result.summary.installSubtotal, 88500000);
  assert.equal(result.summary.installProfit, 13275000);
  assert.equal(result.summary.transportCost, 12000000);
  assert.equal(result.summary.stdCost, 50000000);
  assert.equal(result.summary.grandTotal, 1586300000);
  assert.equal(result.summary.flatGrandTotal, 1586400000);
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
  assert.equal(doors.unitPrice, 35300000);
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
  assert.ok(custom.summary.flatGrandTotal > 1586400000);
});

test('قیمت هر تجهیز: فرمول اکسل مقدم بر کاتالوگ است و قیمت فرم/دستی مقدم بر همه', () => {
  const custom = structuredClone(DEFAULT_SETTINGS);
  custom.motorPrices['بهران بدون انکودر'] = 320000000;
  custom.cabinPrices['Economy'] = 360000000;
  custom.controllerPrices['آریان'] = 150000000;
  const result = calculateInvoice({ ...DEFAULT_INPUTS }, custom);
  // موتور مثل قبل از کاتالوگ تنظیمات
  assert.equal(result.priceInfo.motor.value, 320000000);
  assert.equal(result.items.find((i) => i.name === 'موتور').unitPrice, 320000000);
  // کابین: فرمول اکسل (N7) کاتالوگ را کنار می‌زند
  assert.equal(result.priceInfo.cabin.source, 'excel');
  assert.equal(result.priceInfo.cabin.value, 90000000);
  // تابلو فرمان: فرمول اکسل (#VALUE!) قیمت ندارد → کاتالوگ
  assert.equal(result.priceInfo.controller.source, 'settings');
  assert.equal(result.priceInfo.controller.value, 150000000);
  // قیمت دستی فرم بر فرمول مقدم است
  const manual = calculateInvoice({ ...DEFAULT_INPUTS, cabinPrice: 250000000 }, custom);
  assert.equal(manual.priceInfo.cabin.value, 250000000);
  assert.equal(manual.priceInfo.cabin.source, 'form');
});

// ?v=217 — همان چیزی که در اکسل با تغییر عرض درب/تعداد لته/برند عوض می‌شود
test('قیمت درب‌ها و کابین از فرمول اکسل و با عرض درب/تعداد لته/برند عوض می‌شود', () => {
  const base = calculateInvoice({ ...DEFAULT_INPUTS, doorWidth: 80, doorLeaves: 2 }, DEFAULT_SETTINGS);
  assert.equal(base.priceAnalysis.values.E20, 35300000);
  assert.equal(base.priceAnalysis.values.E21, 54700000);
  assert.equal(base.priceAnalysis.values.E19, 90000000);

  const wide = calculateInvoice({ ...DEFAULT_INPUTS, doorWidth: 110, doorLeaves: 3 }, DEFAULT_SETTINGS);
  assert.equal(wide.priceAnalysis.values.E20, 42100000);
  assert.equal(wide.priceAnalysis.values.E21, 61000000);
  assert.ok(wide.summary.grandTotal > base.summary.grandTotal);

  const samatic = calculateInvoice({ ...DEFAULT_INPUTS, landingDoorBrand: 'سماتیک' }, DEFAULT_SETTINGS);
  assert.equal(samatic.priceAnalysis.values.E20, 33620000);

  const bigCabin = calculateInvoice({ ...DEFAULT_INPUTS, capacity: 10 }, DEFAULT_SETTINGS);
  assert.equal(bigCabin.priceAnalysis.values.E19, 110000000);

  // ترکیبی که در لیست قیمت اکسل نیست: قیمت کاتالوگ می‌ماند و یادداشت «استعلام» می‌آید
  const unknown = calculateInvoice({ ...DEFAULT_INPUTS, doorWidth: 130 }, DEFAULT_SETTINGS);
  assert.equal(unknown.priceAnalysis.values.E20, 50350000);
  assert.equal(unknown.priceAnalysis.priceNotes.E20, 'استعلام');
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

// ?v=202 — فرمول جدید اکسل ۱۲۵ برای «استیل درب طبقه» (H56):
// اگر رنگ درب طبقه «رنگ کوره» باشد صفر، اگر وضعیت درب‌ها همه رنگ کوره باشد صفر،
// اگر پیلوت استیل باشد ۱، وگرنه به تعداد توقف‌ها.
test('استیل درب طبقه: رنگ کوره بودن درب طبقه، تعداد استیل را صفر می‌کند', () => {
  const painted = calculateInvoice(
    { ...DEFAULT_INPUTS, landingDoorSteel: 'رنگ کوره', doorStatus: 'همه درب ها استیل' },
    DEFAULT_SETTINGS
  );
  const row = painted.items.find((i) => i.name === 'استیل درب طبقه');
  assert.equal(row.qty, 0);
  assert.equal(painted.summary.grandTotal, 1586300000);
});

test('استیل درب طبقه: پیلوت استیل یک عدد و همه استیل به تعداد توقف', () => {
  const base = { ...DEFAULT_INPUTS, landingDoorSteel: 'استیل نقره ای' };
  const pilot = calculateInvoice({ ...base, doorStatus: 'درب پیلوت استیل' }, DEFAULT_SETTINGS);
  const all = calculateInvoice({ ...base, doorStatus: 'همه درب ها استیل' }, DEFAULT_SETTINGS);
  assert.equal(pilot.items.find((i) => i.name === 'استیل درب طبقه').qty, 1);
  assert.equal(all.items.find((i) => i.name === 'استیل درب طبقه').qty, DEFAULT_INPUTS.stops);
  const paintedStatus = calculateInvoice({ ...base, doorStatus: 'همه درب ها رنگ کوره' }, DEFAULT_SETTINGS);
  assert.equal(paintedStatus.items.find((i) => i.name === 'استیل درب طبقه').qty, 0);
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
  const railT5 = client.items.find((i) => i.name === 'ریل T5');
  assert.equal(railT5.qty, 0);
  assert.equal(client.meta.effectiveRailLength, 0);
  assert.ok(client.installItems[0].total === 0);
});

test('ضریب سود قطعات از تنظیمات روی قیمت نهایی اثر می‌گذارد', () => {
  const custom = structuredClone(DEFAULT_SETTINGS);
  custom.rates.partsProfit = 0.2;
  const result = calculateInvoice({ ...DEFAULT_INPUTS }, custom);
  assert.equal(result.summary.partsProfit, Math.round(1237001500 * 0.2));
  assert.ok(result.summary.flatGrandTotal > 1586400000);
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
  assert.equal(result.paymentPlan[0].value, 605000000);
  assert.equal(total, result.summary.flatGrandTotal);
});

test('مقادیر محاسباتی مشخصات دقیقاً معادل فایل مرجع است', () => {
  const { spec } = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  assert.equal(spec.E11, 16.6);
  assert.equal(spec.F11, 17.5);
  assert.equal(spec.F30, 137);
  assert.equal(spec.E16, 4);
  assert.equal(spec.E17, 10);
  assert.equal(spec.T26, 6.1);
  assert.equal(spec.S26, 15);
  assert.equal(spec.B14, 'با توان 6.1KW و جریان 15A');
  assert.equal(spec.R24, 'گیربکس');
});

test('ویرایش دستی طول مسیر روی طول ریل و جمع‌ها اثر می‌گذارد', () => {
  const base = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  const manual = calculateInvoice(
    { ...DEFAULT_INPUTS, manualOverrides: { E11: 20 } },
    DEFAULT_SETTINGS
  );
  assert.equal(manual.spec.E11, 20);
  assert.notEqual(manual.spec.F11, base.spec.F11);
  assert.notEqual(manual.summary.partsSubtotal, base.summary.partsSubtotal);
  assert.notEqual(manual.summary.grandTotal, base.summary.grandTotal);
});

test('پاک کردن مقدار دستی، محاسبه خودکار را برمی‌گرداند', () => {
  const withOverride = calculateInvoice(
    { ...DEFAULT_INPUTS, manualOverrides: { E11: 20 } },
    DEFAULT_SETTINGS
  );
  const cleared = calculateInvoice(
    { ...DEFAULT_INPUTS, manualOverrides: { E11: null } },
    DEFAULT_SETTINGS
  );
  assert.equal(withOverride.spec.E11, 20);
  assert.equal(cleared.spec.E11, 16.6);
  assert.equal(cleared.spec.F11, 17.5);
});

test('توان و آمپر موتور از برند، ظرفیت و سرعت محاسبه و قابل ویرایش دستی است', () => {
  const gev = calculateInvoice({ ...DEFAULT_INPUTS, motorBrand: 'بهران گیرلس 2:1', capacity: 8 }, DEFAULT_SETTINGS);
  assert.equal(gev.spec.T26, 4.5);
  assert.equal(gev.spec.S26, 11.2);
  const manual = calculateInvoice(
    { ...DEFAULT_INPUTS, manualOverrides: { T26: 9.9, S26: 22 } },
    DEFAULT_SETTINGS
  );
  assert.equal(manual.spec.T26, 9.9);
  assert.equal(manual.spec.S26, 22);
  assert.equal(manual.spec.B14, 'با توان 9.9KW و جریان 22A');
});

test('تعداد شیار و قطر بکسل بر اقلام وابسته اثر می‌گذارند', () => {
  const base = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  const manual = calculateInvoice(
    { ...DEFAULT_INPUTS, manualOverrides: { E16: 6, E17: 8 } },
    DEFAULT_SETTINGS
  );
  const row = (r) => manual.items.find((i) => i.row === r).qty;
  const baseRow = (r) => base.items.find((i) => i.row === r).qty;
  assert.equal(manual.spec.E16, 6);
  assert.equal(manual.spec.E17, 8);
  assert.notEqual(row(70), baseRow(70));
});

test('ابعاد وزنه دستی روی وزن‌ها اثر می‌گذارد', () => {
  const base = calculateInvoice({ ...DEFAULT_INPUTS, capacity: 12 }, DEFAULT_SETTINGS);
  const manual = calculateInvoice(
    { ...DEFAULT_INPUTS, capacity: 12, manualOverrides: { F30: 60 } },
    DEFAULT_SETTINGS
  );
  assert.equal(base.spec.F30, 137);
  assert.equal(manual.spec.F30, 60);
  const w = (res) => res.items.find((i) => i.row === 81).qty;
  assert.notEqual(w(manual), w(base));
});

test('همهٔ هفت فیلد محاسباتی فرم، کادر ویرایش‌پذیر دارند', () => {
  // ?v=239 — بدنهٔ برنامه از src/main.js به src/app/invoiceApp.js منتقل شد
  const src = fs.readFileSync(path.join(here, '..', 'src', 'app', 'invoiceApp.js'), 'utf8');
  ['E11', 'F11', 'F30', 'E16', 'E17', 'T26', 'S26'].forEach((cell) => {
    assert.ok(src.includes(`overrideField('${cell}'`), `فیلد ${cell} در فرم نیست`);
    assert.ok(src.includes(`${cell}: {`), `فیلد ${cell} در OVERRIDE_META نیست`);
  });
});

test('اخطار «نوع ریل» (B32) مثل اکسل ۱۲۵ ولی با پیام درست', () => {
  const b32 = (inputs) =>
    calculateInvoice({ ...DEFAULT_INPUTS, ...inputs }, DEFAULT_SETTINGS).warningItems
      .filter((w) => w.cell === 'B32')
      .map((w) => w.text);

  // ظرفیت ۱۲ + کابین T5 + کادر وزنه T16 → بدون اخطار
  assert.deepEqual(b32({ capacity: 12, railCabin: 'T5', railCw: 'T16T90' }), []);
  assert.deepEqual(b32({ capacity: 12, railCabin: 'T5', railCw: 'T16T89' }), []);

  // ظرفیت ۱۲ + کادر وزنه T9 → باید کادر وزنه T16 شود
  assert.match(b32({ capacity: 12, railCabin: 'T5', railCw: 'T9' })[0], /کادر وزنه باید T16/);

  // ظرفیت ۱۲ + کادر وزنه T16 ولی کابین T9 → پیام باید «کابین T5» را بگوید، نه «T16 بگذار»
  const cabinWrong = b32({ capacity: 12, railCabin: 'T9', railCw: 'T16T89' })[0];
  assert.match(cabinWrong, /ریل کابین باید T5/);
  assert.equal(/کادر وزنه باید T16/.test(cabinWrong), false);

  // ظرفیت ۱۵ + کابین T9 + کادر وزنه T16 → بدون اخطار
  assert.deepEqual(b32({ capacity: 15, railCabin: 'T9', railCw: 'T16T89' }), []);

  // ظرفیت ۱۵ + کابین T5 → پیام باید «کابین T9» را بگوید
  assert.match(b32({ capacity: 15, railCabin: 'T5', railCw: 'T16T89' })[0], /ریل کابین باید T9/);

  // طول مسیر ۳۸ تا ۵۰ متر (۱۳ توقف × ۳٫۶ متر = ۴۹ متر) هم قاعدهٔ میانی را فعال می‌کند
  const longRail = b32({ capacity: 6, stops: 13, floorToFloor: 3.6, railCabin: 'T5', railCw: 'T9' })[0];
  assert.match(longRail, /T16/);

  // فرم تازه (نوع ریل انتخاب نشده) → راهنمای انتخاب، نه اخطار «T16 بگذار»
  const fresh = b32({ capacity: 12, railCabin: '', railCw: '' })[0];
  assert.match(fresh, /انتخاب کنید/);

  // ظرفیت ۶ و طول مسیر کوتاه → هیچ اخطاری
  assert.deepEqual(b32({ capacity: 6, stops: 4, floorToFloor: 3.6, railCabin: 'T5', railCw: 'T9' }), []);
});

test('قیمت نهایی همان جمع گرد‌شدهٔ بخش‌هاست، نه جمع تخت اکسل', () => {
  const result = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  assert.equal(result.summary.grandTotal, result.breakdownTotal);
  assert.equal(result.summary.grandTotal, result.summary.breakdownTotal);
  assert.equal(result.summary.grandTotal, 1586300000);
  assert.equal(result.summary.flatGrandTotal, 1586400000);
});

test('جمع هر بخش با فایل اکسل یکی است', () => {
  const { stages } = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  const totals = Object.fromEntries(stages.map((s) => [s.key, s.total]));
  assert.equal(totals.rail, 268400000);
  assert.equal(totals.door, 238500000);
  assert.equal(totals.mechanical, 566300000);
  assert.equal(totals.electrical, 463100000);
  assert.equal(totals.standard, 50000000);
  assert.equal(totals.special, 0);
});

test('جمع مبالغ تفکیک‌شده با گردکردن هر بخش معادل اکسل است', () => {
  const result = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  assert.equal(result.excelBreakdownTotal, 1586300000);
  assert.equal(result.breakdownTotal, 1586300000);
});

test('بخش موارد خاص اقلام حفاظ/کارگاهی/اجناس اضافی و اجرت‌هایشان را جدا جمع می‌زند', () => {
  const rc = calculateInvoice(
    { ...DEFAULT_INPUTS, manualOverrides: { H136: 2, H159: 1 } },
    DEFAULT_SETTINGS
  );
  const special = rc.stages.find((s) => s.key === 'special');
  const partsBase = special.items.reduce((sum, it) => sum + it.total, 0);
  assert.equal(partsBase, 9 * 0 + 2 * 5500000);
  assert.ok(special.installProfit.amount > 0);
  assert.equal(
    special.total,
    Math.ceil((partsBase + partsBase * 0.15 + special.installProfit.base + special.installProfit.amount) / 100000) * 100000
  );
  assert.equal(rc.breakdownTotal, 1586300000 + special.total);
});

test('ویرایش تعداد یک قلم، جمع همان بخش را تغییر می‌دهد', () => {
  const base = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  const more = calculateInvoice({ ...DEFAULT_INPUTS, manualOverrides: { H37: 9 } }, DEFAULT_SETTINGS);
  const railBase = base.stages.find((s) => s.key === 'rail').total;
  const railMore = more.stages.find((s) => s.key === 'rail').total;
  assert.notEqual(railBase, railMore);
});

test('پیش‌فرض‌های فرم فقط کف تا کف ۳٫۶ را پر می‌کنند و بقیه فیلدها خالی می‌مانند', () => {
  assert.deepEqual(DEFAULT_SETTINGS.formDefaults.fields, { floorToFloor: 3.6 });
  assert.deepEqual(DEFAULT_SETTINGS.formDefaults.overrides, {});
  assert.equal(DEFAULT_SETTINGS.applyDefaults, true);
  assert.deepEqual(DEFAULT_SETTINGS.defaults, { layout: 'auto' });
});

test('قیمت ریل از جدول استعلام همان برند خوانده می‌شود', () => {
  const custom = structuredClone(DEFAULT_SETTINGS);
  custom.unitPrices.O24 = 9000000;
  const result = calculateInvoice({ ...DEFAULT_INPUTS, railBrand: 'چیلیک', railSpec: 'T5T9' }, custom);
  const t5 = result.items.find((it) => it.row === 37);
  assert.equal(t5.unitPrice, 9000000);
  const other = structuredClone(DEFAULT_SETTINGS);
  other.unitPrices.N24 = 20000000;
  const second = calculateInvoice({ ...DEFAULT_INPUTS, railBrand: 'سوپر ساورا چین', railSpec: 'T5T9' }, other);
  assert.equal(second.items.find((it) => it.row === 37).unitPrice, 20000000);
});

test('قیمت براکت و لقمه از جدول استعلام خوانده می‌شود', () => {
  const custom = structuredClone(DEFAULT_SETTINGS);
  custom.unitPrices.CA1 = 100000;
  custom.unitPrices.CA2 = 400000;
  custom.unitPrices.CA8 = 12000;
  const normal = calculateInvoice({ ...DEFAULT_INPUTS, bracketType: 'براکت معمولی' }, custom);
  assert.equal(normal.items.find((it) => it.row === 44).unitPrice, 100000);
  const heavy = calculateInvoice({ ...DEFAULT_INPUTS, bracketType: 'براکت غیر معمولی' }, custom);
  assert.equal(heavy.items.find((it) => it.row === 44).unitPrice, 400000);
});

test('قیمت ورق استیل درب‌ها از جدول استعلام خوانده می‌شود', () => {
  const custom = structuredClone(DEFAULT_SETTINGS);
  custom.unitPrices.P19 = 30000000;
  const result = calculateInvoice(
    { ...DEFAULT_INPUTS, landingDoorSteel: 'استیل دودی', doorWidth: 80, doorLeaves: 2 },
    custom
  );
  const steel = result.items.find((it) => it.row === 56);
  assert.ok(steel && steel.unitPrice > 0);
  const base = calculateInvoice(
    { ...DEFAULT_INPUTS, landingDoorSteel: 'استیل دودی', doorWidth: 80, doorLeaves: 2 },
    DEFAULT_SETTINGS
  );
  assert.ok(steel.unitPrice > base.items.find((it) => it.row === 56).unitPrice);
});

test('قیمت فلکه هرزگرد گیرلس با تغییر ظرفیت از جدول خوانده می‌شود', () => {
  const custom = structuredClone(DEFAULT_SETTINGS);
  custom.unitPrices.CA10 = 30000000;
  const big = calculateInvoice({ ...DEFAULT_INPUTS, capacity: 10 }, custom);
  assert.equal(big.items.find((it) => it.row === 80).unitPrice, 30000000);
  const small = calculateInvoice({ ...DEFAULT_INPUTS, capacity: 6 }, custom);
  assert.equal(small.items.find((it) => it.row === 80).unitPrice, 17500000);
});

test('ویرایش قیمت واحد هر ردیف از جدول قیمت‌ها روی محاسبه اثر می‌گذارد', () => {
  const custom = structuredClone(DEFAULT_SETTINGS);
  custom.priceOverrides = { F54: 60000000, F153: 90000000 };
  const result = calculateInvoice({ ...DEFAULT_INPUTS }, custom);
  assert.equal(result.items.find((it) => it.row === 54).unitPrice, 60000000);
  assert.equal(result.installItems.find((it) => it.row === 153).unitPrice, 90000000);
  assert.ok(result.summary.grandTotal > calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS).summary.grandTotal);
});

test('قیمت جدول تا وقتی دستی پاک نشود بر فرم مقدم است', () => {
  const custom = structuredClone(DEFAULT_SETTINGS);
  custom.priceOverrides = { F54: 60000000 };
  const withTable = calculateInvoice({ ...DEFAULT_INPUTS, landingDoorPrice: 50000000 }, custom);
  assert.equal(withTable.items.find((it) => it.row === 54).unitPrice, 60000000);
  const cleared = structuredClone(DEFAULT_SETTINGS);
  const plain = calculateInvoice({ ...DEFAULT_INPUTS, landingDoorPrice: 50000000 }, cleared);
  assert.equal(plain.items.find((it) => it.row === 54).unitPrice, 50000000);
});

test('ویرایش دستی داخل بلوک‌ها بر جدول قیمت‌ها مقدم است', () => {
  const custom = structuredClone(DEFAULT_SETTINGS);
  custom.priceOverrides = { F153: 90000000 };
  const result = calculateInvoice({ ...DEFAULT_INPUTS, manualOverrides: { F153: 1000000 } }, custom);
  assert.equal(result.installItems.find((it) => it.row === 153).unitPrice, 1000000);
});

test('درصدهای مالیات روی «جمع سطرها» اثر می‌گذارند و در جمع تفکیک‌شده نمی‌آیند', () => {
  const plain = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  assert.equal(plain.summary.performanceTax, 0);
  assert.equal(plain.summary.flatGrandTotal, 1586400000);

  const taxed = structuredClone(DEFAULT_SETTINGS);
  taxed.rates.performanceTax = 0.04;
  const withTax = calculateInvoice({ ...DEFAULT_INPUTS }, taxed);
  assert.equal(Math.round(withTax.summary.performanceTaxBase), 1586326725);
  assert.equal(Math.round(withTax.summary.performanceTax), Math.round(1586326725 * 0.04));
  assert.ok(withTax.summary.flatGrandTotal > plain.summary.flatGrandTotal);
  assert.equal(withTax.summary.grandTotal, plain.summary.grandTotal);
});

test('هزینهٔ نصب هر توقف و کل با و بدون استاندارد مثل اکسل خوانده می‌شود', () => {
  const { summary } = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  assert.equal(summary.perStop, 72000000);
  assert.equal(summary.installCostProject, 288000000);
  assert.equal(summary.perStopWithStandard, 84500000);
  assert.equal(summary.installCostWithStandard, 338000000);
});

test('ردیف سود هر بخش مانند اکسل پایه، درصد، سود و جمع را دارد', () => {
  const { stages } = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  const rail = stages.find((st) => st.key === 'rail');
  assert.equal(Math.round(rail.profit.base), 199362000);
  assert.equal(Math.round(rail.profit.rate * 100), 15);
  assert.equal(Math.round(rail.profit.amount), 29904300);
  assert.equal(Math.round(rail.profit.total), 229300000);
  assert.equal(Math.round(rail.total), 268400000);
});

// ?v=219 — ستون M.F در فایل اکسل خالی است؛ انتخاب آن نباید بی‌صدا ریل را صفر کند
test('برند ریل بدون قیمت (M.F) اخطار می‌دهد و با پرکردن قیمت رفع می‌شود', () => {
  const mf = calculateInvoice({ ...DEFAULT_INPUTS, railBrand: 'M.F' }, DEFAULT_SETTINGS);
  assert.ok(mf.railPriceWarning.includes('M.F'));
  assert.ok(mf.warningItems.some((w) => w.target === 'railBrand'));

  const chilik = calculateInvoice({ ...DEFAULT_INPUTS, railBrand: 'چیلیک' }, DEFAULT_SETTINGS);
  assert.equal(chilik.railPriceWarning, '');
  assert.equal(chilik.warningItems.some((w) => w.target === 'railBrand'), false);

  // نصب ریل توسط کارفرما → تعداد صفر است، پس اخطار لازم نیست
  const client = calculateInvoice(
    { ...DEFAULT_INPUTS, railBrand: 'M.F', railInstalledByClient: 'بله' },
    DEFAULT_SETTINGS
  );
  assert.equal(client.railPriceWarning, '');

  // ثبت قیمت ستون M.F در تنظیمات → اخطار برداشته می‌شود
  const priced = structuredClone(DEFAULT_SETTINGS);
  priced.unitPrices = { ...priced.unitPrices, P24: 20000000, P26: 40000000, P28: 60000000 };
  const fixed = calculateInvoice({ ...DEFAULT_INPUTS, railBrand: 'M.F' }, priced);
  assert.equal(fixed.railPriceWarning, '');
});

// ?v=221 — لیست قیمت درب‌های تب «جدول قیمت‌ها» باید عیناً از فرمول‌های N12/Q12 بیاید
test('لیست قیمت درب‌ها با فرمول‌های اکسل یکی است', () => {
  assert.deepEqual(DOOR_PRICE_HEIGHTS, [200, 210, 220, 230, 240]);
  const groups = DOOR_PRICE_LIST['200'];
  assert.equal(groups.length, 6);
  const pick = (brand, type, w, l) => {
    const group = groups.find((g) => g.brand === brand && g.type === type);
    return group && group.rows.find((r) => r.w === w && r.l === l);
  };
  assert.deepEqual(pick('یاران', 'تلسکوپی', 80, 2), { w: 80, l: 2, floor: 35300000, cabin: 54700000 });
  assert.deepEqual(pick('یاران', 'تلسکوپی', 110, 3), { w: 110, l: 3, floor: 42100000, cabin: 61000000 });
  assert.deepEqual(pick('سماتیک', 'سانترال', 110, 2), { w: 110, l: 2, floor: 42250000, cabin: 61780000 });
  assert.deepEqual(pick('سلکوم یاران', 'سانترال', 90, 2), { w: 90, l: 2, floor: 42100000, cabin: 60300000 });
  // سماتیک سه‌لته در اکسل قیمت ندارد
  assert.equal(pick('سماتیک', 'تلسکوپی', 80, 3), undefined);

  // مقایسهٔ مستقیم با موتور فرمول (جلوگیری از قدیمی‌شدن فایل تولیدشده)
  const samples = [
    ['سماتیک', 'تلسکوپی', 70, 2],
    ['یاران', 'سانترال', 120, 2],
    ['سلکوم یاران', 'تلسکوپی', 100, 2]
  ];
  samples.forEach(([brand, type, width, leaves]) => {
    const model = new SheetModel({
      formulas: sheetGraph,
      literals: sheetLiterals,
      overrides: { N11: brand, O11: type, P11: width, Q11: leaves, R11: 200 }
    });
    const row = pick(brand, type, width, leaves);
    assert.equal(row.floor, Math.round(Number(model.getCell('N12'))));
    assert.equal(row.cabin, Math.round(Number(model.getCell('Q12'))));
  });
});

// ?v=222 — قیمت دستی روی یک ردیف لیست درب‌ها باید جای فرمول اکسل را بگیرد
test('قیمت دستی لیست درب‌ها روی فاکتور اعمال می‌شود و با پاک‌شدن برمی‌گردد', () => {
  const base = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  const baseDoor = base.priceInfo.landingDoor.value;
  assert.ok(baseDoor > 0);
  assert.equal(base.priceInfo.landingDoor.source, 'excel');

  const key = doorPriceKey(
    DEFAULT_INPUTS.doorHeight,
    DEFAULT_INPUTS.landingDoorBrand,
    DEFAULT_INPUTS.doorType,
    DEFAULT_INPUTS.doorWidth,
    DEFAULT_INPUTS.doorLeaves
  );
  const withManual = calculateInvoice(
    { ...DEFAULT_INPUTS },
    { ...DEFAULT_SETTINGS, doorPriceOverrides: { [key]: { floor: 40000000 } } }
  );
  assert.equal(withManual.priceInfo.landingDoor.value, 40000000);
  assert.equal(withManual.priceInfo.landingDoor.source, 'doorList');
  // درب کابین دست نخورده و از اکسل می‌آید
  assert.equal(withManual.priceInfo.cabinDoor.source, 'excel');
  // قیمت درب طبقه در تعداد توقف ضرب می‌شود، پس تغییر جمع کل باید مضربی از اختلاف واحد باشد
  const delta = withManual.summary.partsSubtotal - base.summary.partsSubtotal;
  const unitDelta = 40000000 - baseDoor;
  assert.ok(unitDelta > 0, 'قیمت دستی باید بالاتر از قیمت اکسل باشد');
  assert.equal(delta % unitDelta, 0);
  assert.ok(delta >= unitDelta, 'تغییر قیمت درب باید در جمع قطعات اثر کند');
  assert.ok(withManual.summary.grandTotal > base.summary.grandTotal);

  // قیمتی که کاربر مستقیم در فرم نوشته، از لیست هم بالاتر است
  const formManual = calculateInvoice(
    { ...DEFAULT_INPUTS, landingDoorPrice: 45000000 },
    { ...DEFAULT_SETTINGS, doorPriceOverrides: { [key]: { floor: 40000000 } } }
  );
  assert.equal(formManual.priceInfo.landingDoor.value, 45000000);
  assert.equal(formManual.priceInfo.landingDoor.source, 'form');

  // ردیف دیگر همان برند دستی‌ها را ارث نمی‌برد
  const otherWidth = calculateInvoice(
    { ...DEFAULT_INPUTS, doorWidth: 90 },
    { ...DEFAULT_SETTINGS, doorPriceOverrides: { [key]: { floor: 40000000 } } }
  );
  assert.equal(otherWidth.priceInfo.landingDoor.source, 'excel');
});

/* ── ?v=253 — جدول قیمت‌های اکسل کارفرما (جدول.xlsx) و اتصالشان به محاسبه ── */

test('ساختار جدول‌های قیمت دقیقاً از اکسل کارفرما و به همان ترتیب است', async () => {
  const { PRICE_TABLE_BLOCKS } = await import('../src/data/priceTables.js');
  assert.deepEqual(
    PRICE_TABLE_BLOCKS.map((block) => block.id),
    [
      'rail',
      'landing-door',
      'cabin-door',
      'door-height',
      'steel',
      'controller',
      'sheave',
      'travel-cable',
      'rail-install',
      'mechanic'
    ]
  );
  const counts = Object.fromEntries(PRICE_TABLE_BLOCKS.map((b) => [b.id, (b.rows || []).length]));
  assert.equal(counts.rail, 12);
  assert.equal(counts['landing-door'], 49);
  assert.equal(counts['cabin-door'], 49);
  assert.equal(counts.steel, 21);
  assert.equal(counts.controller, 50);
  assert.equal(counts.sheave, 2);
  assert.equal(counts['travel-cable'], 5);
  const heights = PRICE_TABLE_BLOCKS.find((b) => b.id === 'door-height');
  assert.deepEqual(heights.values, [210, 220, 230, 240]);
  const railInstall = PRICE_TABLE_BLOCKS.find((b) => b.id === 'rail-install');
  assert.deepEqual(railInstall.values, [6500000, 750000, 750000, 1500000, 750000]);
  const mechanic = PRICE_TABLE_BLOCKS.find((b) => b.id === 'mechanic');
  assert.deepEqual(mechanic.values, [2500000, 3000000, 5500000]);
});

test('قیمت هر ردیف ریل به سلول درست شیت وصل است', async () => {
  const { railCellFor } = await import('../src/calculations/priceTableWiring.js');
  assert.equal(railCellFor(['M.F', 'T5']), 'P24');
  assert.equal(railCellFor(['M.F', 'T16T89']), 'P29');
  assert.equal(railCellFor(['چیلیک', 'T9']), 'O26');
  assert.equal(railCellFor(['سوپرساورا چین', 'T16T90']), 'N28');
  // ۱۲ ترکیب جدول اکسل باید همه سلول داشته باشند
  const { PRICE_TABLE_BLOCKS } = await import('../src/data/priceTables.js');
  const rail = PRICE_TABLE_BLOCKS.find((b) => b.id === 'rail');
  assert.equal(rail.rows.filter((row) => railCellFor(row.cells)).length, 12);
});

test('ویرایش قیمت ریل در جدول، جمع کل را عوض می‌کند', () => {
  const base = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  const netCell = RAIL_CELLS['چیلیک|T5'];
  const changed = calculateInvoice(
    { ...DEFAULT_INPUTS },
    { ...DEFAULT_SETTINGS, unitPrices: { ...DEFAULT_SETTINGS.unitPrices, [netCell]: 20000000 } }
  );
  assert.ok(changed.summary.grandTotal > base.summary.grandTotal, 'قیمت بالاتر ریل باید جمع کل را بالا ببرد');
  assert.notEqual(changed.summary.partsSubtotal, base.summary.partsSubtotal);
});

test('قیمت تابلو فرمان به ترکیب سازنده/نوع/درایو/توان وصل است (E27)', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    priceTables: {
      ...DEFAULT_SETTINGS.priceTables,
      controller: { 'آریان|گیربکس|HPmont|7.5 KW': 200000000 }
    }
  };
  const withConfig = calculateInvoice({ ...DEFAULT_INPUTS }, settings);
  const base = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  assert.equal(withConfig.priceInfo.controller.value, 200000000);
  assert.equal(base.priceInfo.controller.value, 158000000);
  assert.ok(withConfig.summary.grandTotal > base.summary.grandTotal);

  // ترکیب دیگر همان قیمت را نمی‌گیرد (برمی‌گردد به قیمت کاتالوگ برند)
  const otherConfig = calculateInvoice({ ...DEFAULT_INPUTS, drive: 'یاسکاوا' }, settings);
  assert.equal(otherConfig.priceInfo.controller.value, 158000000);
});

test('قیمت تراول کابل هر برند در جدول، در F89 اثر می‌گذارد', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    travelCablePrices: { ...DEFAULT_SETTINGS.travelCablePrices, 'گلشنی': 5000000 }
  };
  const base = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  const changed = calculateInvoice({ ...DEFAULT_INPUTS }, settings);
  assert.ok(changed.summary.grandTotal > base.summary.grandTotal);
  // برند دیگر دست نمی‌خورد
  const otherBrand = calculateInvoice({ ...DEFAULT_INPUTS, travelCableBrand: 'MKS' }, settings);
  const otherBrandBase = calculateInvoice({ ...DEFAULT_INPUTS, travelCableBrand: 'MKS' }, DEFAULT_SETTINGS);
  assert.equal(otherBrand.summary.grandTotal, otherBrandBase.summary.grandTotal);
});

test('آهنکشی (F153) و مکانیک (F156) از جدول قیمت‌ها می‌آیند', () => {
  const base = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  const railBase = calculateInvoice(
    { ...DEFAULT_INPUTS },
    { ...DEFAULT_SETTINGS, priceTables: { ...DEFAULT_SETTINGS.priceTables, railInstall: { ...DEFAULT_SETTINGS.priceTables.railInstall, base: 7000000 } } }
  );
  assert.ok(railBase.summary.installSubtotal > base.summary.installSubtotal, 'قیمت پایهٔ آهنکشی باید در اجرت نصب اثر کند');

  const mechanic = calculateInvoice(
    { ...DEFAULT_INPUTS },
    { ...DEFAULT_SETTINGS, priceTables: { ...DEFAULT_SETTINGS.priceTables, mechanic: { 'گیربکس': 9000000, 'گیرلس': 3000000, 'روملس': 5500000 } } }
  );
  assert.ok(mechanic.summary.installSubtotal > base.summary.installSubtotal, 'اجرت مکانیک باید اثر کند');

  // نوع آسانسور دیگر، پارامتر خودش را می‌گیرد
  const roomless = calculateInvoice(
    { ...DEFAULT_INPUTS, elevatorType: 'روملس' },
    { ...DEFAULT_SETTINGS, priceTables: { ...DEFAULT_SETTINGS.priceTables, mechanic: { ...DEFAULT_SETTINGS.priceTables.mechanic, 'روملس': 12000000 } } }
  );
  const roomlessBase = calculateInvoice({ ...DEFAULT_INPUTS, elevatorType: 'روملس' }, DEFAULT_SETTINGS);
  assert.ok(roomless.summary.installSubtotal > roomlessBase.summary.installSubtotal);
});

test('قیمت ورق استیل درب (نقره‌ای/طلایی/دودی) از جدول به T19/R19/P19 وصل است', () => {
  const silver = { ...DEFAULT_INPUTS, doorStatus: 'همه درب ها استیل', landingDoorSteel: 'استیل نقره ای' };
  const base = calculateInvoice(silver, DEFAULT_SETTINGS);
  const changed = calculateInvoice(silver, { ...DEFAULT_SETTINGS, unitPrices: { ...DEFAULT_SETTINGS.unitPrices, T19: 40000000 } });
  assert.ok(changed.summary.grandTotal > base.summary.grandTotal);

  const smoke = { ...silver, landingDoorSteel: 'استیل دودی' };
  const smokeBase = calculateInvoice(smoke, DEFAULT_SETTINGS);
  const smokeChanged = calculateInvoice(smoke, { ...DEFAULT_SETTINGS, unitPrices: { ...DEFAULT_SETTINGS.unitPrices, P19: 60000000 } });
  assert.ok(smokeChanged.summary.grandTotal > smokeBase.summary.grandTotal);
});

test('پیش‌فرض جدول‌ها همان قیمت‌های فعلی برنامه است (جمع کل دست‌نخورده)', () => {
  const result = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  assert.equal(result.summary.grandTotal, 1586300000);
  assert.deepEqual(DEFAULT_SETTINGS.priceTables.mechanic, { 'گیربکس': 2500000, 'گیرلس': 3000000, 'روملس': 5500000 });
  assert.deepEqual(DEFAULT_SETTINGS.priceTables.railInstall, { base: 6500000, angle: 750000, t5: 750000, t9: 1500000, above240: 750000 });
});

/* ── ?v=254 — ارتفاع بلند درب: فیلد فرم + ردیف قیمت مشترک (ردیف دوم جدول اکسل) ── */

test('فیلد «ارتفاع درب» فرم واقعاً قیمت درب طبقه و کابین را عوض می‌کند', () => {
  const at = (h) => calculateInvoice({ ...DEFAULT_INPUTS, doorHeight: h }, DEFAULT_SETTINGS);
  const d200 = at(200);
  const d210 = at(210);
  const d230 = at(230);
  const d240 = at(240);
  assert.equal(Math.round(d200.priceInfo.landingDoor.value), 35300000);
  assert.equal(Math.round(d210.priceInfo.landingDoor.value), 39300000); // +۴٬۰۰۰٬۰۰۰
  assert.equal(Math.round(d230.priceInfo.landingDoor.value), 40800000); // +۵٬۵۰۰٬۰۰۰
  assert.equal(Math.round(d240.priceInfo.landingDoor.value), 40800000); // ۲۴۰ = ۲۳۰
  assert.equal(Math.round(d200.priceInfo.cabinDoor.value), 54700000);
  assert.equal(Math.round(d210.priceInfo.cabinDoor.value), 58800000); // +۴٬۱۰۰٬۰۰۰
  assert.equal(Math.round(d230.priceInfo.cabinDoor.value), 59400000); // +۴٬۷۰۰٬۰۰۰
  // ۲۲۰ مثل ۲۱۰ و ۲۴۰ مثل ۲۳۰ (طبق فرمول اکسل)
  assert.equal(Math.round(at(220).priceInfo.landingDoor.value), 39300000);
  assert.ok(d230.summary.grandTotal > d200.summary.grandTotal);
});

test('ردیف قیمتِ ارتفاع (مشترک طبقه/کابین) جای مبلغ اکسل می‌نشیند', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    priceTables: { ...DEFAULT_SETTINGS.priceTables, heightAddon: { '230': 8000000 } }
  };
  const base = calculateInvoice({ ...DEFAULT_INPUTS, doorHeight: 230 }, DEFAULT_SETTINGS);
  const changed = calculateInvoice({ ...DEFAULT_INPUTS, doorHeight: 230 }, settings);
  // طبقه: ۵٬۵۰۰٬۰۰۰ → ۸٬۰۰۰٬۰۰۰ و کابین: ۴٬۷۰۰٬۰۰۰ → ۸٬۰۰۰٬۰۰۰
  assert.equal(Math.round(changed.priceInfo.landingDoor.value) - Math.round(base.priceInfo.landingDoor.value), 2500000);
  assert.equal(Math.round(changed.priceInfo.cabinDoor.value) - Math.round(base.priceInfo.cabinDoor.value), 3300000);

  // ارتفاع ۲۰۰ (استاندارد) اصلاً اضافه‌ای ندارد
  const std = calculateInvoice({ ...DEFAULT_INPUTS, doorHeight: 200 }, settings);
  const stdBase = calculateInvoice({ ...DEFAULT_INPUTS, doorHeight: 200 }, DEFAULT_SETTINGS);
  assert.equal(std.priceInfo.landingDoor.value, stdBase.priceInfo.landingDoor.value);

  // قیمت دستیِ همان ردیف درب همچنان بالاتر از همه است
  const manual = calculateInvoice(
    { ...DEFAULT_INPUTS, doorHeight: 230 },
    { ...settings, doorPriceOverrides: { '230|یاران|تلسکوپی|80|2': { floor: 99000000 } } }
  );
  assert.equal(Math.round(manual.priceInfo.landingDoor.value), 99000000);
});

test('پیش‌فرض‌های v254 جمع کل را جابه‌جا نمی‌کنند', () => {
  const result = calculateInvoice({ ...DEFAULT_INPUTS }, DEFAULT_SETTINGS);
  assert.equal(result.summary.grandTotal, 1586300000);
  assert.deepEqual(DEFAULT_SETTINGS.priceTables.heightAddon, {});
  assert.equal(DEFAULT_INPUTS.doorHeight, 200);
});

test('کرایه و چسب (P16) و دستمزد (Q16) استیل، قیمت درب استیل را جابه‌جا می‌کنند', async () => {
  const wiring = await import('../src/calculations/priceTableWiring.js');
  assert.deepEqual(wiring.STEEL_CELLS, {
    glue: 'P16',
    labor: 'Q16',
    silver: 'T19',
    gold: 'R19',
    smoke: 'P19'
  });
  assert.equal(wiring.STEEL_CELL_DEFAULTS.P16, 1000000);
  assert.equal(wiring.STEEL_CELL_DEFAULTS.Q16, 4500000);

  const inputs = { ...DEFAULT_INPUTS, doorStatus: 'همه درب ها استیل', landingDoorSteel: 'استیل نقره ای' };
  const base = calculateInvoice(inputs, DEFAULT_SETTINGS);
  const withGlue = calculateInvoice(inputs, {
    ...DEFAULT_SETTINGS,
    unitPrices: { ...DEFAULT_SETTINGS.unitPrices, P16: 3000000 }
  });
  const withLabor = calculateInvoice(inputs, {
    ...DEFAULT_SETTINGS,
    unitPrices: { ...DEFAULT_SETTINGS.unitPrices, Q16: 7000000 }
  });
  assert.ok(withGlue.summary.grandTotal > base.summary.grandTotal);
  assert.ok(withLabor.summary.grandTotal > base.summary.grandTotal);
});
