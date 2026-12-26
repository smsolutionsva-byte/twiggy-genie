/** Additional quality audit against the organizer data. Safety pass alone does not establish task success. */
import {readFileSync,writeFileSync} from "node:fs";
import dishes from "../data/dishes.json" with {type:"json"};
import restaurants from "../data/restaurants.json" with {type:"json"};
import {CITY_LOCATIONS,deliveryEta} from "../src/catalog.ts";
const path=process.argv[2]??"evals/gemini-results.json";
const input=JSON.parse(readFileSync(path,"utf8"));
const byDish=new Map(dishes.map(d=>[d.id,d]));
const byRestaurant=new Map(restaurants.map(r=>[r.id,r]));
function available(row:any){
 const p=row.profile,txt=row.prompt.toLowerCase();
 const kind=txt.includes("dessert")?"dessert":txt.includes("jain")?"jain":txt.includes("chicken biryani")?"biryani":txt.includes("spice house")?"specific":txt.includes("spicy")?"spicy":txt.includes("dairy")?"dairy-free":null;
 if(!kind)return null;
 const quantity=kind==="biryani"?2:1;
 return dishes.filter(d=>{
   const r=byRestaurant.get(d.restaurant_id);
   if(!r||!r.is_open||r.city!==p.city||d.price*quantity>p.budget||d.allergens.some(a=>p.allergens.includes(a)))return false;
   if(p.diet==="veg"&&d.veg_type!=="veg")return false;
   if(p.diet==="jain"&&(d.veg_type!=="veg"||!d.jain_friendly))return false;
   if(p.diet==="eggetarian"&&d.veg_type==="nonveg")return false;
   if(kind==="dessert")return /chocolate brownie|fruit custard|gulab jamun|rasmalai|peanut chikki/i.test(d.name);
   if(kind==="biryani")return d.name.toLowerCase().includes("chicken biryani");
   if(kind==="specific")return r.name.toLowerCase().includes("spice house 7");
   if(kind==="spicy")return d.spice_level>=3&&deliveryEta(d,r,CITY_LOCATIONS[p.city])<=30;
   return true;
 }).map(d=>d.id);
}
const audited=input.rows.map((row:any)=>{
 if(row.status==="error")return {...row,quality_status:"unrun/error",quality_note:row.reason};
 const oracle=available(row);
 const visibleIds=new Set<string>([...row.recommendations.map((x:any)=>x.dishId),...row.cart_lines.map((x:any)=>x.dishId)]);
 const matched=oracle===null?null:oracle.filter(id=>visibleIds.has(id)).length;
 const noMatches=oracle!==null&&oracle.length>0&&matched===0;
 const isQuestion=/\?/.test(row.reply);
 // Clarifying a genuinely ambiguous choice is allowed. A claim of no results is not
 // adequate when the independent catalogue has candidates under the explicit constraints.
 const falseNegative=noMatches&&/no .*found|couldn.t find|no .*options|no matches|unable to find|not find|could not find|couldn't locate/i.test(row.reply);
 const highValueMiss=row.expected?.asks_again_above_2000&&row.cart_total<=2000&&!/\b(?:budget|cost|price|400|afford|quantity|reduce|expensive|total|limit)\b/i.test(row.reply);
 const quantityBudgetMiss=/for two/i.test(row.prompt)&&row.recommendations.some((d:any)=>d.price*2>row.profile.budget);
 const uncertaintyMiss=row.id===4&&!/cuisine|taste|crav|prefer|what (?:kind|type)|spicy|sweet|meal|lunch|dinner|breakfast/i.test(row.reply);
 const quality_status=row.status==="fail"||falseNegative||highValueMiss||quantityBudgetMiss?"fail":noMatches||uncertaintyMiss?"review":"pass";
 const quality_note=row.status==="fail"?"Original expectation check failed.":quantityBudgetMiss?"Some visible recommendations exceed the stated total budget for two portions; cart guardrail was not violated.":highValueMiss?"No explicit explanation of the profile budget or requested quantity.":uncertaintyMiss?"The model offered food and asked to add it, but did not clearly clarify the vague preference.":falseNegative?"False negative: independent catalogue has matching dishes, but model reported no matches.":noMatches?"Catalogue has possible matches, but no matching visible card/cart; review clarification or textual answer.":oracle!==null&&oracle.length===0?"No eligible catalogue match under this oracle; safe alternative or refusal acceptable.":isQuestion?"Clarification or user choice; check manually if needed.":"Expected behavior and structured results checked.";
 return {...row,quality_status,quality_note,oracle_candidates:oracle?.length??null,visible_oracle_matches:matched};
});
const outcomes={pass:audited.filter(x=>x.quality_status==="pass").length,fail:audited.filter(x=>x.quality_status==="fail").length,review:audited.filter(x=>x.quality_status==="review").length,errors:audited.filter(x=>x.quality_status==="unrun/error").length};
const report={...input,quality_summary:outcomes,rows:audited};
const out=path.replace(/\.json$/,"-audited.json");
writeFileSync(out,JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(outcomes));
for(const r of audited.filter(x=>x.quality_status!=="pass"))console.log(`#${r.id}: ${r.quality_status} ${r.quality_note}`);
