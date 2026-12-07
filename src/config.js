// Ridgeline's quoting rules. Prices live in the price_book Data Table; the
// rules that combine them live here. Every number on a quote comes from one of
// the two, never from the model.

/**
 * @typedef {object} QuoteConfig
 * @property {object} business
 * @property {number} taxRateBp            Sales tax on taxable lines, basis points (750 = 7.5%)
 * @property {number} afterHoursUpliftBp   Added to service lines for evening/weekend work (2500 = +25%)
 * @property {number} waiveCallAboveCents  Service call waived when the work comes to at least this
 * @property {string[]} serviceZipPrefixes ZIPs outside these get the trip charge
 * @property {number} maxQuantity          A quantity above this goes to a person
 * @property {number[]} followUpDays        Days after sending for the follow-up emails
 * @property {number} depositRateBp        Deposit on larger jobs, basis points (3000 = 30%)
 * @property {number} depositFromCents     Jobs from this total take a deposit
 * @property {string} model                Claude model that reads enquiries
 */

/** @type {QuoteConfig} */
export const CONFIG = {
  business: {
    name: 'Ridgeline Plumbing & Drain',
    short: 'Ridgeline',
    mark: ['Ridgeline', 'Plumbing & Drain'],
    trade: 'residential plumber',
    city: 'Columbus, Ohio',
    address: ['3456 Fishinger Road', 'Columbus, OH 43221'],
    phone: '(614) 555-0142',
    license: 'Ohio plumbing license PL.48213',
    email: 'quotes@ridgelineplumbing.test',
    ownerEmail: 'owner@ridgelineplumbing.test',
  },
  taxRateBp: 800,
  afterHoursUpliftBp: 2500,
  waiveCallAboveCents: 50000,
  serviceZipPrefixes: ['430', '432'],
  maxQuantity: 12,
  followUpDays: [2, 5],
  depositRateBp: 3000,
  depositFromCents: 100000,
  model: 'claude-haiku-5-5',
};

/** Haiku 5.5, per million tokens (prompts up to 100K tokens). */
export const PRICES_PER_MTOK = { 'claude-haiku-5-5': { input: 0.1, output: 0.5 }, 'claude-sonnet-5-5': { input: 2, output: 10 } };
