// Signed links for the customer's "accept" and "ask for a change" buttons.
// The signature covers the quote number, version and action, so a link for
// version 1 cannot accept version 2, and nobody can forge an acceptance.

import crypto from 'node:crypto';

/** @param {string} secret @param {string} quoteNo @param {number} version @param {string} action */
export const sign = (secret, quoteNo, version, action) => crypto.createHmac('sha256', secret).update(`${quoteNo}|${version}|${action}`).digest('hex').slice(0, 32);

/** @param {string} base @param {string} secret @param {string} quoteNo @param {number} version */
export function responseLinks(base, secret, quoteNo, version) {
  const link = (a) => `${base}?q=${encodeURIComponent(quoteNo)}&v=${version}&a=${a}&t=${sign(secret, quoteNo, version, a)}`;
  return { accept: link('accept'), question: link('question'), decline: link('decline') };
}

/** @param {{ q: string, v: string, a: string, t: string }} query @param {string} secret */
export function verifyLink(query, secret) {
  const version = Number(query.v);
  if (!query.q || !Number.isInteger(version) || !['accept', 'question', 'decline'].includes(query.a) || !/^[0-9a-f]{32}$/.test(String(query.t))) return { ok: false, reason: 'malformed link' };
  const expected = Buffer.from(sign(secret, query.q, version, query.a), 'hex');
  const given = Buffer.from(String(query.t), 'hex');
  if (!secret || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return { ok: false, reason: 'link signature does not match' };
  return { ok: true, quote_no: query.q, version, action: query.a };
}
