// HTML to PDF for quotes. Runs on the host next to Docker; n8n calls it at
// http://host.docker.internal:46790. One Chromium for the life of the process.
//
//   POST /render  { quote }  -> application/pdf (also archived to out/quotes/)
//   GET  /health
// POST requests need the x-pdf-token header to equal PDF_TOKEN.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { quoteHtml } from '../src/render.js';
import { CONFIG } from '../src/config.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PDF_PORT || 46790);
const OUT = path.resolve(process.env.PDF_OUT_DIR || path.join(here, '..', 'out'));
const PUBLIC_URL = `http://localhost:${PORT}`;
const MAX_BODY = 5 * 1024 * 1024;
const TOKEN = process.env.PDF_TOKEN || '';

const font = (family, file, weight) =>
  `@font-face { font-family: ${family}; font-weight: ${weight}; font-style: normal; src: url(data:font/woff2;base64,${fs.readFileSync(path.join(here, 'fonts', file)).toString('base64')}) format('woff2'); }`;
export const FONT_CSS = [font('Shoulders', 'big-shoulders-800.woff2', 800), font('Plex', 'plex-sans-r3.woff2', '100 900'), font('Plexmono', 'plex-mono.woff2', 400)].join('\n');

const safeName = (s) => String(s).replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120);

let browser;
async function toPdf(html) {
  browser ??= await chromium.launch();
  const page = await browser.newPage();
  try {
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    return await page.pdf({ preferCSSPageSize: true, printBackground: true });
  } finally {
    await page.close();
  }
}

/** Renders one quote with the embedded fonts. */
export async function renderQuote(quote) {
  return toPdf(quoteHtml(quote, CONFIG.business, { fontCss: FONT_CSS }));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) reject(Object.assign(new Error('body too large'), { status: 413 }));
      else chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('body is not JSON'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'content-type': type });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

function checkQuote(q) {
  for (const k of ['quote_no', 'version', 'customer', 'issued', 'valid_until', 'summary', 'priced']) {
    if (q?.[k] === undefined) throw Object.assign(new Error(`quote is missing "${k}"`), { status: 422 });
  }
}

export const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, PUBLIC_URL);
    if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true });
    if (req.method === 'POST' && (!TOKEN || req.headers['x-pdf-token'] !== TOKEN)) return send(res, 401, { error: 'missing or wrong x-pdf-token' });

    if (req.method === 'POST' && url.pathname === '/render') {
      const { quote } = await readJson(req);
      checkQuote(quote);
      const pdf = await renderQuote(quote);
      const name = `${safeName(quote.quote_no)}-v${Number(quote.version)}.pdf`;
      fs.mkdirSync(path.join(OUT, 'quotes'), { recursive: true });
      fs.writeFileSync(path.join(OUT, 'quotes', name), pdf);
      res.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${name}"` });
      return res.end(pdf);
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    send(res, e.status ?? 500, { error: e.message });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, () => console.log(`pdf service on ${PUBLIC_URL} (archive: ${OUT})`));
  const stop = async () => {
    server.close();
    await browser?.close();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
