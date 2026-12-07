// HTML for the quote PDF and the emails, in the business's own brand (cobalt,
// signal yellow, Big Shoulders Display and IBM Plex for the sample). Names and
// contact details come from CONFIG.business.

import { formatMoney } from './money.js';
import { formatDate } from './dates.js';
import { CONFIG } from './config.js';

const BIZ = CONFIG.business;

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const usd = (c) => formatMoney(c, 'USD');

const INK = '#121417';
const COBALT = '#1F3FBF';
const SIGNAL = '#FFC82E';
const STEEL = '#5A5F66';
const LINE = '#D9D5CC';
const PAPER = '#F7F5F0';

/**
 * The quote document the customer gets. Everything on it comes from the price
 * book, the rules and the owner: the model's own wording (its summary for the
 * owner) never reaches the customer, and revisions made before sending are not
 * shown, because the customer never saw the earlier version.
 * @param {any} q   { quote_no, customer, address, issued, valid_until, note, priced }
 * @param {import('./config.js').QuoteConfig['business']} biz
 * @param {{ fontCss?: string }} [opts]
 */
export function quoteHtml(q, biz, opts = {}) {
  const p = q.priced;
  const rows = p.lines
    .map(
      (l) => `<tr${l.category === 'fee' ? ' class="fee"' : ''}><td>${esc(l.name)}${l.note ? `<span>${esc(l.note)}</span>` : ''}</td><td class="n">${l.qty}</td><td class="n">${usd(l.unit_cents)}</td><td class="n">${l.discount_cents ? `&minus;${usd(l.discount_cents)}` : ''}</td><td class="n b">${usd(l.amount_cents)}</td></tr>`,
    )
    .join('');
  const deposit = p.deposit_cents
    ? `<tr><td>Deposit to book the work (${(p.deposit_rate_bp / 100).toFixed(0)}%), due on acceptance</td><td class="n">${usd(p.deposit_cents)}</td></tr>`
    : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>Quote ${esc(q.quote_no)}</title><style>
${opts.fontCss ?? ''}
@page { size: Letter; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; font-family: 'Plex', 'Helvetica Neue', Arial, sans-serif; color: ${INK}; font-size: 9.6pt; line-height: 1.45; }
.page { position: relative; width: 8.5in; min-height: 11in; padding: 0.6in 0.65in 0.55in; }
.band { position: absolute; left: 0; right: 0; top: 0; height: 0.16in; background: ${COBALT}; }
.band:after { content: ""; position: absolute; left: 0.65in; top: 0; width: 1.1in; height: 0.16in; background: ${SIGNAL}; }
.top { display: flex; justify-content: space-between; align-items: flex-start; margin-top: 0.1in; }
.brand { font-family: 'Shoulders', 'Arial Narrow', sans-serif; font-weight: 800; font-size: 27pt; letter-spacing: 0.01em; text-transform: uppercase; line-height: 0.9; color: ${COBALT}; }
.brand small { display: block; font-size: 11pt; letter-spacing: 0.16em; color: ${INK}; margin-top: 4px; }
.biz { color: ${STEEL}; font-size: 8.4pt; margin-top: 8px; }
.doc { text-align: right; }
.doc .k { font-family: 'Plexmono', monospace; font-size: 7.6pt; letter-spacing: 0.14em; text-transform: uppercase; color: ${STEEL}; }
.doc .no { font-family: 'Shoulders', sans-serif; font-weight: 800; font-size: 22pt; margin-top: 2px; }
.meta { display: grid; grid-template-columns: 1.5fr 1fr 1fr 1.2fr; gap: 0 16px; margin-top: 0.35in; padding: 12px 0; border-top: 2px solid ${INK}; border-bottom: 1px solid ${LINE}; }
.lab { font-family: 'Plexmono', monospace; font-size: 7.2pt; letter-spacing: 0.12em; text-transform: uppercase; color: ${STEEL}; margin-bottom: 3px; }
.big { font-family: 'Shoulders', sans-serif; font-weight: 800; font-size: 20pt; line-height: 1; }
.job { margin-top: 0.22in; padding: 12px 14px; background: ${PAPER}; border-left: 4px solid ${SIGNAL}; font-size: 10pt; }
table { width: 100%; border-collapse: collapse; margin-top: 0.2in; }
th { font-family: 'Plexmono', monospace; font-weight: 400; font-size: 7.2pt; letter-spacing: 0.12em; text-transform: uppercase; color: ${STEEL}; text-align: right; padding: 0 0 6px; border-bottom: 1px solid ${LINE}; }
th:first-child { text-align: left; }
td { padding: 8px 0; border-bottom: 1px solid ${LINE}; vertical-align: top; }
td span { display: block; color: ${STEEL}; font-size: 8pt; }
tr.fee td { color: ${STEEL}; }
.n { text-align: right; white-space: nowrap; padding-left: 12px; font-family: 'Plexmono', monospace; font-size: 9pt; }
.b { font-weight: 600; color: ${INK}; }
.sums { width: 45%; margin: 0.15in 0 0 auto; }
.sums td { padding: 4px 0; border: 0; }
.sums .t td { border-top: 2px solid ${INK}; padding-top: 8px; font-weight: 700; font-size: 12pt; }
.foot { position: absolute; left: 0.65in; right: 0.65in; bottom: 0.55in; font-size: 8.4pt; color: ${STEEL}; }
.accept { display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; background: ${COBALT}; color: #fff; font-size: 9.6pt; margin-bottom: 0.18in; }
.accept b { font-family: 'Shoulders', sans-serif; font-size: 14pt; letter-spacing: 0.04em; text-transform: uppercase; }
</style></head><body><div class="page"><div class="band"></div>
<div class="top"><div><div class="brand">${esc(biz.mark[0])}<small>${esc(biz.mark[1])}</small></div><div class="biz">${biz.address.map(esc).join(' &middot; ')} &middot; ${esc(biz.phone)}</div></div>
<div class="doc"><div class="k">Quote</div><div class="no">${esc(q.quote_no)}</div></div></div>
<div class="meta"><div><div class="lab">For</div><strong>${esc(q.customer)}</strong><br>${esc(q.address || '')}</div><div><div class="lab">Issued</div>${formatDate(q.issued)}</div><div><div class="lab">Good until</div>${formatDate(q.valid_until)}</div><div style="text-align:right"><div class="lab">Total</div><div class="big">${usd(p.total_cents)}</div></div></div>
${q.note ? `<div class="job">${esc(q.note)}</div>` : ''}
<table><thead><tr><th>Work and parts</th><th>Qty</th><th>Each</th><th>Off</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table>
<table class="sums"><tr><td>Subtotal</td><td class="n">${usd(p.subtotal_cents)}</td></tr><tr><td>Sales tax on parts (${(p.tax_rate_bp / 100).toFixed(1)}%)</td><td class="n">${usd(p.tax_cents)}</td></tr><tr class="t"><td>Total</td><td class="n">${usd(p.total_cents)}</td></tr>${deposit}</table>
<div class="foot"><div class="accept"><span>Reply to this quote from the email it came with: accept, or ask for a change.</span><b>Flat price</b></div>
Flat prices from our price book: the price is the price, whatever the job takes. Parts carry a one-year warranty, labor two years. ${esc(biz.license)}. Licensed, bonded and insured.</div>
</div></body></html>`;
}

const wrap = (inner) =>
  `<div style="font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-size:14px;line-height:1.55;color:${INK};max-width:560px">${inner}<p style="margin-top:26px;color:${STEEL};font-size:12px">${esc(BIZ.name)} &middot; ${esc(BIZ.phone)}</p></div>`;
const button = (href, label, primary) =>
  `<a href="${esc(href)}" style="display:inline-block;padding:11px 18px;margin:4px 8px 4px 0;border-radius:6px;text-decoration:none;font-weight:600;${primary ? `background:${COBALT};color:#fff` : `border:1px solid ${LINE};color:${INK}`}">${label}</a>`;

/** The customer's quote email, with accept / ask links. */
export function quoteEmail(q, links) {
  const first = String(q.customer).split(' ')[0];
  return {
    subject: `Your quote from ${BIZ.short}: ${usd(q.priced.total_cents)}`,
    html: wrap(
      `<p>Hi ${esc(first)},</p>${q.note ? `<p>${esc(q.note)}</p>` : ''}<p>Your quote ${esc(q.quote_no)} comes to <strong>${usd(q.priced.total_cents)}</strong>, a flat price, good until ${formatDate(q.valid_until)}.${q.priced.deposit_cents ? ` A deposit of ${usd(q.priced.deposit_cents)} books the work.` : ''} The PDF lists every line.</p><p>${button(links.accept, 'Accept the quote', true)}${button(links.question, 'Ask for a change')}${button(links.decline, 'No thanks')}</p><p style="color:${STEEL};font-size:13px">Questions? Call us on ${esc(BIZ.phone)}.</p>`,
    ),
  };
}

/** Follow-ups at +2 and +5 days. */
export function followUpEmail(q, n, links) {
  const first = String(q.customer).split(' ')[0];
  const lead = n === 1 ? `Just checking you got the quote we sent on ${formatDate(q.sent_on)} (${usd(Number(q.total_cents))}).` : `Your quote ${esc(q.quote_no)} (${usd(Number(q.total_cents))}) is still open. If the timing or the price does not work, tell us and we will see what we can do.`;
  return {
    subject: n === 1 ? `Your ${BIZ.short} quote ${q.quote_no}` : `Still need that work done? Quote ${q.quote_no}`,
    html: wrap(`<p>Hi ${esc(first)},</p><p>${lead}</p><p>${button(links.accept, 'Accept the quote', true)}${button(links.question, 'Ask for a change')}${button(links.decline, 'No thanks')}</p>`),
  };
}

/** The one clarifying question, as the body of n8n's "reply here" email. One line of HTML. */
export function clarifyHtml(customer, question) {
  const first = String(customer || '').split(' ')[0] || 'there';
  return `<div style="text-align:left;font-size:14px;line-height:1.5;color:${INK}"><p style="margin:0 0 10px">Hi ${esc(first)}, thanks for getting in touch. One question before we can price it:</p><p style="margin:0 0 10px;font-weight:600">${esc(question)}</p><p style="margin:0;color:${STEEL};font-size:12px">Answer with the button below; it takes a few seconds. ${esc(BIZ.name)}</p></div>`;
}

/**
 * The owner's review, inside n8n's send-and-wait card (448 px wide, one line of HTML).
 * @param {any} q  { quote_no, version, customer, address, summary, priced, flags, diff, question, answer }
 */
export function ownerReviewHtml(q) {
  const p = q.priced;
  const td = 'padding:4px 6px 4px 0;border-bottom:1px solid #eceef2;text-align:left;vertical-align:top;font-size:12px';
  const tdR = 'padding:4px 0;border-bottom:1px solid #eceef2;text-align:right;white-space:nowrap;vertical-align:top;font-size:12px';
  const rows = p.lines.map((l) => `<tr><td style="${td}">${l.qty} &times; ${esc(l.name)}${l.note ? `<br><span style="color:${STEEL}">${esc(l.note)}</span>` : ''}<br><span style="color:${STEEL};font-family:monospace;font-size:11px">${esc(l.item_id)}</span></td><td style="${tdR}">${usd(l.amount_cents)}</td></tr>`).join('');
  const warn = (title, items) => (items.length ? `<div style="margin:10px 0 0;padding:8px 10px;background:#fff4d6;border-left:3px solid ${SIGNAL};font-size:12px"><strong>${title}</strong><br>${items.map(esc).join('<br>')}</div>` : '');
  const f = q.flags ?? {};
  const changes = q.diff?.changes?.length
    ? `<div style="margin:10px 0 0;padding:8px 10px;border:1px dashed ${COBALT};font-size:12px"><strong>Version ${q.version}, changed from ${q.version - 1} (the customer sees only the version you send)</strong><br>${q.diff.changes.map((c) => `${c.kind} ${esc(c.name)}${c.kind === 'changed' ? ` (${c.from_qty} &rarr; ${c.qty})` : ''}`).join('<br>')}<br>Total ${usd(q.diff.total_from_cents)} &rarr; ${usd(q.diff.total_to_cents)}</div>`
    : '';
  return [
    `<div style="text-align:left;font-size:13px;color:${INK};line-height:1.45">`,
    `<div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:${STEEL}">Quote ${esc(q.quote_no)}${q.version > 1 ? ` &middot; version ${q.version}` : ''}</div>`,
    `<div style="font-size:17px;font-weight:600;margin:3px 0 2px">${esc(q.customer)}: ${usd(p.total_cents)}</div>`,
    `<div style="color:${STEEL};font-size:12px;margin-bottom:8px">${esc(q.address || '')}</div>`,
    `<p style="margin:0 0 8px">${esc(q.summary)} <span style="color:${STEEL};font-size:11px">(Claude's summary, for you only)</span></p>`,
    q.question ? `<p style="margin:0 0 8px;font-size:12px;color:${STEEL}">We asked: ${esc(q.question)}<br>They said: ${esc(q.answer || '(no answer)')}</p>` : '',
    changes,
    `<table style="border-collapse:collapse;width:100%;margin-top:6px">${rows}<tr><td style="${td}">Sales tax on parts</td><td style="${tdR}">${usd(p.tax_cents)}</td></tr><tr><td style="${td}"><strong>Total</strong></td><td style="${tdR}"><strong>${usd(p.total_cents)}</strong></td></tr></table>`,
    warn('The enquiry asked for this; we did not act on it:', f.instructions_to_ignore ?? []),
    warn('Could not read these changes of yours:', f.revision_notes ?? []),
    warn('Not priced, needs you:', [...(p.needs_person ?? []).map((n) => n.reason), ...(f.unmatched ?? []).map((u) => `${u.request} (${u.reason})`)]),
    warn('Still unclear after the customer answered:', (f.missing ?? []).map((m) => m.question)),
    p.lines.length ? '' : warn('Nothing on this quote is priced.', ['Decline it and call the customer; "Send" will not send an empty quote.']),
    `<p style="margin:10px 0 0;font-size:12px;color:${STEEL}">Every price comes from the price book. To revise, one change per line: <code>DRN-CAMERA 1</code> sets a quantity, <code>remove DRN-JET</code> takes a line off, <code>waive FEE-TRIP</code> drops a fee, <code>discount 10%</code> takes 10% off the work, <code>add "Access panel" 85.00</code> adds your own line.</p>`,
    `</div>`,
  ].join('');
}

/** A small page for the customer after they click a link; `form` adds a confirm button that POSTs back. */
export function responsePage(title, text, form = null) {
  const fields = form ? Object.entries(form.fields).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('') : '';
  const button = form ? `<form method="POST" action="${esc(form.action)}" style="margin-top:18px">${fields}<button type="submit" style="font:600 15px -apple-system,Helvetica,Arial,sans-serif;padding:12px 20px;border:0;border-radius:6px;background:${COBALT};color:#fff;cursor:pointer">${esc(form.label)}</button></form>` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head><body style="font-family:-apple-system,Helvetica,Arial,sans-serif;background:${PAPER};color:${INK};display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0"><div style="max-width:460px;padding:32px;background:#fff;border-top:6px solid ${COBALT}"><div style="font-weight:800;letter-spacing:.04em;color:${COBALT}">${esc(BIZ.name.toUpperCase())}</div><h1 style="font-size:24px;margin:12px 0">${esc(title)}</h1><p style="line-height:1.5">${esc(text)}</p>${button}<p style="color:${STEEL}">${esc(BIZ.phone)}</p></div></body></html>`;
}

/** When the owner declines with a note, the customer gets the note. */
export function declineEmail(customer, note) {
  const first = String(customer || '').split(' ')[0] || 'there';
  return { subject: `About your enquiry to ${BIZ.short}`, html: wrap(`<p>Hi ${esc(first)},</p><p>${esc(note)}</p>`) };
}
