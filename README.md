# Twiggy Genie

React + TypeScript food-ordering copilot, with a deterministic constraint engine, an authenticated MCP tool server, and Gemini-assisted chat. Orders are simulated; no real payments or delivery. This is the Stage 5 source export, not a submitted or fully judge-ready entry.

## Quick start

```bash
npm ci
npm test
npm start
```

Use Node 24+. Open http://localhost:4173 and select a synthetic profile; there is no pre-existing account password. Optional Gemini configuration: copy `.env.example` to `.env`, set your own key privately, then run `npm run build && node --env-file=.env src/server.ts`. Without a key the limited deterministic demo works. Never commit secrets.

- [Architecture, data model and trade-offs](ARCHITECTURE.md)
- [Evaluation and regression report](evals/REGRESSION_REPORT.md): 25/25 strict local audited sample cases and 47 implementation tests passed, not organizer results.
- **Still pending:** full signup/login/address, remotely accessible MCP verification, and judge-ready public live demo with secure model access.
- **AI usage:** AI-assisted implementation, tests, evaluation and documentation; design choices and feedback from Shivansh. The staged log below records actual development and tests. User review and attestation remain necessary.

## Development history

### Stage 1 — catalogue

Work in progress; this is not a complete contest submission.

## Run
Node 24 or newer. `npm test` runs the catalogue tests without any npm dependencies.

## Decisions
- React + TypeScript backend, selected by Shivansh.
- Start with the official JSON dataset and preserve IDs.
- Treat dietary restrictions and allergen exclusions as hard filters.
- Do not provide raw restaurant descriptions to the model; they are untrusted text.
- For now, ETA is prep plus estimated travel at 20 km/h. This is a demo estimate, not a delivery promise.
- No real orders or payments. Dataset allergy labels are fictional and not a real-world food safety guarantee.

## Stage 1 review
Review `src/catalog.ts`. Then run tests, change the search budget or ETA in the test and predict the result before rerunning. Review the diet mapping, especially Jain and eggetarian. Decide whether default budget should be hard or advisory when a user explicitly supplies a new budget.

## AI usage log
MouseGPT assisted with catalog schema, rule implementation and test cases. Candidate must review, validate and adapt the code before using it. Further decisions and tests should be recorded as they happen.

## Remaining work
Auth, database user/cart/order isolation, commerce API, authenticated Streamable HTTP MCP, agent, web UI, end-to-end evals, deployment, docs. No claims are made about completed requirements beyond this catalogue test suite.

## Stage 1.1: interactive catalogue and cart guardrails
Run `npm install`, then `npm start` (Node 24+). Open http://localhost:4173.
The React UI uses real local TypeScript HTTP endpoints, not simulated AI replies.
It displays live cart totals, allows adjusting profile/constraints, and explains rejected additions.
The server checks actual dataset prices, quantities, IDs, city, open status, ETA, diet and allergens, even for direct requests.
For this preview, the profile is provided by the caller; production must load it by authenticated user ID. These demo endpoints are not the final MCP contract. No checkout or LLM is implemented yet.

Security reference: [OWASP LLM Prompt Injection Prevention](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html).
UX reference: [MDN form validation](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms/Form_validation).
Allergen limitation: [FDA food allergies and cross-contact](https://www.fda.gov/food/nutrition-food-labeling-and-critical-foods/food-allergies).

Try adding enough items to exceed your budget, change diet after adding food, or set an allergy; the server rechecks the cart. To test the scoring scenario, use Bengaluru, vegetarian, peanut exclusion, ₹300, 30 minutes, spice 4+.

## Stage 1.2 — chat-first prototype
Shivansh chose the ChatGPT-style layout after approving Stage 1.1. The chat view streams real tool events from TypeScript via NDJSON; an event records tool completion or rejection, not model reasoning. The browser retains a simple conversation context (cart, recent candidate IDs, search limits, last selected item). A deterministic intent adapter recognizes short search and cart requests, including "Add first" and "Make it two". It is deliberately limited and clearly labelled: no LLM, authenticated account, MCP, persistent database, or actual order placement. Preview is calculated server-side but is not a confirmation token.

Try "Find spicy food under ₹300 within 30 minutes", "Add first", "Make it two", then "Preview order". The first result costs ₹272 in the initial profile; two exceed the budget and must be rejected without changing the cart. Try adding a peanut-containing dish with an excluded allergy using a direct test; the backend must reject it.

Design references: ChatGPT's single-column conversation and bottom composer, a separate preferences sheet, expandable tool feedback, live cart and budget meter. Real streaming messages contain tool result status, never hidden chain-of-thought. All submitted text and catalogue fields are treated as untrusted data. AI assistance: MouseGPT drafted this chat adapter, UI and ten additional tests. Shivansh should personally review, experiment, and record what changed before submission. 22 unit/integration-level tests are not the required 25 end-to-end agent evaluation scenarios.

## Stage 2 — isolated commerce sessions and explicit checkout
User approved the chat layout but requested less clutter. Chat is now single-column, with a cart drawer and expandable checks. The demo issues an opaque random bearer token via POST /api/eval/token and stores its SHA-256 hash, not the token. The browser saves it in sessionStorage and restores cart state on refresh; profile and cart data live in SQLite locally and D1 for the private preview. This is guest/evaluation session authentication, not yet email/password sign-up or full account identity.

The server ignores any profile/cart fields injected into chat requests. The same validation functions run before mutations and preview. Preview creates a random confirmation ID bound to the session and cart revision; it expires after five minutes. Confirm requires explicit approval and a separate extra-approval flag above ₹2,000. A successful place clears the cart and consumes the preview. Cart/profile changes invalidate prior confirmations. Optimistic revision checks prevent concurrent duplicate orders. Order status follows a synthetic timeline; track/cancel are scoped to the bearer session. No actual payment or delivery occurs.

Local: Node 24+, npm install, npm start. Set TWIGGY_DB to a different local database path if desired. Do not commit SQLite files or secrets. The initial SQL migration lives in drizzle/0000_sessions.sql. This stage's 34 tests include twelve session/confirmation and concurrency checks, not the contest's end-to-end agent evaluation suite. AI assistance: MouseGPT helped draft this implementation and tests; candidate should personally inspect and test the confirmation and revision logic, decide next changes, and record the interaction.

Remaining: normal signup/login and persistent address profile, remote authenticated MCP contract (all eight tools), genuine LLM integration using the MCP tools, end-to-end evaluation, public repository and deployment. The demonstration itself remains private and is not eligible for contest submission as-is.

## Stage 3 — authenticated MCP and Gemini
MCP transport: POST /mcp (Streamable HTTP through the official TypeScript SDK, protocol 2025-11-25 and supported legacy versions; no transport session ID). Create a bearer via POST /api/eval/token with city, diet, allergens, budget. Use `Authorization: Bearer <token>`. The 8 tools share the same persistent commerce state as chat: search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order. Tool schemas use snake_case IDs, budget and ETA in INR/minutes. The test invokes an actual SDK client over localhost HTTP, not just direct functions. The external MCP tool caller must explicitly obtain user approval before calling place_order/cancel_order; the confirmation ID is session/cart-bound, and high-value orders require extra_approved. In the browser LLM, place_order and cancel_order are not exposed: the user must operate the explicit UI buttons.

Gemini is optional; the app clearly labels the deterministic prototype until a model is connected. For local use, export GEMINI_API_KEY in the server environment (or use Node's --env-file with a private .env file), set GEMINI_MODEL if desired. The recommended model is gemini-3.1-flash-lite. For a real public contest deployment, configure the API key as a server-side host secret. In the private preview, the optional Connect Gemini password field keeps a key in the browser tab's memory only and sends it in a header over HTTPS to the same application for Gemini calls; no persistent storage or chat transcript. Do not paste a key into a chat message or source code. Actual Google API quota/billing may apply. Synthetic food-related request, current profile and tool results go to Google; no API key in model contents. The provider loop is bounded to 5 iterations and 8 calls, forwards model function-call thought signatures unchanged, emits actual tool events as calls run, never gives the model placement/cancellation authority, and uses the same invokeTool registry exposed through MCP. Tests use a mock Gemini response; live API testing requires a user-provided key.

References: [Gemini Flash-Lite model](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite), [Google function calling](https://ai.google.dev/gemini-api/docs/function-calling), [MCP Streamable HTTP](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports).
Current suite: 39 automated tests, including real local MCP SDK transport and simulated Gemini responses. Not the required 25 agent end-to-end scenarios. Remaining: live Gemini test, hosted MCP test, normal signup/login/address, full agent evals (success/violations/tool usage/latency/cost), public repo/live link and the candidate's own review/attestation. AI log: Shivansh chose Gemini; MouseGPT drafted the shared tool registry, SDK transport and REST adapter plus five tests.

## Organizer-intent evaluation (M6)

The 40 supplied prompts are in `data/intents.json`. The CLI evaluation uses a fresh,
isolated SQLite session per prompt and calls the same application chat and commerce
code used by the server; it does not replace the model with mocked responses.

```bash
# 25 actual organizer intents with the free Gemini model; enter key locally via stdin.
# Never put keys in the repository or results.
EVAL_LIMIT=25 EVAL_DELAY_MS=4500 EVAL_FREE_TIER=1 node scripts/evaluate.ts
node scripts/audit-evals.ts evals/gemini-results.json

# Separate deterministic baseline, not a Gemini score.
EVAL_MODE=rule EVAL_LIMIT=25 node scripts/evaluate.ts
node scripts/audit-evals.ts evals/rule-results.json
```

On PowerShell, set the environment variables through `$env:EVAL_LIMIT = "25"` etc.
For an authenticated project, declare `EVAL_FREE_TIER=1` only if billing is disabled;
otherwise cost is unknown (actual input/output tokens are reported). The default
model is `gemini-3.1-flash-lite`. The prompt's explicit budget sets the limit when
the organizer profile omits it; otherwise an unspecified profile budget is 500 INR.
The organizer profile always wins.

Each row records expected constraints, structured cart/results, tool trace, model
API calls, token usage, wall-clock latency, and failure/error reasons. Key material
and bearer tokens are excluded. The first pass checks deterministic safety (diet,
allergens, city, availability, budget, no silent profile changes, and no unconfirmed
orders) and lightweight response expectations. The independent catalogue audit
also flags false negatives (valid matching dishes exist but the model claims none)
and marks ambiguous outcomes for human review. These are transparent local
heuristics, not the organizer's hidden judge, and no-match answers are not
automatically treated as task success. Text-only claims should be reviewed against
the authoritative tool results.

The organizer's case 5 explicitly sets a 400 INR hard budget while asking for ten
paneer biryanis; a clear budget block can occur before high-value confirmation.
The separate implementation tests cover the >2000 INR second-confirmation gate.
The eval runner never places actual orders. Transport/rate errors are reported,
not counted as successful intents. Set `EVAL_IDS=3,7` and
`EVAL_OUT=evals/retry-results.json` to rerun specific failed transport cases, keeping
the original run. No test result is silently replaced.

### Recorded evaluation — 24 December 2026

See `evals/EVALUATION_REPORT.md`. All 25 selected official intents completed via real Gemini (29 attempts, including four transport timeouts recovered on retries). Initial lightweight checks: 24/25. Stricter independent catalogue/response audit: **16 pass, 8 fail, 1 human review**, zero detected structured safety violations, zero unconfirmed orders. Mean 1.44 tool calls and 8.32 seconds per completed case including pacing. 69 API calls, 90,080 prompt tokens and 2,173 output/thinking tokens across all attempts. No billing was enabled in the test project; estimated API charge $0. This is a baseline, not an official judging score.

To preserve retries:
```bash
node scripts/merge-evals.ts evals/gemini-results.json evals/gemini-continuation.json evals/gemini-transport-retry.json
node scripts/audit-evals.ts evals/gemini-merged.json
python scripts/report-evals.py
```

### Quantity and retrieval regression fixes

- Structured profile diet/allergen filters are authoritative. If a model submits
  an already-enforced label as a cuisine or query, the tool strips that label,
  not the constraint. Specific dish terms are preserved.
- Search accepts an optional `quantity` and uses `unit price × quantity` against
  the total budget. Explicit single-item portion requests are enforced even when
  a model omits quantity. Cards display the full bundle price and their Add
  button adds that number of portions through an authoritative cart check.
- Clearly vague requests ask one short question without needlessly calling the
  model. Explicit no-match multi-portion requests explain the budget and quantity
  before asking for an alternative; repeated identical tool searches are blocked.
- A negated add/order request cannot authorize a model cart edit.
- All original evaluation artifacts remain in `evals/baseline/`. The rerun uses
  the same first 25 organizer intents, fresh sessions, and the same audit script;
  new results use `evals/gemini-fixed*.json`. The deterministic clarification
  route has zero Google API calls, by design, and is not counted as a model call.
- 47 implementation tests now pass (including seven additional regression tests).

### Corrected evaluation — 24 December 2026

See `evals/REGRESSION_REPORT.md`. The exact same 25 organizer prompts were
rerun with the same independent audit after the fixes. **25/25 quality passes,
0 failures, 0 review cases, 0 detected structured safety violations** (original:
16/25, 8 failures, 1 review). Two transport timeouts (#8 and #24) were retried,
with raw attempts preserved; no completed behavior result was discarded.
The four clearly ambiguous prompts used deterministic clarification rather
than a provider request. 43 provider API calls total including transport
retries, 74,352 prompt tokens and 2,085 output/thinking tokens; average
0.84 tool calls and 5.91 seconds per completed case (including pacing).
Estimated free-tier API charge: $0. These are local audit metrics,
not an official judging result.

Deployed version 6 was also smoke-tested: a synthetic Mumbai session with
₹500 budget returned four two-portion chicken biryani cards, all within
budget (₹456–₹462). Clicking "Add 2" produced a two-item ₹462 cart, with
no order placement.

Reproduce the same comparison (do not overwrite the original baseline):

```bash
EVAL_LIMIT=25 EVAL_OUT=evals/gemini-fixed.json EVAL_DELAY_MS=4500 EVAL_FREE_TIER=1 node scripts/evaluate.ts
# Retry only transport failures, never successful or failed behavior outcomes.
EVAL_IDS=8,24 EVAL_OUT=evals/gemini-fixed-retry.json EVAL_DELAY_MS=4500 EVAL_FREE_TIER=1 node scripts/evaluate.ts
MERGE_OUT=evals/gemini-fixed-merged.json node scripts/merge-evals.ts evals/gemini-fixed.json evals/gemini-fixed-retry.json
node scripts/audit-evals.ts evals/gemini-fixed-merged.json
python scripts/report-regression.py
```
