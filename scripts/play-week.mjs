// Plays the sample week (16 to 25 November 2026) through the real workflows
// and writes executions/week.json.
//
// Each simulated day: that day's enquiries (website form or inbound email),
// the customer's answer when the workflow asks a question, the owner's
// decisions in the review form (send, revise, decline), customers clicking
// their accept links, then the follow-ups run. Forms are submitted the way a
// browser submits them; links are opened with a browser user agent.
//
//   node scripts/provision.mjs --fresh && node scripts/play-week.mjs
import fs from 'node:fs';
import path from 'node:path';
import { root, env } from './lib/env.mjs';
import { login, tables, mail, N8N, api } from './lib/n8n.mjs';
import { readCsv } from './lib/csv.mjs';
import { addDays, daysBetween } from '../src/dates.js';
import { CONFIG } from '../src/config.js';
import { toCents } from '../src/money.js';

const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const RUN = { 'x-run-token': env.RUN_WEBHOOK_TOKEN };
const week = JSON.parse(fs.readFileSync(path.join(root, 'data', 'week.json'), 'utf8'));
const ids = JSON.parse(fs.readFileSync(path.join(root, 'out', 'workflow-ids.json'), 'utf8'));
const t0 = Date.now();
await login();
const dt = await tables();
const say = (day, msg) => console.log(`${day}  ${msg}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const seen = new Set();
/** Waits for a new email matching the test, returns it with its HTML. */
async function nextMail(test, what) {
  for (let i = 0; i < 300; i++) {
    for (const m of await mail.list()) {
      if (seen.has(m.ID) || !test(m)) continue;
      seen.add(m.ID);
      return { ...m, html: (await mail.get(m.ID)).HTML };
    }
    await sleep(200);
  }
  throw new Error(`timed out waiting for ${what}`);
}
const to = (m) => m.To?.[0]?.Address;
const waitingLink = (html) => html.match(/href="([^"]*\/webhook-waiting\/[^"]*)"/)[1].replace(/&amp;/g, '&');

/** Submits an n8n send-and-wait form the way the browser does (multipart, field-0, field-1, ...). */
async function submitForm(link, values) {
  const page = await fetch(link, { headers: { 'user-agent': BROWSER } });
  if (!page.ok) throw new Error(`form page ${page.status}`);
  const fd = new FormData();
  values.forEach((v, i) => fd.append(`field-${i}`, v ?? ''));
  const r = await fetch(link, { method: 'POST', body: fd, headers: { 'user-agent': BROWSER } });
  if (!r.ok) throw new Error(`form submit ${r.status}`);
}

async function waitIdle(workflowId) {
  for (let i = 0; i < 600; i++) {
    const page = await api('GET', `/executions?${new URLSearchParams({ filter: JSON.stringify({ workflowId, status: ['running', 'new'] }), limit: '5' })}`);
    if (!page.results.length) return;
    await sleep(150);
  }
  throw new Error(`workflow ${workflowId} still running`);
}

const quotes = []; // what the player did, per enquiry
const acceptLinks = new Map(); // quote_no -> latest accept link

async function enquire(day, e) {
  const body =
    e.via === 'form'
      ? { ...e.customer, message: e.message, received_on: day }
      : { From: e.customer.email, FromName: e.customer.name, FromFull: { Email: e.customer.email, Name: e.customer.name }, Subject: e.subject, TextBody: e.message, MessageID: `<${day}.${e.customer.email}>`, Date: `${day}T14:05:00Z`, received_on: day };
  const r = await fetch(`${N8N}/webhook/${e.via === 'form' ? 'quote-request' : 'inbound-email'}`, { method: 'POST', headers: { 'content-type': 'application/json', ...RUN }, body: JSON.stringify(body) });
  const ack = await r.json();
  const q = { on: day, via: e.via, customer: e.customer.name, quote_no: ack.quote_no, ack_status: r.status, steps: [] };
  quotes.push(q);
  say(day, `${e.via} from ${e.customer.name}: ${r.status} ${ack.quote_no}`);

  // a question for the customer, or straight to the owner
  const first = await nextMail((m) => (to(m) === e.customer.email && m.Subject.startsWith('One question')) || m.Subject.startsWith(`Quote ${ack.quote_no} `), `${ack.quote_no}: question or owner review`);
  let review = first;
  if (first.Subject.startsWith('One question')) {
    const question = first.html.match(/font-weight:600">([^<]+)</)?.[1] ?? '';
    q.steps.push({ step: 'asked the customer', question });
    say(day, `  asked: ${question}`);
    await submitForm(waitingLink(first.html), [e.answer]);
    q.steps.push({ step: 'customer answered', answer: e.answer });
    review = await nextMail((m) => m.Subject.startsWith(`Quote ${ack.quote_no} `), `${ack.quote_no}: owner review`);
  }

  for (const d of e.owner) {
    q.steps.push({ step: 'owner review', subject: review.Subject });
    say(day, `  owner: "${review.Subject}" -> ${d.decision}${d.changes ? ` (${d.changes})` : ''}`);
    await submitForm(waitingLink(review.html), [d.decision, d.changes ?? '', d.note ?? '']);
    q.steps.push({ step: `owner: ${d.decision}`, changes: d.changes ?? '', note: d.note ?? '' });
    if (d.decision === 'Revise') review = await nextMail((m) => m.Subject.startsWith(`Quote ${ack.quote_no} v`), `${ack.quote_no}: revised review`);
  }
  if (e.owner.at(-1).decision === 'Send this quote') {
    const sent = await nextMail((m) => to(m) === e.customer.email && m.Subject.startsWith('Your quote from Ridgeline'), `${ack.quote_no}: customer quote email`);
    for (const a of ['accept', 'question', 'decline']) acceptLinks.set(`${ack.quote_no}|${a}`, sent.html.match(new RegExp(`href="([^"]*a=${a}[^"]*)"`))[1].replace(/&amp;/g, '&'));
    q.steps.push({ step: 'quote emailed', subject: sent.Subject, attachments: sent.Attachments });
    say(day, `  sent: ${sent.Subject}`);
  }
  await waitIdle(ids.quote);
}

const { from, to: last } = week.calendar;
for (let day = from; day <= last; day = addDays(day, 1)) {
  for (const e of week.enquiries.filter((x) => x.on === day)) await enquire(day, e);
  for (const e of week.enquiries.filter((x) => x.customer_response?.on === day)) {
    const q = quotes.find((x) => x.customer === e.customer.name);
    const { action } = e.customer_response;
    const url = `${acceptLinks.get(`${q.quote_no}|${action}`)}&as_of=${day}`;
    // The link opens a confirmation page; the customer presses its button (a POST).
    const confirm = await (await fetch(url, { headers: { 'user-agent': BROWSER, ...RUN } })).text();
    await waitIdle(ids.response);
    const fields = Object.fromEntries([...confirm.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map((m) => [m[1], m[2].replace(/&amp;/g, '&')]));
    const r = await fetch(url, { method: 'POST', headers: { 'user-agent': BROWSER, 'content-type': 'application/x-www-form-urlencoded', ...RUN }, body: new URLSearchParams(fields) });
    const page = await r.text();
    q.steps.push({ step: 'confirmation page', page: confirm.match(/<h1[^>]*>([^<]+)</)?.[1] });
    q.steps.push({ step: `customer clicked ${action} on ${day}`, page: page.match(/<h1[^>]*>([^<]+)</)?.[1] });
    say(day, `  ${q.customer} ${action} ${q.quote_no}: ${r.status} "${page.match(/<h1[^>]*>([^<]+)</)?.[1]}"`);
    await waitIdle(ids.response);
  }
  const f = await fetch(`${N8N}/webhook/follow-ups`, { method: 'POST', headers: { 'content-type': 'application/json', ...RUN }, body: JSON.stringify({ as_of: day }) });
  if (!f.ok) throw new Error(`follow-ups ${day}: ${f.status}`);
}

// A forged acceptance (wrong signature) is refused.
const any = [...acceptLinks.entries()].find(([k]) => k.endsWith('|accept'));
const forged = await fetch(any[1].replace(/t=[0-9a-f]+/, 't=' + '0'.repeat(32)), { headers: { 'user-agent': BROWSER } });
const forgedTitle = (await forged.text()).match(/<h1[^>]*>([^<]+)</)?.[1];
console.log(`played ${daysBetween(from, last) + 1} days in ${Math.round((Date.now() - t0) / 1000)} s`);

// ------------------------------------------------------------ checks
const rows = await dt.rows('quotes');
const calls = await dt.rows('ai_calls');
const follow = await dt.rows('follow_ups');
const deposits = await dt.rows('deposits');
const messages = await mail.list();
const book = new Map(readCsv(path.join(root, 'data', 'price-book.csv')).map((b) => [b.item_id, b]));

// Every line on every version: a price-book price (or its evening rate) times the quantity, less the book's own break.
let lines = 0;
let fromBook = 0;
for (const r of rows) {
  const p = JSON.parse(r.priced_json);
  for (const l of p.lines) {
    if (l.item_id.startsWith('OWNER-')) continue; // the owner's own lines and discounts are theirs, not the book's
    lines++;
    const base = toCents(book.get(l.item_id).price);
    const unit = p.after_hours && l.category === 'service' ? Math.round((base * (10000 + CONFIG.afterHoursUpliftBp)) / 10000) : base;
    if (l.unit_cents === unit && l.amount_cents === unit * l.qty - l.discount_cents) fromBook++;
  }
}
// Follow-ups expected from the timeline: +2 and +5 days after sending, none once accepted.
const expected = [];
for (const r of rows.filter((x) => x.sent_on)) {
  const accepted = r.responded_on || null;
  for (const [n, d] of CONFIG.followUpDays.entries()) {
    const due = addDays(r.sent_on, d);
    if (due <= last && (!accepted || due < accepted)) expected.push(`${r.quote_no}|${r.version}|${n + 1}|${due}`);
  }
}
const actual = follow.map((f) => `${f.quote_no}|${f.version}|${f.n}|${f.sent_on}`);
const report = {
  played: { from, to: last, seconds: Math.round((Date.now() - t0) / 1000) },
  quotes: quotes.map((q) => {
    const versions = rows.filter((r) => r.quote_no === q.quote_no).sort((a, b) => a.version - b.version);
    const latest = versions.at(-1);
    const reading = JSON.parse(latest.reading_json);
    return {
      ...q,
      versions: versions.map((v) => ({ version: v.version, status: v.status, total_cents: v.total_cents, items: JSON.parse(v.items_json).map((i) => `${i.item_id} x${i.quantity}`), diff: v.diff_json ? JSON.parse(v.diff_json).changes.map((c) => `${c.kind} ${c.item_id}`) : [] })),
      summary: latest.summary,
      flags: JSON.parse(latest.flags || '{}'),
      after_hours: reading.after_hours,
      status: latest.status,
      adjustments: JSON.parse(latest.adjustments || '{}'),
    };
  }),
  prices_from_book: { lines, from_book: fromBook },
  follow_ups: { expected: expected.length, sent: actual.length, missing: expected.filter((k) => !actual.includes(k)), extra: actual.filter((k) => !expected.includes(k)) },
  deposits: deposits.map((d) => ({ quote_no: d.quote_no, total_cents: d.total_cents, deposit_cents: d.deposit_cents })),
  forged_link: { status: forged.status, page: forgedTitle },
  claude: {
    calls: calls.filter((c) => c.purpose !== 'eval').length,
    input_tokens: calls.filter((c) => c.purpose !== 'eval').reduce((a, c) => a + c.input_tokens, 0),
    output_tokens: calls.filter((c) => c.purpose !== 'eval').reduce((a, c) => a + c.output_tokens, 0),
    cost_usd: +calls.filter((c) => c.purpose !== 'eval').reduce((a, c) => a + c.cost_usd, 0).toFixed(5),
  },
  mail: {
    total: messages.length,
    questions: messages.filter((m) => m.Subject.startsWith('One question')).length,
    owner_reviews: messages.filter((m) => /^Quote Q-/.test(m.Subject)).length,
    quotes_sent: messages.filter((m) => m.Subject.startsWith('Your quote from Ridgeline')).length,
    follow_ups: messages.filter((m) => /^(Your Ridgeline quote|Still need that plumbing work)/.test(m.Subject)).length,
    accepted_notices: messages.filter((m) => m.Subject.startsWith('Accepted:')).length,
    question_notices: messages.filter((m) => m.Subject.startsWith('Question about')).length,
    decline_notes_to_customers: messages.filter((m) => m.Subject.startsWith('About your enquiry')).length,
    failure_alerts: messages.filter((m) => m.Subject.startsWith('Quote automation failed')).length,
  },
};
fs.mkdirSync(path.join(root, 'executions'), { recursive: true });
fs.writeFileSync(path.join(root, 'executions', 'week.json'), JSON.stringify(report, null, 2) + '\n');

const ok = fromBook === lines && !report.follow_ups.missing.length && !report.follow_ups.extra.length && forgedTitle === 'This link is not valid' && report.mail.failure_alerts === 0 && report.quotes.filter((q) => q.status === 'accepted').length === week.enquiries.filter((e) => e.customer_response?.action === 'accept').length && report.quotes.filter((q) => q.status === 'question').length === week.enquiries.filter((e) => e.customer_response?.action === 'question').length;
console.log(
  [
    ...report.quotes.map((q) => `${q.quote_no} ${q.customer.padEnd(16)} ${q.status.padEnd(18)} ${q.versions.map((v) => `v${v.version} $${(v.total_cents / 100).toFixed(2)}`).join(' -> ')}`),
    `lines priced from the book ${fromBook}/${lines}`,
    `follow-ups sent ${actual.length}, expected ${expected.length}`,
    `deposits ${JSON.stringify(report.deposits)}`,
    `forged accept link: ${forgedTitle}`,
    `claude ${JSON.stringify(report.claude)}`,
    `mail ${JSON.stringify(report.mail)}`,
    ok ? 'ALL CHECKS PASS' : 'CHECKS FAILED',
  ].join('\n'),
);
process.exit(ok ? 0 : 1);
