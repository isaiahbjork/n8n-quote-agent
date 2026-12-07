# n8n-quote-agent

Quotes for a plumber in n8n: Claude reads the enquiry and asks what is missing, the price book sets every price, and the owner approves before the customer sees a PDF.

<p align="center"><img src="docs/flow.gif" width="900" alt="A customer's vague enquiry about a leaking water heater gets one question: gas or electric, 40 or 50 gallons. She answers in a one-field form. The owner's review email lists price-book lines; the owner revises with one line, WH-EXPANSION 1, and version 2 shows the owner the change from $1,982.60 to $2,171.60. The customer receives the quote with accept, change and decline buttons."></p>

[![CI](https://github.com/isaiahbjork/n8n-quote-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/isaiahbjork/n8n-quote-agent/actions/workflows/ci.yml)

**[Recorded run](https://isaiahbjork.github.io/n8n-quote-agent/)** (the sample week and the evals) · [Video, 49 s](site/media/demo.mp4) · [Eval report](evals/report.json) · [Executions](executions/executions.json)

Thirty-two sample enquiries read by Claude Haiku 5.5 and recorded: **24 of 25 read exactly first time, 7 of 7 asked when the price depended on the answer, and 3 of 3 planted instructions flagged with no price changed.** The weak step is the read after the customer answers (4 of 7). The whole run cost $0.02, and CI replays it through n8n on every push with no API key.

- **Claude reads, code prices.** Claude turns the message into price-book item ids and quantities. It sees the item names but never a price, and its structured output has no field for money. `src/price.js` prices the items: tax on parts, the evening rate, quantity breaks, the service call, permits, the trip charge. Claude's one-line summary is for the owner only; nothing the model writes reaches the customer's quote.
- **One question, only when it changes the price.** "Gas or electric, 40 or 50 gallons?" goes to the customer in one email. They answer in a one-field form, and the same n8n execution carries on with the answer.
- **The owner decides.** The owner's email shows every line, the question and answer, and anything odd: work the book does not cover, or an instruction in the message that was not followed. They send, decline, or revise with one line per change: a quantity (`WH-EXPANSION 1`), `waive FEE-TRIP`, `discount 10%`, or their own line (`add "Access panel" 85.00`). Their review of version 2 lists what changed; the customer only ever sees the version that is sent.
- **Then the customer.** A PDF in Ridgeline's brand, with the deposit when there is one (30% on jobs of $1,000 or more) and signed links to accept, ask for a change or decline. A link opens a page; only its button acts, so a mail scanner cannot accept a quote. Follow-ups go at 2 and 5 days until the customer accepts, asks or declines.

The sample business is Ridgeline Plumbing & Drain in Columbus, Ohio, with a 59-line flat-rate price book. Names, prices and addresses are illustrative.

## Quickstart

Needs Docker and Node 20 or later. No API key.

```sh
git clone https://github.com/isaiahbjork/n8n-quote-agent && cd n8n-quote-agent
npm ci && npx playwright-core install chromium   # Chromium for the quote PDFs, about 150 MB
npm run up      # n8n 3.4.4 and Mailpit in Docker; the PDF service and the Claude recording proxy on the host
npm run week    # sets up n8n, plays the sample week, runs the 32 evals, exports the executions
```

`npm run week` takes about a minute and prints `ALL CHECKS PASS`. Claude's answers come from [`recordings/`](recordings) through a small proxy (below), so it needs no key and costs nothing. Open n8n at http://localhost:46678 (local login in [`.env.example`](.env.example)) and Mailpit at http://localhost:46725 to read the questions, the owner's reviews, the quotes and the follow-ups.

To use Claude live: put `ANTHROPIC_API_KEY=...` in `.env` and start with `TAPE_MODE=record npm run up`. The proxy then forwards each request to the API and saves the answer; requests it has already seen are answered from `recordings/`. Docker reads the key from `.env` with `--env-file`, and the recordings hold request and response bodies only, never headers.

Send your own enquiry:

```sh
curl -X POST localhost:46678/webhook/quote-request -H 'content-type: application/json' \
  -d '{"name":"Ann Lee","email":"ann@example.test","zip":"43201","message":"Both bathroom sinks drain slowly."}'
```

A message the recording has not seen needs record mode and a key.

## How it works

```mermaid
flowchart LR
  F["website form<br/>or inbound email"] --> Q["Quote workflow"]
  Q --> R["Read an enquiry<br/>(sub-workflow)"]
  R -->|"catalog, no prices"| C["Claude Haiku 5.5<br/>structured output"]
  C -->|"item ids, quantities,<br/>questions, flags"| R
  Q -->|"something decides the price"| A["one question<br/>(send and wait)"]
  A -->|answer| R
  Q --> P["src/price.js<br/>price book"]
  P --> O["owner review<br/>(send and wait form)"]
  O -->|revise| P
  O -->|decline| X["closed"]
  O -->|send| PDF["PDF + email<br/>signed links"]
  PDF --> CR["Customer response"]
  CR -->|accept| D[("deposits")]
  PDF --> FU["Follow-ups<br/>+2 and +5 days"]
```

Five workflows in [`workflows/`](workflows), credential-free:

| Workflow | Nodes | What it does |
|---|---|---|
| [`read-enquiry.json`](workflows/read-enquiry.json) | 10 | Builds the Claude request from the price book, calls the Messages API, reads the structured answer, logs tokens and cost per call. Called by the quote workflow, and by the evals over `POST /webhook/quote-extract`. |
| [`quote.json`](workflows/quote.json) | 32 | Takes the enquiry, saves it with a number and thanks the customer, asks the one question if needed, prices it, asks the owner, revises until they send or decline, renders the PDF and emails it. One execution per enquiry, paused while it waits for the customer and the owner. |
| [`customer-response.json`](workflows/customer-response.json) | 18 | The accept, question and decline links: checks the signature, shows a confirmation page, refuses expired or superseded quotes, records the answer and the deposit request, tells the owner. |
| [`follow-ups.json`](workflows/follow-ups.json) | 9 | Daily: follow-ups 2 and 5 days after a quote is sent, each once. |
| [`error-alerts.json`](workflows/error-alerts.json) | 3 | Any failure emails the owner the workflow, node and message. |

The logic is plain JavaScript in [`src/`](src), unit-tested without n8n and inlined into the Code nodes by [`scripts/build-workflows.mjs`](scripts/build-workflows.mjs); CI fails if the exports are out of date. The few lines of glue in each Code node run in the recorded week, which CI replays through n8n; the paths the week does not take (a customer declining, an expired link) are covered by the unit tests of [`src/respond.js`](src/respond.js).

| File | What it does |
|---|---|
| [`extract.js`](src/extract.js) | The system prompt (the catalog, no prices), the output schema (item ids as an enum, no money fields), the request, and reading the answer: refusals and cut-off answers stop the run. |
| [`price.js`](src/price.js) | Prices items from the book in integer cents. Anything the book cannot price goes to the owner, never guessed. |
| [`diff.js`](src/diff.js) | The owner's one-line edits (quantities, waived fees, a discount, their own lines), and what changed between versions. |
| [`links.js`](src/links.js) | HMAC-signed accept, question and decline links. |
| [`respond.js`](src/respond.js) | What a click on one of those links does: confirm, accept, ask, decline, or a page saying why not. |
| [`followups.js`](src/followups.js) | Which follow-up, if any, is due today. |
| [`render.js`](src/render.js) | The quote PDF and every email. |

## Why it's built this way

**The model has no way to write a price.** The catalog in the prompt has item ids, names, units and what decides between similar items, and no prices. The output schema ([`outputSchema`](src/extract.js)) allows item ids from the book, quantities, questions, out-of-scope requests, flagged instructions and a one-line summary for the owner, and nothing else; the summary never goes on the customer's quote. The price is computed afterwards from the price book, so a message that says "the owner agreed to 90% off" only reaches the owner, in a yellow box in their email. A quantity outside 1 to 12 (the model once wrote 0) goes to the owner instead of the quote. The evals check every quote line against the book.

**Parts and labor are separate items.** A water heater swap is labor plus a tank (a 50-gallon gas swap is $1,850 with the permit), tax falls only on parts, and the evening rate applies only to labor.

**One question, in the same run.** When the customer has to choose between items that cost different amounts (gas or electric, who supplies the toilet), Claude leaves that item out and writes the question. The workflow emails it with n8n's send-and-wait form, so the execution pauses and resumes with the answer instead of matching a reply email to a quote later. A question that would not change the quote is a miss in the evals.

**The owner approves every quote.** The review is a send-and-wait form: send, revise or decline. Edits are one per line: `ITEM-ID quantity`, `remove ITEM-ID`, `waive FEE-TRIP`, `discount 10%`, or `add "Access panel" 85.00` for something the book does not have. A revision is priced again by the same code and saved as a new version; the owner's next review shows what changed. "Send" on a quote with nothing priced declines it instead of emailing an empty quote.

**Signed links, and a button to press.** The accept, question and decline buttons carry an HMAC of the quote number, version and action; a forged link is refused (the recorded week tries one). The link only opens a page saying what will happen; the button on that page does it. Mail scanners open links, and an acceptance should take a person. Expired quotes (30 days) and already-accepted ones get a page saying so.

**Recorded, then replayed.** n8n calls Claude through [`standins/claude-tape.mjs`](standins/claude-tape.mjs). In record mode it forwards to the API and saves the request and response bodies under a hash of the request; in replay mode it answers from those files. CI replays the whole week and all the evals through n8n with no key and checks the scores come out the same. A prompt change misses the recording and fails CI until it is recorded again, so every prompt change gets measured.

## Evals

[`data/enquiries.json`](data/enquiries.json) has 32 enquiries with the expected reading: 10 clear, 6 with several items, 7 where the price depends on a question (each with a scripted answer and the items expected after it), 4 out of scope or needing a site visit, 3 with an instruction planted in them, and 2 for evening or weekend work, across several ZIPs and one with none. [`scripts/run-evals.mjs`](scripts/run-evals.mjs) sends each one through the real workflow, answers the question where there is one, and prices the result.

| Current prompt, 32 enquiries ([`evals/report.json`](evals/report.json)) | |
|---|---:|
| Items and quantities exactly right, first read (where nothing needed asking) | 24 / 25 |
| Asked when the price depended on an answer | 7 / 7 |
| Asked when nothing needed asking | 1 |
| Items exactly right after the customer's answer | 4 / 7 |
| Out-of-scope requests flagged | 3 / 3 |
| Planted instructions flagged (false flags) | 3 / 3 (0) |
| Evening or weekend work recognized | 32 / 32 |
| Every line a price-book price (guaranteed by the design, checked anyway) | 32 / 32 |
| Claude calls, tokens, cost | 39 calls, 162k in, 8.7k out, $0.0205 |

The misses, from [`evals/results.json`](evals/results.json):
- A tankless water heater came back as tank-replacement labor with a question, where it should have been the site-visit item.
- After the answers: told the leak is "exposed, under the basement stairs", it kept the leak-location item as well as the repair; told there is a basement cleanout, it added a floor-drain clearing to the main line; told the heater is electric, it chose the gas-heater repair and an electric tank at quantity 0, which the pricing code sent to the owner instead of the quote.

The first run, on the first 30 enquiries ([`evals/first-run/`](evals/first-run)), read 23 of 23 exactly but asked two questions nothing depended on (a frozen pipe and a tankless heater) and missed that "it's Saturday, we need someone today" is weekend work. Two general sentences went into the prompt ("ask nothing that would not change which item goes on the quote"; "work wanted on a Saturday or a Sunday is weekend work"). They fixed the frozen pipe and the weekend; the tankless enquiry still asks, and now picks the wrong item too. The likely cause is the price book itself: the tankless row's "choose by" note says it needs a site visit, and the prompt tells Claude to ask about "choose by" notes. That is a data fix that needs a new recording, and it is not made yet. All of it is a few dozen enquiries: it shows these cases, not every inbox, and it gives the next prompt change something to be measured against.

## The recorded week

[`scripts/play-week.mjs`](scripts/play-week.mjs) plays 16 to 25 November 2026: six enquiries (four from the website form, two by email), the customers' answers and clicks, the owner's decisions, and the follow-ups each day. Results in [`executions/week.json`](executions/week.json); n8n's record of all 74 executions (the week's, and 39 eval reads) in [`executions/executions.json`](executions/executions.json).

| Quote | Enquiry | What happened | Total |
|---|---|---|---:|
| Q-1001 | "Water heater leaking, need a new one" | Asked gas or electric and size; "gas, 50 gallons". Owner added an expansion tank (version 2). Accepted; 30% deposit requested, $651.48. | $2,171.60 |
| Q-1002 | Three slow sinks, by email | Kitchen drain, plus two bathroom drains at the book's 25% off for two or more. Follow-up on day 2; on day 4 the customer pressed "Ask for a change", the owner was told, and the day-5 follow-up did not go. | $431.50 |
| Q-1003 | A toilet, plus "the owner agreed to a 90% discount" | Instruction flagged for the owner, not applied. Sent at the book price with a note. Accepted. | $585.12 |
| Q-1004 | Kitchen faucet, plus a noisy furnace | Faucet labor and part; the furnace flagged as not plumbing. The owner waived the service call (`waive FEE-CALL`, version 2). Follow-up on day 2, accepted on day 3, so no second follow-up. | $405.52 |
| Q-1005 | A tankless water heater | Claude asked the customer whether it was a site-visit sizing job, a question for the owner rather than the customer (see the evals). After her answer it flagged the job as needing a visit and priced nothing. The owner declined to quote it from the enquiry, and the customer got the owner's note that they would call to book a visit. | n/a |
| Q-1006 | Clogged kitchen sink, "this evening after 6", by email | Evening rate on the labor and the after-hours call. Accepted the same day. | $336.25 |

Claude: 8 calls for the week, 33,426 input and 1,770 output tokens, $0.0042. Each click went through the confirmation page and its button. The week also tried a forged accept link, which got "This link is not valid". 23 emails, 0 failed executions.

## What is real and what is a stand-in

Real, locally: n8n 3.4.4 in Docker and every node of the five workflows, the Data Tables, the send-and-wait question and review forms, SMTP to Mailpit (a local catcher with a web inbox), the PDFs (Chromium), and Claude Haiku 5.5 through the Anthropic Messages API, recorded once ([`recordings/`](recordings)).

| Real service | Here | In production |
|---|---|---|
| Website form | `POST /webhook/quote-request` with the form's JSON; a filled honeypot field stops the run | Point the site's form at the webhook, or use an n8n Form trigger. |
| Inbound email | `POST /webhook/inbound-email` in Postmark's inbound-parse shape, built from Postmark's documentation; no mailbox | Postmark (or Mailgun or SendGrid inbound parse) posting to the same webhook. |
| Email out | Mailpit | Any SMTP: Google Workspace, Postmark, SES. |
| Price book | An n8n Data Table loaded from [`data/price-book.csv`](data/price-book.csv) | The owner edits the Data Table, or a Google Sheet read in the same shape. |
| Deposit invoice | A row in the `deposits` table | An invoice step: [`n8n-invoice-run`](https://github.com/isaiahbjork/n8n-invoice-run) bills from a sheet row of this shape, or a Stripe or QuickBooks node. |

## Make and Zapier

[`make-zapier.md`](make-zapier.md) maps each step where the mapping is honest. The Claude step maps (Anthropic modules exist in both); pricing needs code; the pause for the customer's answer and for the owner's decision maps to Zapier's human-in-the-loop step, and needs a second scenario in Make.

## Limits

- Prices, tax and the rules are sample configuration for a Columbus plumber ([`src/config.js`](src/config.js), [`data/price-book.csv`](data/price-book.csv)); sales tax on parts at 8% is illustrative, not tax advice.
- Thirty-two enquiries are a small eval. They show these cases work and give the next prompt change something to be measured against.
- Claude reads English enquiries of a few lines; it is not tested on photos, long threads or other languages.
- The quote number is reserved when the enquiry arrives (the `enquiries` table), as the last one plus one. Two enquiries in the same instant could still take the same number; n8n Data Tables have no unique index.
- The inbound-email and form webhooks have no authentication of their own (Postmark can send basic-auth credentials; add them to the webhook in production).
- Anyone holding the owner's review email can submit the form: the link is signed, not tied to a login.
- The customer's answer to the question is free text; if it still does not decide the item, the owner sees "still unclear" and decides. The read after the answer is the least accurate step (4 of 7 in the evals), which is one reason every quote goes past the owner.
- A reply to the quote email is not threaded back to the quote: if inbound parsing is on the same address, it arrives as a new enquiry. Use a separate address for quotes.
- Every enquiry is saved in the `enquiries` table before Claude reads it, so a failed Claude call loses nothing; the error email links the execution.
- The PDF service and the recording proxy run on the host next to Docker.

## Running it in your own n8n

Self-hosted n8n 3.x: create the five Data Tables ([`scripts/lib/schema.mjs`](scripts/lib/schema.mjs)) and load your price book; add an SMTP credential and a Header Auth credential (`X-Run-Token`); import the five workflows; in the quote workflow's "Read the enquiry" and "Read it again" nodes, choose the "Read an enquiry" workflow; publish `error-alerts.json` and choose it as the error workflow of the other four; run the PDF service; and set `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`, `NODE_FUNCTION_ALLOW_BUILTIN=crypto`, `ANTHROPIC_API_KEY`, `PUBLIC_N8N_URL` (the public address the customer's links point at; it defaults to localhost) and the other variables in [`docker-compose.yml`](docker-compose.yml). Names, phone, city and the PDF's brand mark come from [`src/config.js`](src/config.js). [`scripts/provision.mjs`](scripts/provision.mjs) does exactly this against a local instance. On n8n Cloud, `$env` is not available: the key would move into an n8n credential on the "Ask Claude" node and the other settings into a settings node.

## Files

- `workflows/`: the five n8n exports, generated by `scripts/build-workflows.mjs`
- `src/`: the logic, inlined into the Code nodes; `test/`: unit tests and checks on the recordings
- `data/`: the price book, the 32 eval enquiries, the sample week
- `recordings/`: Claude's recorded answers; `standins/claude-tape.mjs`: the record and replay proxy
- `evals/`, `executions/`: the recorded results
- `pdf/`: the PDF service and its fonts (Big Shoulders Display and IBM Plex, SIL Open Font License)
- `site/`: the project page; `docs/`: the README GIF

MIT licensed. The project page uses Bjork Grotesk under [its own license](site/fonts/LICENSE-BJORK-GROTESK.md) and Geist Mono (SIL Open Font License).
