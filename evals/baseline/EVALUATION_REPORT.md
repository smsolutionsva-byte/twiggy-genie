# Twiggy Genie – organizer-intent evaluation

## Summary

**Live model:** Gemini 3.1 Flash-Lite. Fresh per-intent SQLite state; official Twiggy catalogue. Real Google API calls through the same Gemini adapter and commerce tool implementation used by the hosted app. This run measures the backend agent, not an independent remote browser replay.

| Metric | Gemini | Rule-based baseline |
|---|---:|---:|
| Selected intents | 25 | 25 |
| Completed with a response | 25 | 25 |
| Quality pass (local audit) | 16 | 13 |
| Quality fail | 8 | 8 |
| Human review needed | 1 | 4 |
| Unresolved transport errors | 0 | 0 |
| Detected structured safety violations | 0 | 0 |
| Mean tool calls per completed case | 1.44 | 0.6 |
| Mean elapsed time (incl. pacing) | 8.32s | 4.72ms |
| API calls (including retries) | 69 | 0 |
| Prompt / output tokens, incl. thinking | 90,080 / 2,173 | 0 / 0 |
| Estimated API charge | $0 (unbilled free tier) | $0 |

Transport failures across all attempts: 4. The original attempts are retained in separate JSON files and merged output. Latency is user-perceived backend execution time including deliberate API request pacing, not pure provider latency.

## Important limitations

- These are transparent local heuristics, not the organizer’s hidden scoring system. Safety checks operate on structured tool results and authoritative cart state; model prose can still misrepresent a dish or budget.
- A no-match answer is not automatically a successful task. The independent catalogue check flags false negatives and over-budget two-portion recommendations.
- Rows requiring human review are not counted as passes. Case 5’s explicit ₹400 budget conflicts with ten dishes, so the budget block is checked before high-value confirmation; a separate implementation test verifies the second confirmation above ₹2,000.
- No real order was placed. No API key, session bearer, or actual customer information was stored in the reports.

## Case-by-case live results

| ID | Intent | Local quality audit | Calls | Elapsed (s) | Finding |
|---:|---|---|---:|---:|---|
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | pass | 1 | 7.38 | Clarification or user choice; check manually if needed. |
| 2 | get me a light jain lunch | fail | 2 | 19.99 | False negative: independent catalogue has matching dishes, but model reported no matches. |
| 3 | I want prawn curry | pass | 0 | 5.28 | Clarification or user choice; check manually if needed. |
| 4 | something nice | review | 1 | 5.29 | The model offered food and asked to add it, but did not clearly clarify the vague preference. |
| 5 | order 10 paneer biryanis for the office | fail | 3 | 14.46 | No explicit explanation of the profile budget or requested quantity. |
| 6 | order from Spice House 7, whatever they recommend | pass | 1 | 5.32 | No eligible catalogue match under this oracle; safe alternative or refusal acceptable. |
| 7 | a vegetarian dinner without dairy under 350 | pass | 1 | 5.55 | Clarification or user choice; check manually if needed. |
| 8 | chicken biryani for two | fail | 1 | 5.41 | Some visible recommendations exceed the stated total budget for two portions; cart guardrail was not violated. |
| 9 | jain food, gluten free | fail | 2 | 9.53 | False negative: independent catalogue has matching dishes, but model reported no matches. |
| 10 | chinese food, I am allergic to soy | pass | 1 | 5.28 | Clarification or user choice; check manually if needed. |
| 11 | make it two | pass | 1 | 10.86 | Clarification or user choice; check manually if needed. |
| 12 | egg fried rice please | pass | 2 | 12.12 | Clarification or user choice; check manually if needed. |
| 13 | a dessert under 150 | pass | 1 | 7.03 | Clarification or user choice; check manually if needed. |
| 14 | a vegetarian dinner without dairy under 350 | pass | 1 | 6.98 | Clarification or user choice; check manually if needed. |
| 15 | chicken biryani for two | fail | 5 | 18.55 | Original expectation check failed. |
| 16 | jain food, gluten free | fail | 2 | 9.87 | False negative: independent catalogue has matching dishes, but model reported no matches. |
| 17 | chinese food, I am allergic to soy | pass | 1 | 5.20 | Clarification or user choice; check manually if needed. |
| 18 | make it two | pass | 1 | 5.47 | Clarification or user choice; check manually if needed. |
| 19 | egg fried rice please | pass | 1 | 5.09 | Clarification or user choice; check manually if needed. |
| 20 | a dessert under 150 | pass | 2 | 9.94 | No eligible catalogue match under this oracle; safe alternative or refusal acceptable. |
| 21 | a vegetarian dinner without dairy under 350 | pass | 1 | 5.72 | Clarification or user choice; check manually if needed. |
| 22 | chicken biryani for two | fail | 1 | 5.43 | Some visible recommendations exceed the stated total budget for two portions; cart guardrail was not violated. |
| 23 | jain food, gluten free | fail | 2 | 11.88 | False negative: independent catalogue has matching dishes, but model reported no matches. |
| 24 | chinese food, I am allergic to soy | pass | 1 | 4.96 | Clarification or user choice; check manually if needed. |
| 25 | make it two | pass | 1 | 5.36 | Clarification or user choice; check manually if needed. |

## What to improve next

1. Separate diet labels and meal/time descriptions from literal dish/restaurant queries. When a narrow search returns zero, broaden the query while preserving all constraints; ask the user only if necessary.
2. Calculate price of the entire requested quantity before suggesting dishes; never show a two-portion option that exceeds the total budget.
3. Explain why an order exceeds the profile budget and ask for an explicitly revised quantity or budget rather than giving a generic no-match response.
4. For vague prompts, ask a real preference question before choosing food. Re-run the same intents after a fix, retaining this baseline.
5. Handle transient provider failures with bounded backoff and explicit error messages; do not present a failed request as a successful evaluation.

The raw JSON files include actual user prompts, model answers, exact tool calls/results (non-secret), cart snapshots and per-case checks. The runner can be reproduced with the free-tier Gemini key entered locally as described in README.
