// What a customer's click on an accept, question or decline link does.
// Pure: the "Customer response" workflow reads the quote's versions and calls this.

/**
 * @param {object} args
 * @param {{ ok: boolean, action?: string, version?: number }} args.link  from verifyLink
 * @param {boolean} args.posted     true for the confirmation page's button, false for opening the link
 * @param {any[]} args.versions     the quote's rows (one per version)
 * @param {string} args.today       "YYYY-MM-DD"
 * @returns {{ outcome: string, quote: any | null }}
 *   outcome: invalid | superseded | already_accepted | closed | expired | confirm | accept | question | decline
 */
export function decideResponse({ link, posted, versions, today }) {
  const rows = versions.filter((r) => r.quote_no);
  const latest = [...rows].sort((a, b) => b.version - a.version)[0];
  const q = rows.find((r) => r.version === link.version) ?? null;
  if (!link.ok || !q) return { outcome: 'invalid', quote: q };
  if (latest.version !== q.version) return { outcome: 'superseded', quote: q };
  if (q.status === 'accepted') return { outcome: 'already_accepted', quote: q };
  // A customer who asked a question can still accept or decline afterwards.
  if (!['sent', 'question'].includes(q.status)) return { outcome: 'closed', quote: q };
  if (q.valid_until && today > q.valid_until) return { outcome: 'expired', quote: q };
  if (!posted) return { outcome: 'confirm', quote: q };
  return { outcome: link.action, quote: q };
}
