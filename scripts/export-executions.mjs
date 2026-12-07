// Writes executions/executions.json: every execution of the five workflows
// from the last recorded week, oldest first, with the path through the nodes,
// each node's time in ms, and a one-line outcome. Read from n8n's own records.
//
//   node scripts/export-executions.mjs
import fs from 'node:fs';
import path from 'node:path';
import { root } from './lib/env.mjs';
import { login, executions, execution } from './lib/n8n.mjs';

const ids = JSON.parse(fs.readFileSync(path.join(root, 'out', 'workflow-ids.json'), 'utf8'));
const NAMES = { read: 'Read an enquiry', quote: 'Quote', response: 'Customer response', followups: 'Follow-ups', error: 'Error alerts' };
await login();

const first = (rd, node) => rd[node]?.at(-1)?.data?.main?.flat().filter(Boolean)[0]?.json;
const all = (rd, node) => rd[node]?.at(-1)?.data?.main?.flat().filter(Boolean).map((i) => i.json) ?? [];

function outcome(kind, rd) {
  if (kind === 'read') {
    const r = first(rd, 'Read the answer');
    const i = first(rd, 'Input');
    return { quote_no: i?.quote_no, purpose: i?.purpose, items: r?.reading.items.map((x) => `${x.item_id} x${x.quantity}`), asks: r?.reading.missing.map((m) => m.question), instructions_ignored: r?.reading.instructions_to_ignore, usage: r?.usage };
  }
  if (kind === 'quote') {
    const e = first(rd, 'Quote number');
    const decisions = (rd['Ask the owner'] ?? []).map((run) => run.data?.main?.[0]?.[0]?.json?.data?.Decision).filter(Boolean);
    const versions = [...all(rd, 'Save the draft'), ...(rd['Save version'] ?? []).flatMap((run) => run.data?.main?.flat().map((x) => x.json) ?? [])];
    return { quote_no: e?.quote_no, customer: e?.name, source: e?.source, asked: first(rd, 'Clarifying question')?.question, owner: decisions, totals: versions.map((v) => `v${v.version} ${(v.total_cents / 100).toFixed(2)}`) };
  }
  if (kind === 'response') return first(rd, 'Decide') ? { outcome: first(rd, 'Decide').outcome, quote_no: first(rd, 'Decide').quote?.quote_no } : {};
  if (kind === 'followups') return { as_of: first(rd, 'Clock')?.as_of, sent: all(rd, 'What is due').map((x) => x.subject) };
  return { failed_at: first(rd, 'On any failure')?.execution?.lastNodeExecuted };
}

const out = [];
for (const [kind, id] of Object.entries(ids)) {
  for (const e of await executions(id, 2000)) {
    const full = await execution(e.id);
    const rd = full.data?.resultData?.runData ?? {};
    const nodes = Object.entries(rd)
      .map(([name, runs]) => ({ name, ms: runs.reduce((a, r) => a + (r.executionTime || 0), 0), runs: runs.length, start: runs[0].startTime }))
      .sort((a, b) => a.start - b.start);
    out.push({
      execution_id: full.id,
      workflow: NAMES[kind],
      status: full.status,
      started: full.startedAt,
      node_ms: nodes.reduce((a, n) => a + n.ms, 0),
      path: nodes.map((n) => `${n.name}${n.runs > 1 ? ` x${n.runs}` : ''} (${n.ms} ms)`),
      outcome: outcome(kind, rd),
    });
  }
}
out.sort((a, b) => Number(a.execution_id) - Number(b.execution_id));
const text = JSON.stringify(out, null, 2) + '\n';
if (/sk-ant/.test(text)) throw new Error('an API key appeared in the export; not writing it');
fs.writeFileSync(path.join(root, 'executions', 'executions.json'), text);
const count = (w) => out.filter((x) => x.workflow === w).length;
console.log(`executions/executions.json: ${out.length} executions (${Object.values(NAMES).map((n) => `${n} ${count(n)}`).join(', ')}), ${out.filter((x) => x.status !== 'success').length} not successful`);
