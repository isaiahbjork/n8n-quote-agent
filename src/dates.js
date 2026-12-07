// Calendar dates as "YYYY-MM-DD" strings. Quote dates are calendar days,
// not instants, so all arithmetic is done in UTC on midnight.

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** @param {string} date */
export function assertDate(date) {
  if (!ISO.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) throw new Error(`"${date}" is not a YYYY-MM-DD date`);
  return date;
}

/** @param {string} date @param {number} days */
export function addDays(date, days) {
  const d = new Date(`${assertDate(date)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a, b) {
  return Math.round((Date.parse(`${assertDate(b)}T00:00:00Z`) - Date.parse(`${assertDate(a)}T00:00:00Z`)) / 86400000);
}




/** "2026-11-02" -> "2 Nov 2026" */
export function formatDate(date) {
  const [y, m, d] = assertDate(date).split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d} ${months[m - 1]} ${y}`;
}
