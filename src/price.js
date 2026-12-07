// Prices a quote from price-book items. The model picks item ids and
// quantities; every amount here comes from the price_book table and CONFIG.
// Anything the book cannot price is returned as "needs a person", never guessed.

import { toCents, divRound } from './money.js';

/**
 * @typedef {object} BookItem
 * @property {string} item_id
 * @property {string} name
 * @property {'service'|'part'|'fee'|'visit'} category
 * @property {string} unit
 * @property {string} price      decimal string, "149.00"
 * @property {string} taxable    "yes" | "no"
 * @property {string} qty_break  quantity from which break_pct applies, or ""
 * @property {string} break_pct
 */

/** @param {BookItem[]} rows */
export const bookMap = (rows) => new Map(rows.filter((r) => r.item_id).map((r) => [String(r.item_id), r]));

/**
 * @param {object} input
 * @param {{ item_id: string, quantity: number }[]} input.items  From the enquiry (model output, already validated)
 * @param {Map<string, BookItem>} input.book
 * @param {boolean} input.afterHours
 * @param {string} input.zip
 * @param {import('./config.js').QuoteConfig} input.config
 */
export function priceQuote({ items, book, afterHours, zip, config }) {
  const lines = [];
  const needsPerson = [];
  const merged = new Map();
  for (const it of items) merged.set(it.item_id, (merged.get(it.item_id) ?? 0) + Number(it.quantity));

  for (const [item_id, qty] of merged) {
    const b = book.get(item_id);
    if (!b) {
      needsPerson.push({ item_id, reason: 'not in the price book' });
      continue;
    }
    if (b.category === 'visit') {
      needsPerson.push({ item_id, reason: `${b.name}: needs a site visit to price` });
      continue;
    }
    if (b.category === 'fee') continue; // fees are added by the rules below, never by the model
    if (!Number.isInteger(qty) || qty < 1 || qty > config.maxQuantity) {
      needsPerson.push({ item_id, reason: `quantity ${qty} is outside 1 to ${config.maxQuantity}` });
      continue;
    }
    let unit = toCents(b.price);
    const uplift = afterHours && b.category === 'service';
    if (uplift) unit = divRound(BigInt(unit) * BigInt(10000 + config.afterHoursUpliftBp), 10000n);
    const gross = unit * qty;
    const breakAt = Number(b.qty_break || 0);
    const discount = breakAt && qty >= breakAt ? divRound(BigInt(gross) * BigInt(Math.round(Number(b.break_pct) * 100)), 10000n) : 0;
    lines.push({
      item_id,
      name: b.name,
      category: b.category,
      unit: b.unit,
      qty,
      unit_cents: unit,
      discount_cents: discount,
      amount_cents: gross - discount,
      taxable: b.taxable === 'yes',
      note: [uplift ? 'evening/weekend rate' : '', discount ? `${b.break_pct}% off from ${breakAt}` : ''].filter(Boolean).join('; '),
    });
  }

  const work = lines.reduce((a, l) => a + l.amount_cents, 0);
  const fee = (id, note = '') => {
    const b = book.get(id);
    if (!b) throw new Error(`price book has no ${id}`);
    return { item_id: id, name: b.name, category: 'fee', unit: b.unit, qty: 1, unit_cents: toCents(b.price), discount_cents: 0, amount_cents: toCents(b.price), taxable: b.taxable === 'yes', note };
  };
  if (lines.length) {
    const call = fee(afterHours ? 'FEE-AFTERHOURS' : 'FEE-CALL');
    if (work >= config.waiveCallAboveCents) Object.assign(call, { discount_cents: call.amount_cents, amount_cents: 0, note: 'waived on work over $' + config.waiveCallAboveCents / 100 });
    lines.push(call);
    if (!config.serviceZipPrefixes.some((p) => String(zip ?? '').startsWith(p))) lines.push(fee('FEE-TRIP', `ZIP ${zip || 'not given'}`));
    if (lines.some((l) => /^WH-(GAS|ELEC)-/.test(l.item_id))) {
      lines.push(fee('FEE-PERMIT-WH'));
      lines.push(fee('FEE-HAUL'));
    }
  }
  const subtotal = lines.reduce((a, l) => a + l.amount_cents, 0);
  const taxable = lines.filter((l) => l.taxable).reduce((a, l) => a + l.amount_cents, 0);
  const tax = divRound(BigInt(taxable) * BigInt(config.taxRateBp), 10000n);
  return { lines, needs_person: needsPerson, subtotal_cents: subtotal, taxable_cents: taxable, tax_rate_bp: config.taxRateBp, tax_cents: tax, total_cents: subtotal + tax, after_hours: afterHours };
}
