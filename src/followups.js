// Follow-ups on sent quotes: one at +2 days and one at +5 days after sending,
// each once, none after the customer accepts or declines. Keyed by quote,
// version and follow-up number, so a revised quote starts again.

import { daysBetween } from './dates.js';

/**
 * @param {{ quotes: any[], log: any[], asOf: string, days: number[] }} args
 */
export function followUpsDue({ quotes, log, asOf, days }) {
  const done = new Set(log.map((l) => `${l.quote_no}|${l.version}|${l.n}`));
  const due = [];
  for (const q of quotes) {
    if (q.status !== 'sent' || !q.sent_on) continue;
    const age = daysBetween(q.sent_on, asOf);
    // only the latest follow-up that has come due, and only once
    const n = days.filter((d) => d <= age).length;
    if (!n || done.has(`${q.quote_no}|${q.version}|${n}`)) continue;
    due.push({ ...q, n, key: `${q.quote_no}|${q.version}|${n}` });
  }
  return due;
}
