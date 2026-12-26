# Architecture

## Components and boundaries

```mermaid
flowchart LR
  U[User] --> W[React chat and cart]
  X[MCP client] --> M[Streamable HTTP /mcp]
  W --> A[TypeScript HTTP API]
  A --> G[Gemini adapter]
  G --> T[Shared typed tool registry]
  M --> T
  A --> C[Commerce service]
  T --> C
  C --> K[Catalogue and deterministic constraints]
  C --> S[(SQLite local / D1 hosted)]
  G -. Synthetic request and tool results .-> L[Gemini API]
```

- `web/`: React interface, live cart, preference controls and NDJSON tool feedback.
- `src/server.ts` and `src/worker.ts`: local HTTP and hosted Worker adapters.
- `src/catalog.ts`: official challenge catalogue, availability, diet/allergens, quantity-aware price and ETA filtering. ETA is an estimate using distance and preparation time.
- `src/tools.ts` / `src/mcp.ts`: shared tool definitions and official MCP SDK Streamable HTTP transport. Eight tools retain the required names.
- `src/commerce.ts` / `src/sqlite-store.ts`: authenticated session and order state, cart revisions, confirmation lifecycle and simulated ordering.
- `src/gemini.ts`: bounded Gemini tool calling and clarification; model never receives authority to place or cancel orders in the browser.

## Data model

One server-side commerce session contains profile (city, coordinates, diet, allergens, budget), cart lines and candidate context, cart version, optional confirmation, and simulated orders. SQLite and D1 persist token hash, state JSON, expiry and optimistic revision. Catalogue restaurant and dish IDs match the supplied challenge dataset. Only a caller holding its session bearer can access its state. The bearer is hashed at rest; no key or bearer is committed.

`POST /api/eval/token` creates an isolated synthetic identity and returns `{token}`. Managed guest sessions, not full account signup/password authentication, are implemented in this snapshot. Address is represented by city/coordinates, not a complete saved street address. `POST /mcp` accepts the bearer; local SDK client integration is verified, remote judge access remains to be verified.

## Guardrails and trade-offs

Search and add-to-cart use authoritative structured data, not model-generated prices or claims; constraint checks are performed even for direct dish IDs. Raw restaurant descriptions are untrusted and excluded from model-facing descriptions. Checkout requires an unexpired, session/cart-version-bound confirmation from preview; changing the cart invalidates it. The second confirmation threshold is INR 2,000. The UI makes final simulated checkout explicit. All orders are fictional, and dataset allergen labels are not a real-world safety guarantee.

Session state in a single JSON record simplifies isolation and optimistic updates for this prototype, rather than modeling sessions, carts and orders as independent relational tables. A production system should introduce durable account identities, normalized data, quotas, monitoring, address validation and payment integration. Keep provider keys server-side for a public demo, rate-limit usage, and never expose secrets. The currently private preview requires a model key or falls back to a limited deterministic mode.

## Evaluation and provenance

See README and `evals/REGRESSION_REPORT.md`. The local harness evaluates the same 25 official sample IDs before and after regression fixes; 25/25 strict local passes after fixes, not official judging. Earlier raw artifacts are preserved. The challenge project was developed in iterative private preview stages on Dec 23–24, 2026; this repository is a public export of those stages, not a fabricated multi-day GitHub history. AI assistance and applicant-selected decisions are logged in the README. The applicant must personally review, test and explain the shipped code.
