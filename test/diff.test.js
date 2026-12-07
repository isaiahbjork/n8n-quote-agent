import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffQuotes, parseEdits, applyEdits } from '../src/diff.js';

test('the owner writes one change per line', () => {
  const r = parseEdits('WH-EXPANSION 1\nremove DRN-JET\n\n  fix-supply 2 \nwaive FEE-TRIP\ndiscount 7.5%\nadd "Access panel cut and capped" 85.00');
  assert.deepEqual(r.edits, [{ item_id: 'WH-EXPANSION', quantity: 1 }, { item_id: 'DRN-JET', quantity: 0 }, { item_id: 'FIX-SUPPLY', quantity: 2 }]);
  assert.deepEqual(r.owner, { waive: ['FEE-TRIP'], discount_bp: 750, custom: [{ name: 'Access panel cut and capped', cents: 8500 }] });
  assert.deepEqual(r.problems, []);
  assert.equal(parseEdits('add a camera please').problems.length, 1);
});

test('adjustments carry over from earlier versions', () => {
  assert.deepEqual(parseEdits('discount 5%', { waive: ['FEE-TRIP'], discount_bp: 1000, custom: [] }).owner, { waive: ['FEE-TRIP'], discount_bp: 500, custom: [] });
});

test('edits set, add and remove items', () => {
  const items = [{ item_id: 'WH-LABOR', quantity: 1 }, { item_id: 'DRN-JET', quantity: 1 }];
  assert.deepEqual(applyEdits(items, [{ item_id: 'DRN-JET', quantity: 0 }, { item_id: 'WH-EXPANSION', quantity: 1 }]).map((i) => [i.item_id, i.quantity]), [['WH-LABOR', 1], ['WH-EXPANSION', 1]]);
});

test('a revision lists what was added, changed and removed', () => {
  const a = { total_cents: 1000, lines: [{ item_id: 'A', name: 'a', qty: 1, amount_cents: 500 }, { item_id: 'B', name: 'b', qty: 1, amount_cents: 500 }] };
  const b = { total_cents: 1300, lines: [{ item_id: 'A', name: 'a', qty: 2, amount_cents: 1000 }, { item_id: 'C', name: 'c', qty: 1, amount_cents: 300 }] };
  const d = diffQuotes(a, b);
  assert.deepEqual(d.changes.map((c) => `${c.kind} ${c.item_id}`), ['changed A', 'added C', 'removed B']);
  assert.equal(d.delta_cents, 300);
});
