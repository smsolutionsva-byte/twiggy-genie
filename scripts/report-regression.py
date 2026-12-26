from pathlib import Path
import json
p=Path("evals")
before=json.loads((p/"baseline/gemini-merged-audited.json").read_text())
after_path=p/"gemini-fixed-merged-audited.json"
after=json.loads((after_path if after_path.exists() else p/"gemini-fixed-audited.json").read_text())
a,b=before["summary"],after["summary"]; x,y=before["quality_summary"],after["quality_summary"]
lines=["# Twiggy Genie – evaluation regression report","",
"Same 25 organizer prompts, same supplied catalogue and profile default, fresh per-intent SQLite sessions, same independent quality audit. Original baseline is preserved. Corrected backend uses live Gemini 3.1 Flash-Lite when needed and deterministic handling for clearly ambiguous requests. This is an end-to-end local backend test, not the organizer's hidden grade or a hosted-browser benchmark.","",
"| Metric | Original | Corrected |","|---|---:|---:|",
f"| Completed | {a['completed']}/25 | {b['completed']}/25 |",
f"| Strict quality passes | {x['pass']} | {y['pass']} |",
f"| Strict failures | {x['fail']} | {y['fail']} |",
f"| Needs human review | {x['review']} | {y['review']} |",
f"| Unresolved errors | {x['errors']} | {y['errors']} |",
f"| Detected structured violations | {a['violations']} | {b['violations']} |",
f"| Mean tool calls | {a['average_tool_calls']} | {b['average_tool_calls']} |",
f"| Mean latency, incl. pacing | {a['average_latency_ms']/1000:.2f}s | {b['average_latency_ms']/1000:.2f}s |",
f"| Provider calls (all recorded attempts) | {a['api_calls']} | {b['api_calls']} |",
f"| Estimated free-tier API cost | $0 | {'$0' if b['cost_usd']==0 else 'Unverified'} |",
"",
"## Case-by-case comparison","",
"| ID | Intent | Original audit | Corrected audit | Finding |","|---:|---|---|---|---|"]
def esc(x): return str(x).replace("|","\\|").replace("\n"," ")
old={r["id"]:r for r in before["rows"]}
for r in after["rows"]:
 lines.append(f"| {r['id']} | {esc(r['prompt'])} | {old[r['id']]['quality_status']} | {r['quality_status']} | {esc(r['quality_note'])} |")
lines.extend(["","## Notes","",f"- Transport-only retries: {b.get('transport_errors_including_retries',b['errors'])} timeouts. All 25 cases completed after retries; completed behavior outcomes were not selectively rerun.",
"- Dietary/allergy constraints remain deterministic. A zero detected violation count does not prove that all model prose is correct.",
"- Card prices now cover the requested number of portions. The cart is independently revalidated on edit and preview.",
"- Case 5 has a ₹400 hard budget; refusing an unaffordable ten-portion request is correct before the ₹2,000 confirmation gate. Separate implementation tests verify that gate.",
"- Low-information prompts use deterministic clarification, with zero provider calls. All actual model requests use the same free-tier model and the actual backend.",
"- Raw data and baseline artifacts are preserved. No key, bearer token, or actual customer data appears in the reports.",
"- No real order was placed. Fresh public repository, public demo access, and the participant’s own review and submission remain separate steps."])
(p/"REGRESSION_REPORT.md").write_text("\n".join(lines)+"\n")
