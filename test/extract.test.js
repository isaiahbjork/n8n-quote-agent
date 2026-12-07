import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { claudeRequest, outputSchema, readResponse, clarifyingQuestion, userMessage } from '../src/extract.js';
import { readCsv } from '../scripts/lib/csv.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const rows = readCsv(path.join(here, '..', 'data', 'price-book.csv'));

test('the model never sees a price, and its answer has no place to put one', () => {
  const req = claudeRequest(rows, { name: 'A', zip: '43214', message: 'slow sink' });
  for (const r of rows) if (Number(r.price) > 0) assert.ok(!req.system.includes(r.price), `${r.item_id} price leaked`);
  assert.doesNotMatch(req.system, /\$\d/);
  const schema = JSON.stringify(outputSchema(rows));
  assert.doesNotMatch(schema, /price|cents|amount|total|discount/i);
});

test('item ids are an enum of the book, without the fees code adds', () => {
  const ids = outputSchema(rows).properties.items.items.properties.item_id.enum;
  assert.ok(ids.includes('DRN-KITCHEN') && ids.includes('WH-TANKLESS'));
  assert.ok(!ids.some((i) => i.startsWith('FEE-')));
});

test('the request uses Haiku 5.5 with structured outputs at low effort', () => {
  const req = claudeRequest(rows, { message: 'x' });
  assert.equal(req.model, 'claude-haiku-5-5');
  assert.equal(req.output_config.format.type, 'json_schema');
  assert.equal(req.output_config.effort, 'low');
  assert.equal(req.thinking, undefined);
});

test('the customer text is fenced, and an answer is added after it', () => {
  const m = userMessage({ name: 'Dana', zip: '43202', message: 'heater died' }, { question: 'Gas or electric?', answer: 'Gas' });
  assert.match(m, /<enquiry>\nheater died\n<\/enquiry>\n\nWe asked: Gas or electric\?\n<answer>\nGas\n<\/answer>/);
});

test('reads a recorded response, with usage and cost', () => {
  const tape = fs.readdirSync(path.join(here, '..', 'recordings')).map((f) => JSON.parse(fs.readFileSync(path.join(here, '..', 'recordings', f), 'utf8')))[0];
  const { reading, usage } = readResponse(tape.response);
  assert.ok(Array.isArray(reading.items));
  assert.equal(usage.model, 'claude-haiku-5-5');
  assert.ok(usage.cost_usd > 0 && usage.cost_usd < 0.01);
});

test('refusals and cut-off answers stop instead of guessing', () => {
  assert.throws(() => readResponse({ stop_reason: 'refusal', content: [] }), /declined/);
  assert.throws(() => readResponse({ stop_reason: 'max_tokens', content: [] }), /ran out/);
  assert.throws(() => readResponse({ type: 'error', error: { message: 'overloaded' } }), /overloaded/);
});

test('at most two questions, in one sentence pair', () => {
  assert.equal(clarifyingQuestion([{ question: 'Gas or electric?' }, { question: 'Is it 40 or 50 gallons?' }, { question: 'third?' }]), 'Gas or electric? And is it 40 or 50 gallons?');
});
