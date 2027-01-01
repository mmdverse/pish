/**
 * ?v=276 — «فرم منبع حقیقت است»: هر مقداری که کاربر در فرم انتخاب می‌کند باید
 * عیناً در قالب دیده شود، حتی اگر PSD برای آن مقدار گزینه نداشته باشد.
 *
 * این فایل همان مغایرت‌هایی را می‌سنجد که در بازبینی v276 پیدا و رفع شدند:
 * ظرفیت/توقف/متراژ/تعداد درب کابین/نوع استعلام در قالب ۱، ریل و موتور و سیم بکسل
 * در قالب ۲، و درب‌ها و تراول کابل در قالب ۳.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildPlan } from '../src/pdf/psd/plan.js';
import { bindingFor } from '../src/pdf/psd/bindings.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = JSON.parse(fs.readFileSync(path.join(root, 'engine/data/user_1406.json'), 'utf8'));
const templates = new Map();

function template(id) {
  if (!templates.has(id)) {
    templates.set(id, JSON.parse(fs.readFileSync(path.join(root, `assets/psd/templates/${id}.json`), 'utf8')));
  }
  return templates.get(id);
}

/** نقشهٔ «نام لایه → متن نهایی» برای لایه‌های متنیِ دیده‌شده. */
function visibleTexts(id, data) {
  const tpl = template(id);
  const plan = buildPlan(tpl, bindingFor(id), { ...base, ...data });
  const byId = new Map();
  const walk = (node) => {
    byId.set(node.id, node);
    (node.children || []).forEach(walk);
  };
  tpl.layers.forEach(walk);
  const out = new Map();
  for (const [layerId, shown] of plan.visibility) {
    if (!shown) continue;
    const node = byId.get(layerId);
    if (!node || (node.children || []).length || !node.text) continue;
    const override = plan.text.get(node.id);
    const lines = Array.isArray(override) ? override : (node.text.lines || []).map((line) => line.text);
    out.set(node.name, lines);
  }
  return { map: out, report: plan.report };
}

function one(id, data, name) {
  const { map } = visibleTexts(id, data);
  const lines = map.get(name);
  assert.ok(lines, `لایهٔ «${name}» در قالب ${id} دیده نشد`);
  return lines.join(' ');
}

/* ─────────────── قالب ۱ — صفحهٔ مشخصات ─────────────── */

test('قالب ۱ — ظرفیت‌هایی که در PSD نیستند با مقدار فرم چاپ می‌شوند', () => {
  for (const [capacity, expected] of [[4, '۴ نفر'], [6, '۶ نفر'], [9, '۹ نفر'], [10, '۱۰ نفر'], [13, '۱۳ نفر'], [16, '۱۶ نفر']]) {
    const { map } = visibleTexts(1, { capacity });
    const values = [...map.values()].flat().filter((line) => /نفر/.test(line));
    assert.ok(values.some((line) => line.includes(expected)), `ظرفیت ${capacity} ⇒ ${expected} چاپ نشد (${values.join(' | ')})`);
    assert.ok(!values.some((line) => line.includes('برانکاردبر')), `ظرفیت ${capacity} اشتباهاً «برانکاردبر» شد`);
  }
});

test('قالب ۱ — ظرفیت ۱۴ همان «۱۴ نفر (برانکاردبر)» طرح می‌ماند', () => {
  const { map } = visibleTexts(1, { capacity: 14 });
  assert.ok([...map.values()].flat().some((line) => line.includes('۱۴ نفر (برانکاردبر)')));
});

test('قالب ۱ — توقف ۲ و ۱۶ (بیرون از بازهٔ PSD)', () => {
  assert.ok([...visibleTexts(1, { stops: 2 }).map.values()].flat().includes('۲ توقف'));
  assert.ok([...visibleTexts(1, { stops: 16 }).map.values()].flat().includes('۱۶ توقف'));
});

test('قالب ۱ — متراژ اعشاری با ممیز فارسی', () => {
  assert.ok([...visibleTexts(1, { railLength: 30.4 }).map.values()].flat().includes('۳۰/۴ متر'));
  assert.ok([...visibleTexts(1, { railLength: 41.8 }).map.values()].flat().includes('۴۱/۸ متر'));
});

test('قالب ۱ — سه درب کابین (PSD فقط تک/دو درب دارد)', () => {
  assert.ok([...visibleTexts(1, { cabinDoorsCount: 3 }).map.values()].flat().includes('سه درب'));
});

test('قالب ۱ — نوع کاربری اداری/تجاری هم چاپ می‌شود', () => {
  assert.ok([...visibleTexts(1, { usageType: 'اداری' }).map.values()].flat().includes('اداری'));
  assert.ok([...visibleTexts(1, { usageType: 'تجاری' }).map.values()].flat().includes('تجاری'));
});

/* ─────────────── قالب ۲ — قطعات مکانیکی ─────────────── */

test('قالب ۲ — ترکیب ریل بیرون از PSD (T9T9) در متن ردیف می‌آید', () => {
  const text = one(2, { railCabin: 'T9', railCw: 'T9', railBrand: 'چیلیک' }, 'چیلیک T9T16');
  assert.match(text, /T9T9/);
  assert.ok(!text.includes('T9T16'));
});

test('قالب ۲ — بال مقطع T16 از انتخاب فرم (۸۹/۹۰)', () => {
  const text = one(2, { railCabin: 'T9', railCw: 'T16T89', railBrand: 'M.F' }, 'MF T9T16');
  assert.match(text, /T9T16/);
  assert.match(text, /بال ۸۹/);
});

test('قالب ۲ — برند موتور موجود در فرم ولی غایب در PSD (ویتور)', () => {
  const { map } = visibleTexts(2, { motorBrand: 'ویتور', capacity: 4 });
  const line = [...map.values()].flat().find((l) => l.includes('ویتور'));
  assert.ok(line, 'نام برند موتور چاپ نشد');
  assert.match(line, /۴ نفر/);
});

test('قالب ۲ — ظرفیت موتور بیرون از ۶/۸/۱۰/۱۳', () => {
  const { map } = visibleTexts(2, { motorBrand: 'زیلابگ', capacity: 16 });
  const line = [...map.values()].flat().find((l) => l.includes('زیلابگ'));
  assert.match(line, /ظرفیت ۱۶ نفر/);
});

test('قالب ۲ — نسبت موتور (۱:۱ / ۲:۱) در متن می‌آید', () => {
  const { map } = visibleTexts(2, { motorBrand: 'مونودرایو 1:1', capacity: 10 });
  assert.ok([...map.values()].flat().some((l) => l.includes('مونودرایو ۱:۱')));
});

test('قالب ۲ — سیم بکسل ۱۲ (PSD فقط ۸ و ۱۰ دارد)', () => {
  const { map } = visibleTexts(2, { ropeDiameter: 12 });
  const lines = [...map.entries()].find(([name]) => name.startsWith('بکسل'));
  assert.ok(lines, 'ردیف سیم بکسل دیده نشد');
  const text = lines[1].join(' ');
  assert.match(text, /۱۹\*۱۲/);
  assert.match(text, /قطر ۱۲mm/);
});

test('قالب ۲ — ردیف «کرپی‌ها» خالی نمی‌ماند و سایز از قطر بکسل می‌آید', () => {
  for (const [rope, expected] of [[8, 'سایز ۸ آبکاری شده'], [10, 'سایز ۱۰ آبکاری شده'], [12, 'سایز ۱۲ آبکاری شده']]) {
    const { map } = visibleTexts(2, { ropeDiameter: rope });
    assert.equal((map.get('کرپی‌ها') || []).join(' '), 'کرپی‌ها');
    const value = [...map.entries()].find(([name]) => name.startsWith('سایز'));
    assert.ok(value, `ردیف کرپی برای قطر ${rope} خالی ماند`);
    assert.equal(value[1].join(' '), expected);
  }
});

/* ─────────────── قالب ۳ — درب‌ها و تراول کابل ─────────────── */

test('قالب ۳ — عرض/ارتفاع/لته/فینیش درب از فرم', () => {
  const text = one(
    3,
    { landingDoorBrand: 'یاران', doorWidth: 110, doorHeight: 220, doorLeaves: 3, doorStatus: 'همه درب ها استیل', cabinDoorSteel: 'استیل طلایی', landingDoorSteel: 'استیل دودی' },
    'کابین'
  );
  assert.match(text, /عرض ۱۱۰cm/);
  assert.match(text, /ارتفاع ۲۲۰cm/);
  assert.match(text, /سه لته/);
  assert.match(text, /تمام استیل خشدار طلایی/);
});

test('قالب ۳ — «همه درب ها رنگ کوره» به هر دو ردیف می‌رسد', () => {
  const { map } = visibleTexts(3, { doorStatus: 'همه درب ها رنگ کوره', doorColorType: 'کرم کوره' });
  for (const name of ['کابین', 'طبقه']) {
    const text = (map.get(name) || []).join(' ');
    assert.match(text, /تمام رنگ کوره کرم/, `ردیف ${name}`);
  }
});

test('قالب ۳ — برند تراول کابل غایب در PSD (دت وایلر) با چیدمان دو‌سطری', () => {
  const lines = visibleTexts(3, { travelCableBrand: 'دت وایلر' }).map.get('گلشنی');
  assert.equal(lines.length, 2, 'ردیف باید دو سطر بماند');
  assert.match(lines.join(' '), /مارک تجاری دت وایلر/);
});

test('قالب ۳ — MKS همان متن طرح را نگه می‌دارد', () => {
  const lines = visibleTexts(3, { travelCableBrand: 'MKS' }).map.get('MKS');
  assert.match(lines.join(' '), /مارک تجاری MKS ساخت ترکیه/);
});

/* ─────────────── v277 — تصمیم‌های کارفرما ─────────────── */

test('قالب ۶ — «مدل کابین» عیناً همان مقدار فرم است', () => {
  for (const style of ['Advance Camac', 'Economy']) {
    const { map } = visibleTexts(6, { cabinStyle: style });
    const values = [...map.values()].flat();
    assert.ok(values.includes(style), `مدل «${style}» چاپ نشد (${values.join(' | ')})`);
    assert.ok(!values.some((v) => v.includes('ادونس') || v.includes('اکونومی')), 'برچسب طرح باید کنار برود');
  }
});

test('قالب ۶ — «ارتفاع کابین» عیناً همان مقدار فرم است', () => {
  for (const height of ['ارتفاع استاندارد', 'ارتفاع بلند']) {
    const { map } = visibleTexts(6, { cabinHeight: height });
    const values = [...map.values()].flat();
    assert.ok(values.includes(height), `ارتفاع «${height}» چاپ نشد (${values.join(' | ')})`);
  }
});

test('قالب ۱ — ردیف «نوع استعلام» هم مدل کابینِ فرم را می‌نویسد', () => {
  const values = [...visibleTexts(1, { cabinStyle: 'Advance Camac' }).map.values()].flat();
  assert.ok(values.includes('Advance Camac'));
  assert.ok(!values.includes('سوپر لاکچری'));
});
