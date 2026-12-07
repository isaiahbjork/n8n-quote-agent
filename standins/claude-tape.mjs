// A recording proxy for the Claude Messages API, so the recorded runs can be
// replayed without a key (CI does this on every push).
//
//   TAPE_MODE=record  forwards each request to api.anthropic.com with the
//                     x-api-key n8n sends, and saves request + response bodies
//                     (never headers) to recordings/<sha256>.json
//   TAPE_MODE=replay  answers from recordings/ only; an unrecorded request is a 404
//
// n8n points ANTHROPIC_BASE_URL at this server (http://host.docker.internal:46710).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.TAPE_PORT || 46710);
const MODE = process.env.TAPE_MODE || 'replay';
const DIR = path.resolve(process.env.TAPE_DIR || path.join(root, 'recordings'));
const MAX_USD = Number(process.env.TAPE_MAX_USD || 2);
const UPSTREAM = 'https://api.anthropic.com';
const PRICE = { 'claude-haiku-5-5': [0.1, 0.5], 'claude-sonnet-5-5': [2, 10] };
let spent = 0;

/** Stable key: the request body with object keys sorted. */
export function tapeKey(body) {
  const sort = (v) => (Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort(v[k])])) : v);
  return crypto.createHash('sha256').update(JSON.stringify(sort(body))).digest('hex').slice(0, 32);
}

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') return json(res, 200, { ok: true, mode: MODE, spent_usd: +spent.toFixed(6) });
  if (req.method !== 'POST' || req.url !== '/v1/messages') return json(res, 404, { type: 'error', error: { type: 'not_found_error', message: 'only POST /v1/messages' } });
  const chunks = [];
  for await (const c of req) chunks.push(c);
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return json(res, 400, { type: 'error', error: { type: 'invalid_request_error', message: 'body is not JSON' } });
  }
  const key = tapeKey(body);
  const file = path.join(DIR, `${key}.json`);
  if (fs.existsSync(file)) return json(res, 200, JSON.parse(fs.readFileSync(file, 'utf8')).response);
  if (MODE !== 'record') return json(res, 404, { type: 'error', error: { type: 'not_found_error', message: `request ${key} is not in the recording; run with TAPE_MODE=record and a key` } });
  if (spent >= MAX_USD) return json(res, 429, { type: 'error', error: { type: 'rate_limit_error', message: `recording budget of $${MAX_USD} used` } });
  const upstream = await fetch(`${UPSTREAM}/v1/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': req.headers['x-api-key'] ?? '', 'anthropic-version': req.headers['anthropic-version'] ?? '2026-10-21' },
    body: JSON.stringify(body),
  });
  const out = await upstream.json();
  if (upstream.ok) {
    const [pin, pout] = PRICE[out.model] ?? [0, 0];
    spent += ((out.usage?.input_tokens ?? 0) * pin + (out.usage?.output_tokens ?? 0) * pout) / 1e6;
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ key, recorded_at: new Date().toISOString(), request: body, response: out }, null, 2) + '\n');
  }
  json(res, upstream.status, out);
});

if (process.argv[1] === fileURLToPath(import.meta.url)) server.listen(PORT, () => console.log(`claude tape (${MODE}) on :${PORT}, ${DIR}`));
