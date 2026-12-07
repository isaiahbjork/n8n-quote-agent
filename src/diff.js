// The owner's edits from the review form, and what changed between two
// versions of a quote (shown to the owner, not the customer).

/**
 * @param {{ lines: any[], total_cents: number }} before
 * @param {{ lines: any[], total_cents: number }} after
 */
export function diffQuotes(before, after) {
  const was = new Map(before.lines.map((l) => [l.item_id, l]));
  const now = new Map(after.lines.map((l) => [l.item_id, l]));
  const changes = [];
  for (const [id, l] of now) {
    const old = was.get(id);
    if (!old) changes.push({ item_id: id, name: l.name, kind: 'added', qty: l.qty, amount_cents: l.amount_cents });
    else if (old.qty !== l.qty || old.amount_cents !== l.amount_cents) {
      changes.push({ item_id: id, name: l.name, kind: 'changed', from_qty: old.qty, qty: l.qty, from_cents: old.amount_cents, amount_cents: l.amount_cents });
    }
  }
  for (const [id, l] of was) if (!now.has(id)) changes.push({ item_id: id, name: l.name, kind: 'removed', qty: l.qty, amount_cents: l.amount_cents });
  return { changes, total_from_cents: before.total_cents, total_to_cents: after.total_cents, delta_cents: after.total_cents - before.total_cents };
}

/**
 * The owner's edits from the review form, one per line:
 *   DRN-CAMERA 1              set a price-book item's quantity (adds it if missing)
 *   remove DRN-JET            take an item off
 *   waive FEE-TRIP            drop a fee the rules added
 *   discount 10%              take a percentage off the work
 *   add "Access panel" 85.00  the owner's own line, at the owner's price
 * @param {string} text
 * @param {{ waive?: string[], discount_bp?: number, custom?: { name: string, cents: number }[] }} [before]  adjustments from earlier versions
 */
export function parseEdits(text, before = {}) {
  const edits = [];
  const problems = [];
  const owner = { waive: [...(before.waive ?? [])], discount_bp: before.discount_bp ?? 0, custom: [...(before.custom ?? [])] };
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    let m;
    if ((m = line.match(/^remove\s+([A-Z0-9-]+)$/i))) edits.push({ item_id: m[1].toUpperCase(), quantity: 0 });
    else if ((m = line.match(/^waive\s+(FEE-[A-Z0-9-]+)$/i))) owner.waive.push(m[1].toUpperCase());
    else if ((m = line.match(/^discount\s+(\d{1,2}(?:\.\d{1,2})?)\s*%$/i))) owner.discount_bp = Math.round(Number(m[1]) * 100);
    else if ((m = line.match(/^add\s+"([^"]{2,80})"\s+\$?(\d{1,5}(?:\.\d{2})?)$/i))) owner.custom.push({ name: m[1], cents: Math.round(Number(m[2]) * 100) });
    else if ((m = line.match(/^([A-Z0-9-]+)\s+(\d{1,3})$/i))) edits.push({ item_id: m[1].toUpperCase(), quantity: Number(m[2]) });
    else problems.push(`could not read "${line}"`);
  }
  return { edits, owner, problems };
}

/** Applies edits to the item list the quote was priced from. */
export function applyEdits(items, edits) {
  const map = new Map(items.map((i) => [i.item_id, { ...i }]));
  for (const e of edits) {
    if (e.quantity === 0) map.delete(e.item_id);
    else map.set(e.item_id, { ...(map.get(e.item_id) ?? { item_id: e.item_id, evidence: 'added by the owner' }), quantity: e.quantity });
  }
  return [...map.values()];
}
