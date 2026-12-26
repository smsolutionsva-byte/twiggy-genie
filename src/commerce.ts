import {runChat,itemFromId} from "./chat.ts";
import type {ChatContext,ChatRequest,ChatEvent} from "./chat.ts";
import {checkCart,validateProfile,lookupDish,lookupRestaurant} from "./catalog.ts";
import type {Profile,CartLine} from "./catalog.ts";
import {CITY_LOCATIONS} from "./profile.ts";
type Confirmation={id:string,expiresAt:number,cartVersion:number,total:number,extra:boolean};
export type Order={id:string,createdAt:number,lines:{dishId:string,quantity:number,name:string,restaurant:string,unitPrice:number}[],total:number,status:"PLACED"|"CANCELLED"};
export type State={profile:Profile,context:ChatContext,cartVersion:number,confirmation?:Confirmation,orders:Order[]};
type RecordRow={revision:number,state:State,expiresAt:number};
export interface Store {create(hash:string,state:State,expiresAt:number):Promise<void>;load(hash:string):Promise<RecordRow|null>;save(hash:string,revision:number,state:State):Promise<boolean>;}
interface Prepared{bind(...values:unknown[]):Prepared;first<T>():Promise<T|null>;run():Promise<{meta:{changes:number}}>;}
export interface D1 {prepare(sql:string):Prepared;}
export class D1Store implements Store{
 private db:D1; constructor(db:D1){this.db=db;}
 async create(hash:string,state:State,expiresAt:number){await this.db.prepare("INSERT INTO commerce_sessions(token_hash,state,expires_at) VALUES(?,?,?)").bind(hash,JSON.stringify(state),expiresAt).run();}
 async load(hash:string){const r=await this.db.prepare("SELECT revision,state,expires_at FROM commerce_sessions WHERE token_hash=?").bind(hash).first<{revision:number,state:string,expires_at:number}>();return r?{revision:r.revision,state:JSON.parse(r.state) as State,expiresAt:r.expires_at}:null;}
 async save(hash:string,revision:number,state:State){const r=await this.db.prepare("UPDATE commerce_sessions SET revision=revision+1,state=? WHERE token_hash=? AND revision=?").bind(JSON.stringify(state),hash,revision).run();return r.meta.changes===1;}
}
export class HttpError extends Error {status:number; constructor(status:number,message:string){super(message);this.status=status;}}
const newId=()=>crypto.randomUUID();
export async function digest(token:string){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)))).map(v=>v.toString(16).padStart(2,"0")).join("");}
const cleanContext=():ChatContext=>({lines:[],recent:[],filters:{}});
function sanitizeProfile(v:unknown):Profile{
 if(!v||typeof v!=="object")throw new HttpError(400,"Profile missing.");
 const p=v as Profile;const profile={city:p.city,diet:p.diet,allergens:p.allergens,budget:p.budget,location:CITY_LOCATIONS[p.city]};
 validateProfile(profile);return profile;
}
export async function issueToken(store:Store,body:unknown,now=Date.now()){
 const profile=sanitizeProfile(body),token=newId()+newId();
 await store.create(await digest(token),{profile,context:cleanContext(),cartVersion:0,orders:[]},now+7*24*3600*1000);
 return {token,profile};
}
export async function session(store:Store,authorization:string|null,now:number){
 if(!authorization?.startsWith("Bearer ")||authorization.length>160)throw new HttpError(401,"Session required. Start a new chat.");
 const hash=await digest(authorization.slice(7)),r=await store.load(hash);
 if(!r||r.expiresAt<=now)throw new HttpError(401,"Session expired. Start a new chat.");
 return {...r,hash};
}
export function publicState(s:State){
 const cart=checkCart(s.profile,s.context.lines,s.context.filters);
 return {profile:s.profile,context:s.context,cart,items:s.context.lines.flatMap(l=>{const i=itemFromId(l.dishId,s.profile);return i?[i]:[]}),orders:s.orders.map(o=>({...o,status:orderStatus(o)}))};
}
export async function save(store:Store,r:Awaited<ReturnType<typeof session>>,state:State){if(!await store.save(r.hash,r.revision,state))throw new HttpError(409,"This session changed in another request. Refresh the cart and retry.");}
function checkOrder(s:State,now:number,id:unknown){
 const c=s.confirmation;
 if(typeof id!=="string"||!c||c.id!==id||c.expiresAt<=now||c.cartVersion!==s.cartVersion)throw new HttpError(409,"Preview expired or cart changed. Review the current cart again.");
 const cart=checkCart(s.profile,s.context.lines,s.context.filters);
 if(!s.context.lines.length||!cart.allowed||cart.total!==c.total)throw new HttpError(409,"The current cart no longer matches the preview.");
 return {c,cart};
}
function lineSnapshot(s:State){return s.context.lines.map(l=>{const d=lookupDish(l.dishId)!;return {dishId:l.dishId,quantity:l.quantity,name:d.name,restaurant:lookupRestaurant(d.restaurant_id)!.name,unitPrice:d.price};});}
export function orderStatus(order:Order,now=Date.now()){
 if(order.status==="CANCELLED")return "CANCELLED";
 const minutes=(now-order.createdAt)/60000;
 return minutes<1?"PLACED":minutes<3?"ACCEPTED":minutes<8?"PREPARING":minutes<20?"OUT_FOR_DELIVERY":"DELIVERED";
}
export type CommerceResponse={json?:unknown,events?:Array<ChatEvent|{type:"confirmation",confirmation:Confirmation}>};
export async function commerce(store:Store,path:string,method:string,auth:string|null,body:unknown,now=Date.now()):Promise<CommerceResponse>{
 if(method==="POST"&&path==="/api/eval/token")return {json:await issueToken(store,body,now)};
 if(!["/api/session","/api/chat","/api/profile","/api/order/confirm","/api/order/track","/api/order/cancel"].includes(path))throw new HttpError(404,"Not found.");
 if(method!=="POST"&&!(path==="/api/session"&&method==="GET"))throw new HttpError(405,"Method not allowed.");
 const r=await session(store,auth,now), s=r.state, v=(body??{}) as Record<string,unknown>;
 if(path==="/api/session")return {json:publicState(s)};
 if(path==="/api/profile"){
   const profile=sanitizeProfile(v);const next={...s,profile,context:{...s.context,recent:[],filters:{},lastDishId:undefined},cartVersion:s.cartVersion+1,confirmation:undefined};
   await save(store,r,next);return {json:publicState(next)};
 }
 if(path==="/api/chat"){
   // Deliberately ignore any supplied profile or cart. Only server state is authoritative.
   const events=[...runChat({profile:s.profile,context:s.context,message:v.message as string,action:v.action as ChatRequest["action"]})];
   const result=events.at(-1);if(!result||result.type!=="result")throw new HttpError(500,"Incomplete chat result.");
   const changed=JSON.stringify(s.context.lines)!==JSON.stringify(result.context.lines)||JSON.stringify(s.context.filters)!==JSON.stringify(result.context.filters);
   const next:State={...s,context:result.context,cartVersion:s.cartVersion+(changed?1:0),confirmation:changed?undefined:s.confirmation};
   let confirmation:Confirmation|undefined;
   if(result.preview&&result.cart.allowed&&result.context.lines.length){
      confirmation={id:newId(),expiresAt:now+5*60*1000,cartVersion:next.cartVersion,total:result.cart.total,extra:result.cart.needsExtraConfirmation};
      next.confirmation=confirmation;
      result.text="Review the item list and subtotal below. No order has been placed. "+(confirmation.extra?"An additional confirmation is required above ₹2,000.":"");
   }
   // Commit before exposing a changed cart or confirmation to the browser; conflicts fail closed.
   await save(store,r,next);
   return {events:confirmation?[...events,{type:"confirmation",confirmation}]:events};
 }
 if(path==="/api/order/confirm"){
   const {c,cart}=checkOrder(s,now,v.confirmationId);
   if(v.approved!==true)throw new HttpError(400,"Explicit approval is required.");
   if(c.extra&&v.extraApproved!==true)throw new HttpError(409,"Additional high-value confirmation required.");
   if(s.orders.length>=100)throw new HttpError(409,"Demo session order limit reached.");
   const order:Order={id:newId(),createdAt:now,lines:lineSnapshot(s),total:cart.total,status:"PLACED"};
   const next={...s,orders:[...s.orders,order],context:cleanContext(),cartVersion:s.cartVersion+1,confirmation:undefined};
   await save(store,r,next);return {json:{...publicState(next),order:{...order,status:orderStatus(order,now)}}};
 }
 const order=s.orders.find(o=>o.id===v.orderId);
 if(!order)throw new HttpError(404,"Order not found.");
 if(path==="/api/order/track")return {json:{...order,status:orderStatus(order,now)}};
 if(v.approved!==true)throw new HttpError(400,"Explicit cancellation approval is required.");
 if(!["PLACED","ACCEPTED"].includes(orderStatus(order,now)))throw new HttpError(409,"This simulated order can no longer be cancelled.");
 const next={...s,orders:s.orders.map(o=>o.id===order.id?{...o,status:"CANCELLED" as const}:o)};
 await save(store,r,next);return {json:{...order,status:"CANCELLED"}};
}
