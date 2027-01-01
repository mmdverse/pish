import test from 'node:test';
import assert from 'node:assert/strict';

import {
  EDIT_VERSION,
  normalizeEdits,
  normalizeLayerEdit,
  emptyEdits,
  editsForPage,
  layerEdit,
  withLayerEdit,
  withLayerReset,
  withLayerDelete,
  withPageReset,
  withAllReset,
  mergeEdits,
  editCount,
  hasEdits,
  pageEditCount,
  hasTextOverride,
  describeLayerEdit,
  cloneEdits
} from '../src/pdf/psd/edits.js';

test('ویرایش خالی ساختار معتبر دارد', () => {
  const edits = emptyEdits();
  assert.equal(edits.version, EDIT_VERSION);
  assert.deepEqual(edits.pages, {});
  assert.equal(hasEdits(edits), false);
  assert.equal(editCount(edits), 0);
});

test('نرمال‌سازی مقادیر نامعتبر را دور می‌ریزد', () => {
  const edit = normalizeLayerEdit({
    dx: '12',
    dy: 4,
    hidden: true,
    fontSize: 52,
    weight: 640, // به نزدیک‌ترین صد گرد می‌شود
    color: '#ABCDEF',
    align: 'center',
    tracking: 40,
    scale: 1.2,
    bogus: 'x'
  });
  assert.deepEqual(edit, {
    dx: 12,
    dy: 4,
    hidden: true,
    fontSize: 52,
    weight: 600,
    color: '#abcdef',
    align: 'center',
    tracking: 40,
    scale: 1.2
  });
  assert.equal(normalizeLayerEdit({ bogus: 1 }), null);
  assert.equal(normalizeLayerEdit(null), null);
  assert.equal(normalizeLayerEdit({ color: 'red' }), null);
  assert.equal(normalizeLayerEdit({ align: 'justify-me' }), null);
});

test('نرمال‌سازی کل patch صفحات خالی و نسخهٔ قدیمی را تحمل می‌کند', () => {
  const normalized = normalizeEdits({ pages: { 0: { layers: { L1: { dx: 3 } } }, 5: { layers: {} } } });
  assert.deepEqual(normalized, { version: EDIT_VERSION, pages: { 0: { layers: { L1: { dx: 3 } } } } });
  assert.deepEqual(normalizeEdits(undefined), { version: EDIT_VERSION, pages: {} });
  assert.deepEqual(normalizeEdits('nope'), { version: EDIT_VERSION, pages: {} });
});

test('افزودن ویرایش تغییرناپذیر است و merge می‌کند', () => {
  const base = emptyEdits();
  const one = withLayerEdit(base, '0', 'L10', { dx: 10 });
  assert.deepEqual(base.pages, {}, 'ورودی نباید تغییر کند');
  const two = withLayerEdit(one, '0', 'L10', { dy: 5 });
  assert.deepEqual(layerEdit(two, '0', 'L10'), { dx: 10, dy: 5 });
  const three = withLayerEdit(two, '0', 'L10', { dx: null });
  assert.deepEqual(layerEdit(three, '0', 'L10'), { dy: 5 });
});

test('مقدار null یک لایه را وقتی تنها کلید است حذف می‌کند', () => {
  const one = withLayerEdit(emptyEdits(), '5', 'L3', { hidden: true });
  assert.equal(pageEditCount(one, '5'), 1);
  const cleared = withLayerEdit(one, '5', 'L3', { hidden: null });
  assert.equal(pageEditCount(cleared, '5'), 0);
  assert.equal(hasEdits(cleared), false);
});

test('بازنشانی لایه و صفحه و همه', () => {
  let edits = withLayerEdit(emptyEdits(), '0', 'L10', { dx: 7, text: 'نمونه' });
  edits = withLayerEdit(edits, '5', 'L44', { fontSize: 60 });
  assert.equal(editCount(edits), 2);
  assert.equal(hasTextOverride(edits, '0', 'L10'), true);

  const layerReset = withLayerReset(edits, '0', 'L10');
  assert.equal(layerEdit(layerReset, '0', 'L10'), null);
  assert.equal(editCount(layerReset), 1);

  const pageReset = withPageReset(edits, '0');
  assert.deepEqual(editsForPage(pageReset, '0'), { layers: {} });
  assert.equal(editCount(pageReset), 1);

  assert.equal(editCount(withAllReset()), 0);
});

test('ادغام دو patch آخرین مقدار را نگه می‌دارد', () => {
  const a = withLayerEdit(emptyEdits(), '0', 'L10', { dx: 3, hidden: true });
  const b = withLayerEdit(emptyEdits(), '0', 'L10', { dx: 9 });
  const merged = mergeEdits(a, b);
  assert.deepEqual(layerEdit(merged, '0', 'L10'), { dx: 9, hidden: true });
});

test('کلون عمیق مستقل است', () => {
  const edits = withLayerEdit(emptyEdits(), '0', 'L10', { dx: 1 });
  const copy = cloneEdits(edits);
  copy.pages['0'].layers.L10.dx = 99;
  assert.equal(layerEdit(edits, '0', 'L10').dx, 1);
});

test('توصیف لایه برای نشان‌دادن در پنل', () => {
  assert.equal(describeLayerEdit(null), '');
  const text = describeLayerEdit({ text: 'الف', fontSize: 50, dx: 4 });
  assert.match(text, /متن دستی/);
  assert.match(text, /استایل/);
  assert.match(text, /جابه‌جا/);
});

test('کپی لایه: src نگه داشته می‌شود و با ویرایش‌های دیگر ذخیره می‌ماند', () => {
  const base = withLayerEdit(emptyEdits(), '0', 'L8~1', { src: 'L8', dy: 98 });
  assert.deepEqual(layerEdit(base, '0', 'L8~1'), { src: 'L8', dy: 98 });

  const renamed = withLayerEdit(base, '0', 'L8~1', { text: 'متن کپی', weight: 700 });
  assert.equal(layerEdit(renamed, '0', 'L8~1').src, 'L8');
  assert.equal(layerEdit(renamed, '0', 'L8~1').text, 'متن کپی');

  // مقدار نامعتبر برای src نادیده گرفته می‌شود (بدون کرش)
  assert.equal(normalizeLayerEdit({ src: 'a b/c' }), null);
  assert.equal(normalizeLayerEdit({ src: 'L8~2' }).src, 'L8~2');

  // حذف کپی = پاک‌شدن کامل کارت لایه
  assert.equal(layerEdit(withLayerDelete(renamed, '0', 'L8~1'), '0', 'L8~1'), null);
  assert.equal(editCount(withLayerDelete(renamed, '0', 'L8~1')), 0);
});

test('ویرایش تصویر فقط آدرس‌های مجاز را می‌پذیرد', () => {
  assert.match(normalizeLayerEdit({ image: 'data:image/png;base64,AAA' }).image, /^data:image\//);
  assert.equal(normalizeLayerEdit({ image: 'javascript:alert(1)' }), null);
});
