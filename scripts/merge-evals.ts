/** Merge attempts by intended case; retain failed transport attempts, never conceal behavior failures. */
import {readFileSync,writeFileSync} from "node:fs";
const paths=process.argv.slice(2);
if(!paths.length)throw Error("Pass one or more original results JSON files.");
const runs=paths.map(p=>JSON.parse(readFileSync(p,"utf8")));
const all=runs.flatMap((r,i)=>r.rows.map((row:any)=>({...row,run_index:i+1})));
const latest=new Map<number,any>();
for(const r of all){const prior=latest.get(r.id);if(!prior||prior.status==="error")latest.set(r.id,r);}
const rows=[...latest.values()].sort((a,b)=>a.id-b.id);
const completed=rows.filter(r=>r.status!=="error");
const avg=(fn:(r:any)=>number)=>completed.length?Math.round(completed.reduce((a,x)=>a+fn(x),0)/completed.length*100)/100:null;
const summary={mode:runs[0].summary.mode,model:runs[0].summary.model,started_at:runs[0].summary.started_at,updated_at:new Date().toISOString(),selected:25,attempted:rows.length,completed:completed.length,passes:completed.filter(r=>r.status==="pass").length,failures:completed.filter(r=>r.status==="fail").length,errors:rows.filter(r=>r.status==="error").length,pass_rate:completed.length?completed.filter(r=>r.status==="pass").length/completed.length:null,violations:all.reduce((a,r)=>a+r.violations.length,0),average_tool_calls:avg(r=>r.tool_calls),average_latency_ms:avg(r=>r.latency_ms),attempts_including_retries:all.length,transport_errors_including_retries:all.filter(r=>r.status==="error").length,api_calls:all.reduce((a,r)=>a+r.api_calls,0),prompt_tokens:all.reduce((a,r)=>a+r.prompt_tokens,0),output_tokens:all.reduce((a,r)=>a+r.output_tokens,0),cost_usd:runs.every(r=>r.summary.cost_usd===0)?0:null,cost_basis:runs[0].summary.cost_basis};
writeFileSync(process.env.MERGE_OUT??"evals/gemini-merged.json",JSON.stringify({summary,rows,all_attempts:all},null,2)+"\n");
console.log(JSON.stringify(summary,null,2));
