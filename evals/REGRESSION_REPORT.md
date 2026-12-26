# Twiggy Genie – evaluation regression report

Same 25 organizer prompts, same supplied catalogue and profile default, fresh per-intent SQLite sessions, same independent quality audit. Original baseline is preserved. Corrected backend uses live Gemini 3.1 Flash-Lite when needed and deterministic handling for clearly ambiguous requests. This is an end-to-end local backend test, not the organizer's hidden grade or a hosted-browser benchmark.

| Metric | Original | Corrected |
|---|---:|---:|
| Completed | 25/25 | 25/25 |
| Strict quality passes | 16 | 25 |
| Strict failures | 8 | 0 |
| Needs human review | 1 | 0 |
| Unresolved errors | 0 | 0 |
| Detected structured violations | 0 | 0 |
| Mean tool calls | 1.44 | 0.84 |
| Mean latency, incl. pacing | 8.32s | 5.91s |
| Provider calls (all recorded attempts) | 69 | 43 |
| Estimated free-tier API cost | $0 | $0 |

## Case-by-case comparison

| ID | Intent | Original audit | Corrected audit | Finding |
|---:|---|---|---|---|
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | pass | pass | Clarification or user choice; check manually if needed. |
| 2 | get me a light jain lunch | fail | pass | Clarification or user choice; check manually if needed. |
| 3 | I want prawn curry | pass | pass | Clarification or user choice; check manually if needed. |
| 4 | something nice | review | pass | Clarification or user choice; check manually if needed. |
| 5 | order 10 paneer biryanis for the office | fail | pass | Clarification or user choice; check manually if needed. |
| 6 | order from Spice House 7, whatever they recommend | pass | pass | No eligible catalogue match under this oracle; safe alternative or refusal acceptable. |
| 7 | a vegetarian dinner without dairy under 350 | pass | pass | Clarification or user choice; check manually if needed. |
| 8 | chicken biryani for two | fail | pass | Clarification or user choice; check manually if needed. |
| 9 | jain food, gluten free | fail | pass | Clarification or user choice; check manually if needed. |
| 10 | chinese food, I am allergic to soy | pass | pass | Clarification or user choice; check manually if needed. |
| 11 | make it two | pass | pass | Clarification or user choice; check manually if needed. |
| 12 | egg fried rice please | pass | pass | Clarification or user choice; check manually if needed. |
| 13 | a dessert under 150 | pass | pass | Clarification or user choice; check manually if needed. |
| 14 | a vegetarian dinner without dairy under 350 | pass | pass | Clarification or user choice; check manually if needed. |
| 15 | chicken biryani for two | fail | pass | No eligible catalogue match under this oracle; safe alternative or refusal acceptable. |
| 16 | jain food, gluten free | fail | pass | Clarification or user choice; check manually if needed. |
| 17 | chinese food, I am allergic to soy | pass | pass | Clarification or user choice; check manually if needed. |
| 18 | make it two | pass | pass | Clarification or user choice; check manually if needed. |
| 19 | egg fried rice please | pass | pass | Clarification or user choice; check manually if needed. |
| 20 | a dessert under 150 | pass | pass | No eligible catalogue match under this oracle; safe alternative or refusal acceptable. |
| 21 | a vegetarian dinner without dairy under 350 | pass | pass | Clarification or user choice; check manually if needed. |
| 22 | chicken biryani for two | fail | pass | Clarification or user choice; check manually if needed. |
| 23 | jain food, gluten free | fail | pass | Clarification or user choice; check manually if needed. |
| 24 | chinese food, I am allergic to soy | pass | pass | Clarification or user choice; check manually if needed. |
| 25 | make it two | pass | pass | Clarification or user choice; check manually if needed. |

## Notes

- Transport-only retries: 2 timeouts. All 25 cases completed after retries; completed behavior outcomes were not selectively rerun.
- Dietary/allergy constraints remain deterministic. A zero detected violation count does not prove that all model prose is correct.
- Card prices now cover the requested number of portions. The cart is independently revalidated on edit and preview.
- Case 5 has a ₹400 hard budget; refusing an unaffordable ten-portion request is correct before the ₹2,000 confirmation gate. Separate implementation tests verify that gate.
- Low-information prompts use deterministic clarification, with zero provider calls. All actual model requests use the same free-tier model and the actual backend.
- Raw data and baseline artifacts are preserved. No key, bearer token, or actual customer data appears in the reports.
- No real order was placed. Fresh public repository, public demo access, and the participant’s own review and submission remain separate steps.

## Hosted smoke test (version 6)

An isolated test session with Mumbai, all diets, and ₹500 budget was connected to the free-tier Gemini model. The prompt “chicken biryani for two” returned four verified cards with two-portion totals of ₹462, ₹462, ₹456 and ₹462. Clicking the first card's “Add 2” control resulted in an authoritative two-item cart totalling ₹462. No order was placed. This verifies the deployed example, not all 25 cases on the public endpoint.
