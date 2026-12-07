// Sets up a local n8n for the quote agent: owner account, credentials (SMTP to
// Mailpit, the X-Run-Token header), the Data Tables with the price book, and
// the five workflows, imported, wired together and published.
//
//   node scripts/provision.mjs          create what is missing, replace the workflows
//   node scripts/provision.mjs --fresh  also drop and reload every table and empty Mailpit
import fs from 'node:fs';
import path from 'node:path';
import { root, env } from './lib/env.mjs';
import { api, login, tables, mail, N8N } from './lib/n8n.mjs';
import { readCsv } from './lib/csv.mjs';
import { TABLES, typed } from './lib/schema.mjs';

const fresh = process.argv.includes('--fresh');
await login();

const creds = await api('GET', '/credentials');
const ensure = async (name, type, data) => creds.find((c) => c.name === name) ?? api('POST', '/credentials', { name, type, data });
const smtp = await ensure('Mailpit SMTP (local)', 'smtp', { user: '', password: '', host: 'quote-agent-mailpit', port: 1025, secure: false, disableStartTls: true });
const token = await ensure('Run webhook token', 'httpHeaderAuth', { name: 'X-Run-Token', value: env.RUN_WEBHOOK_TOKEN });

const dt = await tables();
for (const [name, columns] of Object.entries(TABLES)) {
  let t = await dt.byName(name);
  if (t && fresh) {
    await api('DELETE', `/projects/${dt.pid}/data-tables/${t.id}`);
    t = null;
  }
  if (!t) {
    await api('POST', `/projects/${dt.pid}/data-tables`, { name, columns: Object.entries(columns).map(([n, type]) => ({ name: n, type })) });
    if (name === 'price_book') await dt.insert(name, readCsv(path.join(root, 'data', 'price-book.csv')).map((r) => typed(name, r)));
  }
}

const OURS = ['Read an enquiry', 'Quote', 'Customer response', 'Follow-ups'];
for (const w of await api('GET', '/workflows')) {
  if (!OURS.some((p) => w.name.startsWith(p))) continue;
  if (w.active) await api('POST', `/workflows/${w.id}/deactivate`, {}).catch(() => {});
  await api('POST', `/workflows/${w.id}/archive`, {}).catch(() => {});
  await api('DELETE', `/workflows/${w.id}`).catch(() => {});
}
const load = (f) => {
  const wf = JSON.parse(fs.readFileSync(path.join(root, 'workflows', f), 'utf8'));
  for (const n of wf.nodes) {
    if (n.type === 'n8n-nodes-base.emailSend') n.credentials = { smtp: { id: smtp.id, name: smtp.name } };
    if (n.parameters?.authentication === 'headerAuth') n.credentials = { httpHeaderAuth: { id: token.id, name: token.name } };
  }
  return wf;
};
const publish = async (wf) => {
  const created = await api('POST', '/workflows', wf);
  await api('POST', `/workflows/${created.id}/activate`, { versionId: created.versionId });
  return created;
};
// n8n 3.x only calls an error workflow that is published.
const errorWf = await publish(load('error-alerts.json'));
const ids = { error: errorWf.id };
const read = load('read-enquiry.json');
read.settings.errorWorkflow = errorWf.id;
ids.read = (await publish(read)).id;
for (const [key, file] of [['quote', 'quote.json'], ['response', 'customer-response.json'], ['followups', 'follow-ups.json']]) {
  const wf = load(file);
  wf.settings.errorWorkflow = errorWf.id;
  for (const n of wf.nodes) if (n.type === 'n8n-nodes-base.executeWorkflow') n.parameters.workflowId.value = ids.read;
  ids[key] = (await publish(wf)).id;
}
if (fresh) await mail.clear();
await new Promise((r) => setTimeout(r, 2500));
fs.mkdirSync(path.join(root, 'out'), { recursive: true });
fs.writeFileSync(path.join(root, 'out', 'workflow-ids.json'), JSON.stringify(ids, null, 2));
console.log(`provisioned${fresh ? ' (fresh)' : ''}: ${N8N}/workflow/${ids.quote}`);
