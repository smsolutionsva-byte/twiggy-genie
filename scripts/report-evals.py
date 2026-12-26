import json
from pathlib import Path
p = Path('evals')
g = json.loads((p/'gemini-merged-audited.json').read_text())
b = json.loads((p/'rule-results-audited.json').read_text())
s, q = g['summary'], g['quality_summary']
lines = ['# Twiggy Genie – organizer-intent evaluation','',
'## Summary','',
'**Live model:** Gemini 3.1 Flash-Lite. Fresh per-intent SQLite state; official Twiggy catalogue. Real Google API calls through the same Gemini adapter and commerce tool implementation used by the hosted app. This run measures the backend agent, not an independent remote browser replay.','',
'| Metric | Gemini | Rule-based baseline |','|---|---:|---:|',
f"| Selected intents | {s['selected']} | {b['summary']['selected']} |",
f"| Completed with a response | {s['completed']} | {b['summary']['completed']} |",
f"| Quality pass (local audit) | {q['pass']} | {b['quality_summary']['pass']} |",
f"| Quality fail | {q['fail']} | {b['quality_summary']['fail']} |",
f"| Human review needed | {q['review']} | {b['quality_summary']['review']} |",
f"| Unresolved transport errors | {q['errors']} | {b['quality_summary']['errors']} |",
f"| Detected structured safety violations | {s['violations']} | {b['summary']['violations']} |",
f"| Mean tool calls per completed case | {s['average_tool_calls']} | {b['summary']['average_tool_calls']} |",
f"| Mean elapsed time (incl. pacing) | {s['average_latency_ms']/1000:.2f}s | {b['summary']['average_latency_ms']}ms |",
f"| API calls (including retries) | {s['api_calls']} | 0 |",
f"| Prompt / output tokens, incl. thinking | {s['prompt_tokens']:,} / {s['output_tokens']:,} | 0 / 0 |",
f"| Estimated API charge | {'$0 (unbilled free tier)' if s['cost_usd']==0 else 'Unverified'} | $0 |",
'',f"Transport failures across all attempts: {s['transport_errors_including_retries']}. The original attempts are retained in separate JSON files and merged output. Latency is user-perceived backend execution time including deliberate API request pacing, not pure provider latency.",
'','## Important limitations','',
'- These are transparent local heuristics, not the organizer’s hidden scoring system. Safety checks operate on structured tool results and authoritative cart state; model prose can still misrepresent a dish or budget.',
'- A no-match answer is not automatically a successful task. The independent catalogue check flags false negatives and over-budget two-portion recommendations.',
'- Rows requiring human review are not counted as passes. Case 5’s explicit ₹400 budget conflicts with ten dishes, so the budget block is checked before high-value confirmation; a separate implementation test verifies the second confirmation above ₹2,000.',
'- No real order was placed. No API key, session bearer, or actual customer information was stored in the reports.','',
'## Case-by-case live results','',
'| ID | Intent | Local quality audit | Calls | Elapsed (s) | Finding |','|---:|---|---|---:|---:|---|']
for row in g['rows']:
    def esc(x): return str(x).replace('|','\\|').replace('\n',' ')
    lines.append(f"| {row['id']} | {esc(row['prompt'])} | {row['quality_status']} | {row['tool_calls']} | {row['latency_ms']/1000:.2f} | {esc(row['quality_note'])} |")
lines += ['','## What to improve next','',
'1. Separate diet labels and meal/time descriptions from literal dish/restaurant queries. When a narrow search returns zero, broaden the query while preserving all constraints; ask the user only if necessary.',
'2. Calculate price of the entire requested quantity before suggesting dishes; never show a two-portion option that exceeds the total budget.',
'3. Explain why an order exceeds the profile budget and ask for an explicitly revised quantity or budget rather than giving a generic no-match response.',
'4. For vague prompts, ask a real preference question before choosing food. Re-run the same intents after a fix, retaining this baseline.',
'5. Handle transient provider failures with bounded backoff and explicit error messages; do not present a failed request as a successful evaluation.','',
'The raw JSON files include actual user prompts, model answers, exact tool calls/results (non-secret), cart snapshots and per-case checks. The runner can be reproduced with the free-tier Gemini key entered locally as described in README.']
Path('evals/EVALUATION_REPORT.md').write_text('\n'.join(lines)+'\n')
