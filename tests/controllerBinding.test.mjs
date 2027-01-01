/**
 * تابلوی فرمان (قالب ۳) باید کاملاً از فرم بیاید: برند + UPS + درایو.
 *
 * باگ‌های واقعی که این آزمون نگه می‌دارد:
 *  ۱) «ندارد» خودش «دارد» را در خود دارد ⇒ قبلاً همیشه «با UPS» چاپ می‌شد،
 *  ۲) برند فرم «آرکل ترکیه» است ولی نام گروه در PSD «آرکل با UPS» ⇒ تطبیق نمی‌خورد،
 *  ۳) واریانت پار یک گروه تودرتو دارد؛ بدون انتخاب فرزندش، متن خالی می‌ماند.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { buildPlan } from '../src/pdf/psd/plan.js';
import { bindingFor } from '../src/pdf/psd/bindings.js';

const template = JSON.parse(fs.readFileSync('assets/psd/templates/3.json', 'utf8'));
const base = JSON.parse(fs.readFileSync('engine/data/user_1406.json', 'utf8'));

const byId = new Map();
const walk = (node) => {
  byId.set(node.id, node);
  for (const child of node.children || []) walk(child);
};
template.layers.forEach(walk);

/** متن‌های تابلوی فرمان که در چیدمان نهایی دیده می‌شوند. */
function controllerTexts(data) {
  const plan = buildPlan(template, bindingFor('3'), { ...base, ...data });
  const shown = [];
  for (const [id, visible] of plan.visibility) {
    const node = byId.get(id);
    if (!visible || !node || !node.text) continue;
    if (!node.path.includes('تابلو فرمان')) continue;
    if (node.path.split('/').pop().includes('تابلو فرمان')) continue; // خودِ برچسب ردیف
    shown.push({ layer: node.name, text: node.text.lines.map((line) => line.text).join(' ') });
  }
  return shown;
}

test('آریان بدون UPS: متن «یو پی اس» بدون باطری و بدون ادعای UPS', () => {
  const shown = controllerTexts({ controllerBrand: 'آریان', ups: 'ندارد', drive: 'HPmont' });
  assert.equal(shown.length, 1, 'باید یک متن انتخاب شود');
  assert.equal(shown[0].layer, 'HPmont');
  assert.ok(shown[0].text.includes('بدون') || !shown[0].text.includes('به همراه باطری'), shown[0].text);
  assert.ok(!shown[0].text.includes('UPS به همراه باطری'), 'بدون UPS نباید «UPS به همراه باطری» بگوید');
});

test('آریان با UPS: متن «UPS به همراه باطری»', () => {
  const shown = controllerTexts({ controllerBrand: 'آریان', ups: 'دارد', drive: 'HPmont' });
  assert.equal(shown.length, 1);
  assert.ok(shown[0].text.includes('UPS به همراه باطری'), shown[0].text);
});

test('درایو Advance از فرم، متن Advance را انتخاب می‌کند', () => {
  for (const drive of ['Advance آریس', 'Advance آرپک']) {
    const shown = controllerTexts({ controllerBrand: 'آریان', ups: 'ندارد', drive });
    assert.equal(shown[0].layer, 'Advance', `${drive} → ${shown[0].layer}`);
  }
});

test('درایو ناشناخته (بلولایت) خالی نمی‌ماند و به پیش‌فرض آریان می‌افتد', () => {
  const shown = controllerTexts({ controllerBrand: 'آریان', ups: 'ندارد', drive: 'بلولایت' });
  assert.equal(shown.length, 1);
  assert.equal(shown[0].layer, 'HPmont');
});

test('پار: هر دو حالت UPS متن مخصوص خودش را دارد', () => {
  const withUps = controllerTexts({ controllerBrand: 'پار', ups: 'دارد', drive: 'HPmont' });
  const withoutUps = controllerTexts({ controllerBrand: 'پار', ups: 'ندارد', drive: 'HPmont' });
  assert.equal(withUps.length, 1, 'پار با UPS باید متن داشته باشد');
  assert.equal(withoutUps.length, 1, 'پار بدون UPS باید متن داشته باشد');
  assert.equal(withUps[0].layer, 'پار با UPS');
  assert.equal(withoutUps[0].layer, 'پار بدون UPS');
});

test('آرکل ترکیه: نام فرم با نام گروه PSD تطبیق داده می‌شود', () => {
  const shown = controllerTexts({ controllerBrand: 'آرکل ترکیه', ups: 'ندارد', drive: 'HPmont' });
  assert.equal(shown.length, 1, 'آرکل باید متن داشته باشد (PSD فقط نسخهٔ با UPS را دارد)');
  assert.ok(shown[0].text.includes('آرکل'), shown[0].text);
  assert.ok(shown[0].layer.startsWith('آرکل'));
});
