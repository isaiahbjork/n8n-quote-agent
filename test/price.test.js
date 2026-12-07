import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { priceQuote, bookMap } from '../src/price.js';
import { CONFIG } from '../src/config.js';
import { readCsv } from '../scripts/lib/csv.mjs';

const book = bookMap(readCsv(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'price-book.csv')));
const price = (items, extra = {}) => priceQuote({ items: items.map(([item_id, quantity]) => ({ item_id, quantity })), book, afterHours: false, zip: '43214', config: CONFIG, ...extra });
const line = (q, id) => q.lines.find((l) => l.item_id === id);

test('a 50-gallon gas swap is $1,850 before tax, as on the website', () => {
  const q = price([['WH-LABOR', 1], ['WH-GAS-50', 1]]);
  assert.equal(line(q, 'WH-LABOR').amount_cents + line(q, 'WH-GAS-50').amount_cents + line(q, 'FEE-PERMIT-WH').amount_cents, 185000);
  assert.equal(line(q, 'FEE-CALL').amount_cents, 0); // waived over $500
  assert.equal(line(q, 'FEE-HAUL').amount_cents, 4500);
  assert.equal(q.tax_cents, 8760); // 8% of the $1,095.00 tank only
  assert.equal(q.total_cents, 185000 + 4500 + 8760);
  assert.equal(q.deposit_cents, Math.round((185000 + 4500 + 8760) * 0.3)); // 30% from $1,000
  assert.equal(price([['DRN-KITCHEN', 1]]).deposit_cents, 0);
});

test('the owner can waive a fee, discount the work and add their own line', () => {
  const q = price([['FIX-DISPOSAL-LABOR', 1], ['FIX-DISPOSAL-12', 1]], { zip: '45202', owner: { waive: ['FEE-TRIP'], discount_bp: 1000, custom: [{ name: 'Access panel', cents: 8500 }] } });
  assert.equal(line(q, 'FEE-TRIP').amount_cents, 0);
  assert.equal(line(q, 'OWNER-LINE').amount_cents, 8500);
  // 10% of the work (169 + 159 + 85 = 413.00) is 41.30; tax is 8% of the part less its share of the discount
  assert.equal(line(q, 'OWNER-DISCOUNT').amount_cents, -4130);
  assert.equal(q.tax_cents, Math.round((15900 - 1590) * 0.08));
});

test('no ZIP: no trip charge guessed, the owner is told to check', () => {
  const q = price([['DRN-KITCHEN', 1]], { zip: '' });
  assert.equal(line(q, 'FEE-TRIP'), undefined);
  assert.deepEqual(q.needs_person.map((n) => n.item_id), ['FEE-TRIP']);
});

test('a small job pays the service call; labor is not taxed', () => {
  const q = price([['DRN-KITCHEN', 1]]);
  assert.equal(line(q, 'FEE-CALL').amount_cents, 8900);
  assert.equal(q.tax_cents, 0);
  assert.equal(q.total_cents, 14900 + 8900);
});

test('quantity breaks come from the book', () => {
  const q = price([['DRN-BATH', 2]]); // 25% off from 2
  assert.equal(line(q, 'DRN-BATH').discount_cents, 6450);
  assert.equal(line(q, 'DRN-BATH').amount_cents, 25800 - 6450);
  assert.equal(line(price([['FIX-SHUTOFF', 2]]), 'FIX-SHUTOFF').discount_cents, 0); // break is from 3
});

test('evening and weekend work: +25% on labor, the after-hours call, parts unchanged', () => {
  const q = price([['FIX-DISPOSAL-LABOR', 1], ['FIX-DISPOSAL-12', 1]], { afterHours: true });
  assert.equal(line(q, 'FIX-DISPOSAL-LABOR').unit_cents, 21125); // $169.00 x 1.25
  assert.equal(line(q, 'FIX-DISPOSAL-12').unit_cents, 15900);
  assert.ok(line(q, 'FEE-AFTERHOURS'));
  assert.equal(line(q, 'FEE-CALL'), undefined);
});

test('outside the service area adds the trip charge', () => {
  assert.ok(line(price([['DRN-KITCHEN', 1]], { zip: '45202' }), 'FEE-TRIP'));
  assert.equal(line(price([['DRN-KITCHEN', 1]], { zip: '43202' }), 'FEE-TRIP'), undefined);
});

test('what the book cannot price goes to a person, never guessed', () => {
  const q = price([['WH-TANKLESS', 1], ['NOT-AN-ITEM', 1], ['DRN-TUB', 40], ['FEE-CALL', 3]]);
  assert.deepEqual(q.needs_person.map((n) => n.item_id), ['WH-TANKLESS', 'NOT-AN-ITEM', 'DRN-TUB']);
  assert.equal(q.lines.length, 0); // nothing priced, so no fees either; a fee the model picked is ignored
  assert.equal(q.total_cents, 0);
});
