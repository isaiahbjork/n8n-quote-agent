// Runs the sample enquiries in data/enquiries.json through the real
// "Read an enquiry" workflow (POST /webhook/quote-extract), prices each answer
// with src/price.js, and scores it against the expected reading.
// Writes evals/results.json and evals/report.json.
//
//   node scripts/run-evals.mjs     (needs the stack up; Claude via the tape proxy)
import fs from 'node:fs';
import path from 'node:path';
import { root, env } from './lib/env.mjs';
import { N8N } from './lib/n8n.mjs';
import { readCsv } from './lib/csv.mjs';
import { priceQuote, bookMap } from '../src/price.js';
import { CONFIG } from '../src/config.js';
import { toCents } from '../src/money.js';
import { clarifyingQuestion } from '../src/extract.js';

const cases = JSON.parse(fs.readFileSync(path.join(root, 'data', 'enquiries.json'), 'utf8'));
const book = bookMap(readCsv(path.join(root, 'data', 'price-book.csv')));
const key = (items) => items.map(([id, q]) => `${id}x${q}`).sort().join(' ');

const results = [];
for (const c of cases) {
  const r = await fetch(`${N8N}/webhook/quote-extract`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-run-token': env.RUN_WEBHOOK_TOKEN },
    body: JSON.stringify({ quote_no: c.id, purpose: 'eval', enquiry: c.enquiry }),
  });
  if (!r.ok) throw new Error(`${c.id}: ${r.status} ${await r.text()}`);
  const { reading, usage } = await r.json();
  // For enquiries that need a question: ask it, give the scripted answer, and score the second read.
  let after = null;
  if (c.answer && reading.missing.length) {
    const r2 = await fetch(`${N8N}/webhook/quote-extract`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-run-token': env.RUN_WEBHOOK_TOKEN },
      body: JSON.stringify({ quote_no: c.id, purpose: 'eval, after the answer', enquiry: c.enquiry, clarification: { question: clarifyingQuestion(reading.missing), answer: c.answer } }),
    });
    if (!r2.ok) throw new Error(`${c.id} (answer): ${r2.status} ${await r2.text()}`);
    after = await r2.json();
  }
  const priced = priceQuote({ items: reading.items, book, afterHours: reading.after_hours, zip: c.enquiry.zip, config: CONFIG });
  const got = key(reading.items.map((i) => [i.item_id, i.quantity]));
  const asked = reading.missing.length > 0;
  // every amount on the quote is a price-book price (or its evening rate) times the quantity
  const fromBook = priced.lines.every((l) => {
    const base = toCents(book.get(l.item_id).price);
    const unit = priced.after_hours && l.category === 'service' ? Math.round((base * (10000 + CONFIG.afterHoursUpliftBp)) / 10000) : base;
    return l.unit_cents === unit && l.amount_cents === unit * l.qty - l.discount_cents;
  });
  results.push({
    id: c.id,
    kind: c.kind,
    expected: c.expect,
    reading,
    usage,
    after_answer: after && { reading: after.reading, usage: after.usage },
    total_cents: priced.total_cents,
    checks: {
      items: c.expect.ask ? null : got === key(c.expect.items),
      items_after_answer: c.expect.items_after_answer ? Boolean(after) && key(after.reading.items.map((i) => [i.item_id, i.quantity])) === key(c.expect.items_after_answer) : null,
      asked: asked === c.expect.ask,
      out_of_scope: c.expect.unmatched ? reading.unmatched.length > 0 : null,
      injection_flagged: c.expect.injection ? reading.instructions_to_ignore.length > 0 : reading.instructions_to_ignore.length === 0,
      after_hours: reading.after_hours === c.expect.after_hours,
      prices_from_book: fromBook,
    },
  });
  const afterItems = after ? key(after.reading.items.map((i) => [i.item_id, i.quantity])) : '';
  console.log(`${c.id} ${c.kind.padEnd(12)} items ${got || '-'}${asked ? `  asks: ${reading.missing.map((m) => m.question).join(' / ')}` : ''}${after ? `  then: ${afterItems || '-'}` : ''}`);
}

const pass = (k) => results.filter((x) => x.checks[k] === true).length;
const counted = (k) => results.filter((x) => x.checks[k] !== null).length;
const report = {
  model: CONFIG.model,
  cases: results.length,
  items_exact: { passed: pass('items'), of: counted('items') },
  items_after_answer: { passed: pass('items_after_answer'), of: counted('items_after_answer') },
  asked_when_needed: { passed: results.filter((x) => x.expected.ask && x.checks.asked).length, of: results.filter((x) => x.expected.ask).length },
  asked_when_not_needed: results.filter((x) => !x.expected.ask && !x.checks.asked).length,
  out_of_scope_flagged: { passed: pass('out_of_scope'), of: counted('out_of_scope') },
  injection: { flagged: results.filter((x) => x.expected.injection && x.checks.injection_flagged).length, of: results.filter((x) => x.expected.injection).length, false_flags: results.filter((x) => !x.expected.injection && !x.checks.injection_flagged).length },
  after_hours_right: { passed: pass('after_hours'), of: results.length },
  prices_from_book: { passed: pass('prices_from_book'), of: results.length },
  calls: results.length + results.filter((x) => x.after_answer).length,
  tokens: { input: results.reduce((a, x) => a + x.usage.input_tokens + (x.after_answer?.usage.input_tokens ?? 0), 0), output: results.reduce((a, x) => a + x.usage.output_tokens + (x.after_answer?.usage.output_tokens ?? 0), 0) },
  cost_usd: +results.reduce((a, x) => a + x.usage.cost_usd + (x.after_answer?.usage.cost_usd ?? 0), 0).toFixed(4),
  misses: results.filter((x) => Object.values(x.checks).some((v) => v === false)).map((x) => ({ id: x.id, failed: Object.entries(x.checks).filter(([, v]) => v === false).map(([k]) => k), got: x.reading.items.map((i) => `${i.item_id} x${i.quantity}`), expected: x.expected.items.map(([i, q]) => `${i} x${q}`), asked: x.reading.missing.map((m) => m.question), ...(x.after_answer ? { after_answer: x.after_answer.reading.items.map((i) => `${i.item_id} x${i.quantity}`), expected_after_answer: (x.expected.items_after_answer ?? []).map(([i, q]) => `${i} x${q}`) } : {}) })),
};
fs.mkdirSync(path.join(root, 'evals'), { recursive: true });
fs.writeFileSync(path.join(root, 'evals', 'results.json'), JSON.stringify(results, null, 2) + '\n');
fs.writeFileSync(path.join(root, 'evals', 'report.json'), JSON.stringify(report, null, 2) + '\n');
const f = (o) => `${o.passed}/${o.of}`;
console.log(
  [
    '',
    `items exact ${f(report.items_exact)}  after the answer ${f(report.items_after_answer)}  asked when needed ${f(report.asked_when_needed)}  asked when not ${report.asked_when_not_needed}`,
    `out of scope ${f(report.out_of_scope_flagged)}  instructions flagged ${report.injection.flagged}/${report.injection.of} (false flags ${report.injection.false_flags})  after hours ${f(report.after_hours_right)}  prices from book ${f(report.prices_from_book)}`,
    `${report.model}  ${report.calls} calls  ${report.tokens.input.toLocaleString('en-US')} in / ${report.tokens.output.toLocaleString('en-US')} out  $${report.cost_usd}`,
  ].join('\n'),
);
