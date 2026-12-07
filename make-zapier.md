# The same flow in Make and Zapier

What maps cleanly, what needs code, and what does not exist. Written against the n8n workflows in `workflows/`; no account was used to build this.

## Quote

| n8n node | Make | Zapier | Notes |
|---|---|---|---|
| Website form / inbound email webhooks | Webhooks > Custom webhook; Email > Watch emails, or a mailhook | Webhooks by Zapier > Catch Hook; Email Parser by Zapier or Gmail > New Email | Clean. Make's mailhook and Zapier's Email Parser replace Postmark's inbound parse. |
| Last quote, Quote number | Data store > Search records, then a counter | Storage by Zapier > Get Value, then Increment | Clean, with the same caveat as here: two at once can take the same number. |
| Read an enquiry (Claude) | Anthropic Claude > Create a Prompt, or HTTP > Make a request to the Messages API | Anthropic (Claude) > Send Message, or Webhooks by Zapier > POST | The app modules map for plain prompts. Structured outputs (`output_config.format` with the item-id enum) need the raw HTTP request in both, with the JSON schema from `src/extract.js`. |
| Anything to ask? | Router with a filter | Paths by Zapier | Clean. |
| **Ask the customer** (send and wait) | No step pauses a scenario. Email a link to a second scenario's webhook (or a form tool such as Tally) and keep the quote's state in a data store. | Human in the Loop > Collect Data can pause a Zap for one answer | Zapier maps; Make needs **two scenarios** and stored state. |
| **Price it** (`src/price.js`) | A custom function or code module (plan-dependent), or the logic behind a small webhook | Code by Zapier (JavaScript) | **Needs code.** Integer cents, quantity breaks, the evening rate on labor only, the waived call and the fees are a few dozen lines; the functions in `src/price.js` paste into Code by Zapier with `export` removed. |
| Save the draft, Save version | Data store > Add/replace a record | Zapier Tables > Create Record | Clean. |
| **Ask the owner** (send and wait form: send, revise, decline) | Same as above: a form tool plus a second scenario to resume | Human in the Loop > Request Approval covers approve/decline; a revision needs Collect Data and a loop back | Approve/decline maps in Zapier; revision loops need a second Zap. |
| Apply the changes (`src/diff.js`) | Code | Code by Zapier | **Needs code** to parse the edits and list the diff. |
| Render the quote PDF | PDFMonkey, Documint, or Google Docs > Create a document from a template | Same apps | Template apps instead of `src/render.js`; the numbers still come from the code step. |
| Quote email with signed links | Email / Gmail > Send; links signed in code | Gmail > Send Email; Code by Zapier for the HMAC | Signing needs code in both. |

## Customer response and follow-ups

| n8n node | Make | Zapier | Notes |
|---|---|---|---|
| GET /quote-response, check the link | Webhooks > Custom webhook + a code step for the HMAC, Webhooks > Webhook response for the page | Catch Hook + Code by Zapier | Zapier answers the webhook before the Zap runs, so it cannot show a "link not valid" page; Make can reply with a page. |
| Mark accepted, deposit request | Data store; then an invoicing app (QuickBooks, Xero, Stripe) | Tables; then the same apps | Clean. |
| Follow-ups at +2 and +5 days (`src/followups.js`) | Scheduling + a code step, or Sleep modules per quote | Schedule + Code by Zapier, or Delay For | Delay steps work per quote but cannot "stop when they accept" without a filter on a lookup after each delay. |
