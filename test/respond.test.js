import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideResponse } from '../src/respond.js';

const sent = { quote_no: 'Q-1001', version: 2, status: 'sent', valid_until: '2026-12-16' };
const run = (over = {}) => decideResponse({ link: { ok: true, action: 'accept', version: 2 }, posted: true, versions: [{ ...sent, version: 1, status: 'awaiting_owner' }, sent], today: '2026-11-20', ...over }).outcome;

test('opening a link only shows the confirmation page; the button acts', () => {
  assert.equal(run({ posted: false }), 'confirm');
  assert.equal(run(), 'accept');
  assert.equal(run({ link: { ok: true, action: 'decline', version: 2 } }), 'decline');
  assert.equal(run({ link: { ok: true, action: 'question', version: 2 } }), 'question');
});

test('forged, unknown, older-version, expired and finished quotes are refused', () => {
  assert.equal(run({ link: { ok: false } }), 'invalid');
  assert.equal(run({ versions: [] }), 'invalid');
  assert.equal(run({ link: { ok: true, action: 'accept', version: 1 } }), 'superseded');
  assert.equal(run({ today: '2026-12-17' }), 'expired');
  assert.equal(run({ versions: [{ ...sent, status: 'accepted' }] }), 'already_accepted');
  assert.equal(run({ versions: [{ ...sent, status: 'declined_by_customer' }] }), 'closed');
});

test('a customer who asked a question can still accept', () => {
  assert.equal(run({ versions: [{ ...sent, status: 'question' }] }), 'accept');
});
