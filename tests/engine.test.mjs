import assert from 'node:assert';
import fs from 'node:fs';
import { DEFAULT_SETTINGS } from '../src/core/defaults.js';
import { calculateInvoice } from '../src/calculations/engine.js';

const ref = JSON.parse(fs.readFileSync('./tests/excel_reference_case.json', 'utf8'));

console.log('Running CAMAC Calculation Engine Tests...');

// Test 1: Reference Case from Excel
const res = calculateInvoice(ref.inputs, DEFAULT_SETTINGS);
assert.strictEqual(res.meta.railLength, ref.expected.railLength, 'railLength must match Excel');
assert.ok(res.summary.grandTotal > 1000000000, 'grandTotal should be realistic');
assert.strictEqual(res.summary.grandTotal % 100000, 0, 'grandTotal must be rounded to 100,000');
console.log('✓ Test 1 passed: Reference case railLength =', res.meta.railLength, 'grandTotal =', res.summary.grandTotal.toLocaleString());

// Test 2: Changing stops increases grandTotal
const resMoreStops = calculateInvoice({ ...ref.inputs, stops: 8 }, DEFAULT_SETTINGS);
assert.ok(resMoreStops.summary.grandTotal > res.summary.grandTotal, 'More stops must increase price');
console.log('✓ Test 2 passed: 8 stops grandTotal =', resMoreStops.summary.grandTotal.toLocaleString());

// Test 3: Changing price in settings affects new calculation only
const customSettings = structuredClone(DEFAULT_SETTINGS);
customSettings.motors["بهران بدون انکودر"].price = 400000000;
const resCustom = calculateInvoice(ref.inputs, customSettings);
assert.ok(resCustom.summary.grandTotal > res.summary.grandTotal, 'Motor price increase must increase grandTotal');
console.log('✓ Test 3 passed: Custom settings grandTotal =', resCustom.summary.grandTotal.toLocaleString());

console.log('All engine tests passed!');
