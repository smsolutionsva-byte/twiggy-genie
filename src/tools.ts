import {checkCart,searchCatalog,lookupRestaurant,validateFilters,lookupDish,normalizeAllergen} from "./catalog.ts";
import type {SearchFilters,Candidate,CartLine,Profile} from "./catalog.ts";
import {commerce,session,save,publicState,HttpError} from "./commerce.ts";
import type {Store,State} from "./commerce.ts";
const str=(description:string)=>({type:"string",description});
const num=(description:string)=>({type:"integer",description});
const bool=(description:string)=>({type:"boolean",description});
const schema=(properties:Record<string,unknown>,required:string[]=[])=>({type:"object" as const,properties,required});
const searchProps={query:str("Dish, cuisine or restaurant name"),cuisine:str("Exact cuisine"),max_price:num("Maximum TOTAL budget INR for all requested portions, not unit price"),quantity:num("Number of portions to price together (1-99; default 1)"),max_eta:num("Maximum delivery minutes"),min_rating:{type:"number",description:"Minimum rating 0-5"},min_spice:num("Minimum spice 0-5"),max_spice:num("Maximum spice 0-5")};
export const specs=[
 {name:"search_restaurants",description:"Find open restaurants and matching safe dishes in user's city. Returns IDs, prices and ETA; never relaxes profile.",inputSchema:schema(searchProps)},
 {name:"get_menu",description:"Get allowed menu items of a restaurant. Use exact restaurant_id from search.",inputSchema:schema({restaurant_id:str("Restaurant ID"),...searchProps},["restaurant_id"])},
 {name:"add_to_cart",description:"Add a dish by exact dish_id with quantity. A rejected add never changes the cart. For explicit edits, use set_quantity (0 removes) instead of quantity.",inputSchema:schema({dish_id:str("Exact dish ID"),quantity:num("Number to add (default 1)"),set_quantity:num("Absolute quantity 0-99, optional")},["dish_id"])},
 {name:"view_cart",description:"Return authoritative current cart and prices.",inputSchema:schema({})},
 {name:"preview_order",description:"Revalidate cart and return five-minute confirmation_id; this does not place the order. Ask the user to review and explicitly confirm.",inputSchema:schema({})},
 {name:"place_order",description:"Place SIMULATED order only after explicit user confirmation of this preview. Over INR 2000 requires a second explicit approval via extra_approved.",inputSchema:schema({confirmation_id:str("Fresh preview ID"),extra_approved:bool("True only if user additionally confirmed amount above INR 2000")},["confirmation_id"])},
 {name:"track_order",description:"Get current order progress from a known order_id.",inputSchema:schema({order_id:str("Order ID")},["order_id"])},
 {name:"cancel_order",description:"Cancel a simulated order only if user explicitly requested cancellation.",inputSchema:schema({order_id:str("Order ID")},["order_id"])}
] as const;
export type ToolName=typeof specs[number]["name"];
function argsObject(a:unknown){if(a===undefined)return {};if(!a||typeof a!=="object"||Array.isArray(a))throw new HttpError(400,"Tool arguments must be an object.");return a as Record<string,unknown>;}
function filters(a:Record<string,unknown>):SearchFilters {
 const f:SearchFilters={};
 for(const [snake,camel] of [["max_price","maxPrice"],["quantity","quantity"],["max_eta","maxEta"],["min_rating","minRating"],["min_spice","minSpice"],["query","query"],["cuisine","cuisine"],["restaurant_id","restaurantId"]] as const){
  if(a[snake]!==undefined)(f as Record<string,unknown>)[camel]=a[snake];
 }
 validateFilters(f);return f;
}
function strArg(a:Record<string,unknown>,key:string){const v=a[key];if(typeof v!=="string"||v.length<1||v.length>100)throw new HttpError(400,"Invalid "+key);return v;}
function numArg(a:Record<string,unknown>,key:string,min:number,max:number,defaultValue?:number){const v=a[key]??defaultValue;if(typeof v!=="number"||!Number.isInteger(v)||v<min||v>max)throw new HttpError(400,"Invalid "+key);return v;}
// The catalogue stores diets/allergens as structured fields, not cuisine names.
// Remove ONLY descriptors already enforced by the user's profile. Named dish
// terms remain mandatory; do not broaden a specific search into arbitrary food.
export function normalizeSearch(f:SearchFilters,profile:Profile):SearchFilters {
 const next={...f};
 const allergens=new Set(profile.allergens.map(normalizeAllergen));
 for(const key of ["query","cuisine"] as const){
   if(!next[key])continue;
   let value=next[key]!.trim();
   if(profile.diet==="jain")value=value.replace(/\bjain(?:[- ]friendly)?\b/gi," ");
   if(profile.diet==="jain"||profile.diet==="veg")value=value.replace(/\b(?:vegetarian|veg)\b/gi," ");
   for(const label of allergens){
     const term=label.replace(/_/g,"[- ]");
     value=value.replace(new RegExp("\\b(?:"+term+"[- ]free|(?:no|without)\\s+"+term+"s?)\\b","gi")," ");
   }
   value=value.replace(/^[\s,;-]+|[\s,;-]+$/g,"").replace(/\s+/g," ").trim();
   // Generic meal words alone do not correspond to dish names in this dataset.
   if(/^(?:(?:light|healthy|quick|simple|some|a|an|food|meal|lunch|dinner|breakfast|options?|dishes?)\s*)+$/i.test(value))value="";
   if(value)next[key]=value;else delete next[key];
 }
 return next;
}
export async function invokeTool(store:Store,auth:string|null,name:string,input:unknown,now=Date.now()){
 const a=argsObject(input),r=await session(store,auth,now),s=r.state;
 if(name==="search_restaurants"||name==="get_menu"){
   const f=normalizeSearch(filters(a),s.profile);if(name==="get_menu")f.restaurantId=strArg(a,"restaurant_id");
   const maxSpice=a.max_spice===undefined?5:numArg(a,"max_spice",0,5);
   // Preserve an already explicit budget/ETA restriction if the new search omits it.
   const combined={...s.context.filters,...f};if(!f.query)delete combined.query;if(!f.quantity)delete combined.quantity;if(name==="search_restaurants"){delete combined.restaurantId;if(!f.cuisine)delete combined.cuisine;}
   const matches=searchCatalog(s.profile,combined).filter(i=>i.spiceLevel<=maxSpice);
   const displayed=matches.slice(0,12);
   const changed=JSON.stringify(combined)!==JSON.stringify(s.context.filters);
   const next:State={...s,context:{...s.context,filters:combined,recent:displayed.slice(0,12).map(i=>i.dishId)},cartVersion:s.cartVersion+(changed?1:0),confirmation:changed?undefined:s.confirmation};
   await save(store,r,next);
   const restaurants=[...new Set(displayed.map(d=>d.restaurantId))].map(id=>{const rr=lookupRestaurant(id)!;return {restaurant_id:id,name:rr.name,cuisine:rr.cuisine,rating:rr.rating,is_open:rr.is_open,dishes:displayed.filter(d=>d.restaurantId===id)};});
   return {ok:true,matchCount:matches.length,restaurants,dishes:displayed,filters:combined,requestedQuantity:combined.quantity??1,totalBudget:Math.min(s.profile.budget,combined.maxPrice??Infinity)};
 }
 if(name==="add_to_cart"){
   const id=strArg(a,"dish_id"),old=s.context.lines.find(l=>l.dishId===id)?.quantity??0;
   if(!lookupDish(id))throw new HttpError(400,"Dish not found.");
   const qty=a.set_quantity!==undefined?numArg(a,"set_quantity",0,99):old+numArg(a,"quantity",1,99,1);
   if(a.quantity!==undefined&&a.set_quantity!==undefined)throw new HttpError(400,"Specify quantity OR set_quantity.");
   const lines=s.context.lines.filter(l=>l.dishId!==id);
   if(qty>0)lines.push({dishId:id,quantity:qty});
   const checked=checkCart(s.profile,lines,s.context.filters);
   if(!checked.allowed&&qty>=old)return {ok:false,violations:checked.violations,cart:publicState(s).cart};
   const next:State={...s,context:{...s.context,lines,lastDishId:qty?id:undefined},cartVersion:s.cartVersion+1,confirmation:undefined};
   await save(store,r,next);return {ok:true,...publicState(next)};
 }
 if(name==="view_cart")return {ok:true,...publicState(s)};
 if(name==="preview_order"){
   const result=await commerce(store,"/api/chat","POST",auth,{message:"Preview order"},now);
   const e=result.events?.find(x=>x.type==="confirmation");
   if(!e||e.type!=="confirmation"){const x=result.events?.find(x=>x.type==="result");return {ok:false,error:x?.type==="result"?x.text:"Cannot preview"};}
   return {ok:true,confirmation_id:e.confirmation.id,expires_at:e.confirmation.expiresAt,total:e.confirmation.total,needs_extra_confirmation:e.confirmation.extra,cart:publicState(s).cart,items:publicState(s).items};
 }
 if(name==="place_order"){
   const result=await commerce(store,"/api/order/confirm","POST",auth,{confirmationId:strArg(a,"confirmation_id"),approved:true,extraApproved:a.extra_approved===true},now);return {ok:true,...result.json as object};
 }
 if(name==="track_order"||name==="cancel_order"){
   const result=await commerce(store,name==="track_order"?"/api/order/track":"/api/order/cancel","POST",auth,{orderId:strArg(a,"order_id"),approved:name==="cancel_order"},now);return {ok:true,...result.json as object};
 }
 throw new HttpError(404,"Unknown tool.");
}
