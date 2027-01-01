/** ترتیب صفحه‌ها: نقشه باید بلافاصله بالای «درباره ما» بیاید (صفحهٔ ۹، درباره ما ۱۰). */
import test from 'node:test';
import assert from 'node:assert/strict';

import { pageOrder, DOC_ORDER } from '../src/pdf/psd/exportPdf.js';

test('ترتیب کامل سند: قالب‌ها ← نقشه ← درباره ما ← پایانی', () => {
  assert.deepEqual(pageOrder(), ['0', '1', '2', '3', '4', '5', '6', '7', 'plan', '10', 'end']);
  assert.deepEqual(DOC_ORDER, pageOrder());
});

test('نقشه همیشه صفحهٔ ۹ و درباره ما صفحهٔ ۱۰ و پایانی ۱۱ است', () => {
  const order = pageOrder();
  assert.equal(order.indexOf('plan') + 1, 9);
  assert.equal(order.indexOf('10') + 1, 10);
  assert.equal(order.indexOf('end') + 1, 11);
  assert.equal(order.indexOf('plan') + 1, order.indexOf('10'), 'نقشه باید بلافاصله بالای درباره ما باشد');
});

test('اگر فقط بخشی از قالب‌ها خواسته شود، نقشه باز هم بالای درباره ما می‌ماند', () => {
  assert.deepEqual(pageOrder(['0', '1', '10']), ['0', '1', 'plan', '10', 'end']);
  assert.deepEqual(pageOrder(['5', '6']), ['5', '6', 'plan', 'end']);
  // ورودی نامرتب هم مرتب می‌شود
  assert.deepEqual(pageOrder(['10', '7', '3']), ['3', '7', 'plan', '10', 'end']);
  // تکرار page/end سند را خراب نکند
  assert.deepEqual(pageOrder(['0', 'plan', 'end']), ['0', 'plan', 'end']);
});
