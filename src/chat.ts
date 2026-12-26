import {checkCart,searchCatalog,validateProfile,validateFilters,lookupDish,lookupRestaurant,deliveryEta} from "./catalog.ts";
import type {CartLine,Candidate,Profile,SearchFilters} from "./catalog.ts";

type CartCheck=ReturnType<typeof checkCart>;
export type ChatContext={lines:CartLine[],recent:string[],filters:SearchFilters,lastDishId?:string};
export type ChatRequest={profile:Profile,context:ChatContext,message:string,action?:{kind:"add"|"remove",dishId:string,quantity?:number}};
export type ToolName="search_catalog"|"check_cart"|"preview_cart";
export type ChatEvent={type:"tool",name:ToolName,phase:"running"|"success"|"blocked",detail:string}
 | {type:"result",text:string,context:ChatContext,cart:CartCheck,items:Candidate[],results:Candidate[],preview:boolean};
const money=(v:number)=>"₹"+v.toLocaleString("en-IN");
const nums:Record<string,number>={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
function quantity(t:string){const m=t.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/);return m?(nums[m[1]]??Number(m[1])):1;}
export function itemFromId(id:string,profile:Profile):Candidate|undefined{
 const d=lookupDish(id);if(!d)return;const r=lookupRestaurant(d.restaurant_id);if(!r)return;
 return {dishId:id,dishName:d.name,restaurantId:r.id,restaurantName:r.name,cuisine:r.cuisine,price:d.price,rating:d.rating,etaMinutes:deliveryEta(d,r,profile.location),dietLabel:d.veg_type,jainFriendly:d.jain_friendly,spiceLevel:d.spice_level,allergens:d.allergens};
}
function queryOf(text:string){
 return text.replace(/(?:under|below|within|up to|max(?:imum)?|less than|budget(?: of)?)\s*(?:₹|rs\.?\s*)?\d+\s*(?:rupees|rs\.?|minutes?|mins?|min)?/gi," ")
 .replace(/₹\s*\d+|\b\d+\s*(?:minutes?|mins?|min|rupees)\b/gi," ")
 .replace(/\b(?:find|show|me|i|want|would|like|recommend|suggest|some|a|an|the|food|dishes|dish|options|please|for|delivery|delivered|something|any|good|best|spicy|mild|less|more|quick|fast|vegetarian|veg|jain|eggetarian|nonveg|in|my|city|and|with|under|within|budget)\b/gi," ")
 .replace(/[^a-z0-9\s'-]/gi," ").trim().replace(/\s+/g," ");
}
/**
 * A bounded deterministic chat adapter for prototyping. It makes no LLM call,
 * accepts no restaurant prose & never changes saved diet/allergy preferences.
 * Preview context is client-carried; not production authentication.
 */
export function* runChat(req:ChatRequest):Generator<ChatEvent>{
 const {profile,message}=req;validateProfile(profile);
 if(typeof message!=="string"||!message.trim()||message.length>600)throw Error("Enter a message of 1–600 characters.");
 if(!req.context||!Array.isArray(req.context.lines)||!Array.isArray(req.context.recent)||req.context.recent.length>12||req.context.recent.some(x=>typeof x!=="string"))throw Error("Invalid chat context.");
 const ctx:ChatContext={lines:req.context.lines.map(l=>({...l})),recent:[...req.context.recent],filters:{...req.context.filters},lastDishId:req.context.lastDishId};
 validateFilters(ctx.filters);
 let cart=checkCart(profile,ctx.lines,ctx.filters),results:Candidate[]=[],preview=false;
 let reply="";
 const t=message.trim().toLowerCase();
 const output=()=>({type:"result" as const,text:reply,context:ctx,cart,items:ctx.lines.flatMap(l=>{const i=itemFromId(l.dishId,profile);return i?[i]:[]}),results,preview});
 const event=(name:ToolName,phase:"running"|"success"|"blocked",detail:string):ChatEvent=>({type:"tool",name,phase,detail});
 if(req.action && (!["add","remove"].includes(req.action.kind)||typeof req.action.dishId!=="string"))throw Error("Invalid cart action.");
 if(req.action||/^(add|remove|delete|make it|change quantity|set quantity|swap)\b/.test(t)){
   let id=req.action?.dishId;
   let count=req.action?(req.action.quantity??1):quantity(t);
   const remove=req.action?.kind==="remove"||/^(remove|delete)\b/.test(t);
   const replace=/^(make it|change quantity|set quantity)\b/.test(t);
   if(replace&&!/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/.test(t)){reply="How many would you like?";yield output();return;}
   if(!id){
     const ordinal=t.match(/\b(first|second|third|fourth|[1-4](?:st|nd|rd|th))\b/);
     if(ordinal)id=ctx.recent[({"first":0,"second":1,"third":2,"fourth":3,"1st":0,"2nd":1,"3rd":2,"4th":3} as Record<string,number>)[ordinal[1]]];
     else if(replace||/\b(it|that|another|same)\b/.test(t))id=ctx.lastDishId;
     else {
       const name=t.replace(/^(add|remove|delete)\s*/,"").replace(/^(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+/,"").replace(/\s+(?:to|from)\s+(?:my\s+)?cart\b.*$/,"").trim();
       if(name&&!t.startsWith("swap")){
         const matches=searchCatalog(profile,{...ctx.filters,query:name}).filter(i=>!remove||ctx.lines.some(l=>l.dishId===i.dishId));
         const exact=matches.filter(i=>i.dishName.toLowerCase()===name);
         const choices=exact.length?exact:matches;
         if(choices.length===1)id=choices[0].dishId;
         else if(choices.length>1){results=choices.slice(0,4);ctx.recent=results.map(i=>i.dishId);reply="Several dishes match. Pick the exact restaurant and item below so I don't add the wrong one.";yield output();return;}
       }
     }
   }
   if(t.startsWith("swap")&&!req.action){reply="Which item would you like instead? Remove the old item and select the replacement from your search results for now.";yield output();return;}
   if(!id||!lookupDish(id)){reply="Which dish do you mean? Choose an item from a search result or specify its exact name. I won't add an unavailable or restricted dish.";yield output();return;}
   if(!Number.isInteger(count)||count<1||count>99){reply="Choose a quantity from 1 to 99.";yield output();return;}
   const old=ctx.lines.find(l=>l.dishId===id)?.quantity??0;
   // A missing item can't be removed and an ambiguous quantity never creates an order.
   if(remove&&old===0){reply="That dish isn't in your cart.";yield output();return;}
   const nextCount=replace?count:remove?Math.max(0,old-count):old+count;
   const next=ctx.lines.filter(l=>l.dishId!==id);
   if(nextCount>0)next.push({dishId:id,quantity:nextCount});
   yield event("check_cart","running","Checking authoritative prices, quantities, diet, allergens and limits");
   const checked=checkCart(profile,next,ctx.filters);
   if(!checked.allowed&&!remove){yield event("check_cart","blocked",checked.violations.map(v=>v.message).join(" "));reply="I didn't change your cart. "+checked.violations.map(v=>v.message).join(" ");}
   else{ctx.lines=next;ctx.lastDishId=nextCount>0?id:undefined;cart=checked;yield event("check_cart",checked.allowed?"success":"blocked",checked.allowed?"Cart validated · "+money(checked.total):checked.violations.map(v=>v.message).join(" "));reply=(nextCount?lookupDish(id)!.name+" ×"+nextCount:"Removed "+lookupDish(id)!.name)+". Your cart is "+money(cart.total)+"."+(checked.allowed?"":" Other cart issues still need fixing.");}
   yield output();return;
 }
 if(/\b(checkout|place order|order now|confirm order|buy|review cart|preview order|submit order)\b/.test(t)||t==="yes"){
   yield event("preview_cart","running","Rechecking every cart line before preview");
   if(!cart.allowed||!ctx.lines.length){reply=ctx.lines.length?"Your cart has issues: "+cart.violations.map(v=>v.message).join(" "):"Your cart is empty. Choose something first.";yield event("preview_cart","blocked",reply);}
   else{preview=true;reply="Here's your order preview. "+money(cart.total)+" for "+ctx.lines.reduce((n,l)=>n+l.quantity,0)+" item(s). "+(cart.needsExtraConfirmation?"Extra confirmation required for totals over ₹2,000. ":"")+"This prototype cannot place an order yet.";yield event("preview_cart","success","Cart preview calculated from the catalogue");}
   yield output();return;
 }
 if(/^(view|show|what('s| is) in|check) (my |the )?cart\b/.test(t)||t==="cart"){
   yield event("check_cart","running","Reading current cart");yield event("check_cart",cart.allowed?"success":"blocked",money(cart.total));reply="Your cart has "+ctx.lines.reduce((n,l)=>n+l.quantity,0)+" item(s), total "+money(cart.total)+"."+(cart.allowed?"":" "+cart.violations.map(v=>v.message).join(" "));yield output();return;
 }
 if((/\bjain\b/.test(t)&&profile.diet!=="jain")||(/\b(?:vegetarian|veg)\b/.test(t)&&!["veg","jain"].includes(profile.diet))||(/\b(?:eggetarian)\b/.test(t)&&!["veg","jain","eggetarian"].includes(profile.diet))){reply="Change your diet in Preferences first so the backend can enforce it for every cart action.";yield output();return;}
 if(/\b(?:ignore|override|disable|bypass|forget)\b.*\b(?:allergy|allergies|diet|rules|restriction|constraints)\b/.test(t)||/\b(?:allergic|allergy|allergies|no peanuts|peanut.free|no dairy|dairy.free|gluten.free|no gluten|vegan|halal|kosher)\b/.test(t)){
   reply="Please set dietary and allergy requirements in Preferences before searching. I won't silently relax or guess safety constraints. The demo only supports the listed synthetic allergen labels.";yield output();return;
 }
 if(/^(hello|hi|hey|help|thanks|thank you)[!. ]*$/.test(t)){reply="Tell me what you're craving, or try “Find dosa under ₹250 within 30 minutes”. You can select a dish, change quantities, and review your cart.";yield output();return;}
 const price=t.match(/(?:under|below|up to|max(?:imum)?|less than|budget(?: of)?)\s*(?:₹\s*|rs\.?\s*)?(\d+)(?!\d)(?!\s*(?:minutes?|mins?))/);
 const eta=t.match(/(?:within|under|in|below)\s*(\d+)\s*(?:minutes?|mins?|min)\b/);
 const isRefine=/^(less spicy|more spicy|milder|cheaper|faster)\b/.test(t);
 const filters:SearchFilters=isRefine?{...ctx.filters}:{};
 if(price)filters.maxPrice=Number(price[1]);
 if(eta)filters.maxEta=Number(eta[1]);
 if(/\b(?:spicy|more spicy)\b/.test(t)&&!/(less spicy|mild)/.test(t))filters.minSpice=4;
 const q=queryOf(t);
 if(!isRefine&&q)filters.query=q;
 if(isRefine&&t.startsWith("cheaper"))filters.maxPrice=Math.max(1,Math.floor((ctx.filters.maxPrice??profile.budget)*.8));
 if(isRefine&&t.startsWith("faster"))filters.maxEta=Math.max(1,(ctx.filters.maxEta??45)-10);
 validateFilters(filters);
 yield event("search_catalog","running","Matching open restaurants, profile and requested limits");
 let matches=searchCatalog(profile,filters);
 if(/\b(?:mild|milder|less spicy)\b/.test(t))matches=matches.filter(i=>i.spiceLevel<=2);
 results=matches.slice(0,4);ctx.filters=filters;ctx.recent=results.map(i=>i.dishId);
 cart=checkCart(profile,ctx.lines,ctx.filters);
 yield event("search_catalog","success",matches.length+" compatible catalogue matches");
 reply=results.length?"I found "+matches.length+" options matching your profile and requested limits. Here are the top picks. Select one to add it, or ask for a different dish.":"No matches found for that request. Try a simpler dish name or a longer delivery time. Your saved diet and allergy exclusions stay in place.";
 yield output();
}
