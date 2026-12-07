import { test } from 'node:test';
import assert from 'node:assert/strict';
import { responseLinks, verifyLink } from '../src/links.js';
import { followUpsDue } from '../src/followups.js';

const query = (url) => Object.fromEntries(new URL(url).searchParams);

test('signed links verify, and only for their quote, version and action', () => {
  const l = responseLinks('http://x/webhook/quote-response', 's3cret', 'Q-1001', 2);
  assert.deepEqual(verifyLink(query(l.accept), 's3cret'), { ok: true, quote_no: 'Q-1001', version: 2, action: 'accept' });
  assert.equal(verifyLink({ ...query(l.accept), v: '1' }, 's3cret').ok, false); // the v2 link cannot accept v1
  assert.equal(verifyLink({ ...query(l.question), a: 'accept' }, 's3cret').ok, false); // a question link cannot accept
  assert.equal(verifyLink(query(l.decline), 's3cret').action, 'decline');
  assert.equal(verifyLink(query(l.accept), 'other').ok, false);
  assert.equal(verifyLink({ q: 'Q-1', v: 'x', a: 'accept', t: 'zz' }, 's3cret').reason, 'malformed link');
});

test('follow-ups at +2 and +5 days, once each, none after a reply', () => {
  const q = { quote_no: 'Q-1', version: 1, status: 'sent', sent_on: '2026-11-16' };
  const run = (asOf, log = [], quotes = [q]) => followUpsDue({ quotes, log, asOf, days: [2, 5] }).map((x) => x.n);
  assert.deepEqual(run('2026-11-17'), []);
  assert.deepEqual(run('2026-11-18'), [1]);
  assert.deepEqual(run('2026-11-19', [{ quote_no: 'Q-1', version: 1, n: 1 }]), []);
  assert.deepEqual(run('2026-11-21', [{ quote_no: 'Q-1', version: 1, n: 1 }]), [2]);
  for (const status of ['accepted', 'question', 'declined_by_customer']) assert.deepEqual(run('2026-11-30', [], [{ ...q, status }]), []);
  assert.deepEqual(run('2026-11-30', []), [2]); // after downtime, only the latest
});
