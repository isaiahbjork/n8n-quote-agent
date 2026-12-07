// The Data Tables the workflows use. Amounts are whole cents; dates are
// "YYYY-MM-DD" strings; structured values are JSON strings.
const s = 'string';
const n = 'number';

export const TABLES = {
  // kept by the owner
  price_book: { item_id: s, name: s, category: s, unit: s, price: s, taxable: s, qty_break: s, break_pct: s, choose_by: s },
  // written by the workflows
  quotes: {
    quote_no: s, version: n, status: s, received_on: s, clock: s, source: s, customer: s, email: s, phone: s, address: s, zip: s, preferred_time: s,
    message: s, summary: s, question: s, answer: s, reading_json: s, items_json: s, adjustments: s, priced_json: s, diff_json: s, total_cents: n,
    needs_person: s, flags: s, owner_note: s, issued: s, valid_until: s, sent_on: s, responded_on: s, execution_id: s,
  },
  // every enquiry, saved the moment it arrives; its quote number is reserved here
  enquiries: { quote_no: s, source: s, name: s, email: s, phone: s, address: s, zip: s, preferred_time: s, message: s, received_on: s, clock: s },
  ai_calls: { quote_no: s, purpose: s, model: s, input_tokens: n, output_tokens: n, cost_usd: n, at: s },
  follow_ups: { quote_no: s, version: n, n: n, sent_on: s, key: s },
  deposits: { quote_no: s, version: n, customer: s, email: s, total_cents: n, deposit_cents: n, requested_on: s },
};

/** Casts CSV strings to the table's column types. */
export function typed(tableName, row) {
  const cols = TABLES[tableName];
  return Object.fromEntries(Object.entries(cols).map(([k, t]) => [k, t === 'number' ? Number(row[k]) : String(row[k] ?? '')]));
}
