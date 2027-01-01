/**
 * کادر عکس «شستی» و «کابین»: کدام لایه‌های طراحی داخل کادر می‌افتند؟
 * (رندر واقعی در آزمون مرورگری `engine/tests/test_engine.py` سنجیده می‌شود؛
 * این‌جا فقط خودِ قاعده بررسی می‌شود.)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { UPLOAD_SLOTS, hiddenByUpload } from '../src/pdf/psd/document.js';

const read = (id) =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../assets/psd/templates/${id}.json`, import.meta.url)), 'utf8'));

test('هر دو صفحهٔ شستی و کابین کادر عکس دارند و عکس‌های طراحی داخلشان پیدا می‌شود', () => {
  for (const id of [5, 6]) {
    const template = read(id);
    const slot = UPLOAD_SLOTS[id];
    assert.ok(slot && Array.isArray(slot.slot), `قالب ${id} کادر عکس ندارد`);
    const hidden = hiddenByUpload(template, slot.slot);
    assert.ok(hidden.size >= 2, `قالب ${id}: لایه‌های عکس داخل کادر پیدا نشدند`);
  }
});

test('پس‌زمینهٔ تمام‌صفحه هرگز جزو پنهان‌شدنی‌ها نیست', () => {
  const template = read(6);
  const hidden = hiddenByUpload(template, UPLOAD_SLOTS[6].slot);
  for (const layerId of hidden) {
    assert.ok(layerId !== 'L2', 'پس‌زمینه نباید پنهان شود');
  }
});
