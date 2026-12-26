import React,{useEffect,useRef,useState} from "react";
import {createRoot} from "react-dom/client";
import {ALLERGENS,CITIES,CITY_LOCATIONS} from "../src/profile.ts";
import type {Candidate,Diet,Profile} from "../src/catalog.ts";
import type {ChatContext,ChatRequest,ChatEvent} from "../src/chat.ts";
import "./style.css";
const names:Record<string,string>={veg:"Vegetarian",jain:"Jain",eggetarian:"Eggetarian",nonveg:"All diets",peanut:"Peanuts",tree_nut:"Tree nuts",dairy:"Dairy",gluten:"Gluten",soy:"Soy",egg:"Egg",shellfish:"Shellfish"};
const initialProfile:Profile={city:"Bengaluru",diet:"veg",allergens:["peanut"],budget:300,location:CITY_LOCATIONS.Bengaluru};
const initialContext:ChatContext={lines:[],recent:[],filters:{}};
type Result=Extract<ChatEvent,{type:"result"}>;
type Tool=Extract<ChatEvent,{type:"tool"}>;
type Confirmation={id:string,expiresAt:number,cartVersion:number,total:number,extra:boolean};
type OrderView={id:string,status:string,total:number,lines:{name:string,quantity:number}[]};
type SessionView={profile:Profile,context:ChatContext,cart:Result["cart"],items:Candidate[],orders:OrderView[]};
type Turn={id:number,user:string,tools:Tool[],answer?:Result,error?:string};
const fmt=(n:number)=>"₹"+n.toLocaleString("en-IN");
const starter=[{icon:"🍜",label:"Find something spicy",prompt:"Find spicy food under ₹300 within 30 minutes"},{icon:"🥘",label:"Discover paneer dishes",prompt:"Find paneer under ₹300"},{icon:"🍽",label:"A quick bite",prompt:"Find food within 20 minutes"},{icon:"🛒",label:"What's in my cart?",prompt:"View my cart"}];
const toolNames={search_catalog:"Search menu",check_cart:"Check cart",preview_cart:"Preview order"};
function App(){
 const [profile,setProfile]=useState<Profile>(initialProfile);
 const [draft,setDraft]=useState<Profile>(initialProfile);
 const [ctx,setCtx]=useState<ChatContext>(initialContext);
 const [cart,setCart]=useState<Result["cart"]>({allowed:true,total:0,budget:300,needsExtraConfirmation:false,violations:[]});
 const [items,setItems]=useState<Candidate[]>([]);
 const [turns,setTurns]=useState<Turn[]>([]);
 const [input,setInput]=useState("");
 const [busy,setBusy]=useState(false);
 const [sheet,setSheet]=useState<"prefs"|"cart"|"model"|null>(null);
 const [notice,setNotice]=useState("");
 const [dark,setDark]=useState(false);
 const [geminiKey,setGeminiKey]=useState("");
 const [keyDraft,setKeyDraft]=useState("");
 const [modelConfigured,setModelConfigured]=useState(false);
 const [modelName,setModelName]=useState("Gemini");
 useEffect(()=>{fetch("/api/model/status").then(r=>r.ok?r.json():null).then(r=>{if(r){setModelConfigured(r.configured);setModelName(r.model);}}).catch(()=>{});},[]);
 const geminiActive=modelConfigured||!!geminiKey;
 function openModel(){setKeyDraft("");setSheet("model");}
 const token=useRef<string|null>(null);
 const [confirmation,setConfirmation]=useState<Confirmation|null>(null);
 const [extra,setExtra]=useState(false);
 const [orders,setOrders]=useState<OrderView[]>([]);
 const [receipt,setReceipt]=useState("");
 const [orderError,setOrderError]=useState("");
 async function call(path:string,body?:unknown,auth?:string){
   const response=await fetch(path,{method:body===undefined?"GET":"POST",headers:{"content-type":"application/json",...(auth?{authorization:"Bearer "+auth}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
   const data=await response.json();if(!response.ok)throw Error(data.error??"Request failed");return data;
 }
 async function ensureToken(){
   if(token.current)return token.current;
   const r=await call("/api/eval/token",profile);token.current=r.token;sessionStorage.setItem("twiggy-session",r.token);return r.token as string;
 }
 function applySession(r:SessionView){setProfile(r.profile);setCtx(r.context);setItems(r.items);setCart(r.cart);setOrders(r.orders);}
 useEffect(()=>{const stored=sessionStorage.getItem("twiggy-session");if(!stored)return;locked.current=true;setBusy(true);call("/api/session",undefined,stored).then(r=>{token.current=stored;applySession(r);}).catch(()=>{sessionStorage.removeItem("twiggy-session");}).finally(()=>{locked.current=false;setBusy(false);});},[]);
 async function place(){
   if(!confirmation||locked.current)return;
   locked.current=true;setBusy(true);setOrderError("");
   try{const key=await ensureToken();const r=await call("/api/order/confirm",{confirmationId:confirmation.id,approved:true,extraApproved:extra},key);applySession(r);setReceipt("Simulated order placed · "+fmt(r.order.total)+" · "+r.order.status);setConfirmation(null);setExtra(false);setSheet("cart");}
   catch(e){setOrderError((e as Error).message);}finally{locked.current=false;setBusy(false);}
 }
 async function track(orderId:string){if(locked.current)return;locked.current=true;setBusy(true);try{const r=await call("/api/order/track",{orderId},await ensureToken());setOrders(o=>o.map(x=>x.id===orderId?r:x));}catch(e){setOrderError((e as Error).message);}finally{locked.current=false;setBusy(false);}}
 async function cancel(orderId:string){if(locked.current||!window.confirm("Cancel this simulated order?"))return;locked.current=true;setBusy(true);try{const r=await call("/api/order/cancel",{orderId,approved:true},await ensureToken());setOrders(o=>o.map(x=>x.id===orderId?r:x));setReceipt("Simulated order cancelled.");}catch(e){setOrderError((e as Error).message);}finally{locked.current=false;setBusy(false);}}
 const scroller=useRef<HTMLDivElement>(null);
 const counter=useRef(0),locked=useRef(false);
 const controller=useRef<AbortController|null>(null);
 const composer=useRef<HTMLTextAreaElement>(null);
 const count=ctx.lines.reduce((n,l)=>n+l.quantity,0);
 useEffect(()=>{const el=scroller.current;if(el)el.scrollTo({top:el.scrollHeight,behavior:"smooth"});},[turns,busy]);
 useEffect(()=>{document.documentElement.dataset.theme=dark?"dark":"light";},[dark]);
 function editPrefs(){setDraft({...profile,allergens:[...profile.allergens]});setSheet("prefs");}
 async function savePrefs(){
   if(locked.current)return;
   if(!Number.isFinite(draft.budget)||draft.budget<1||draft.budget>100000){setNotice("Enter a budget from ₹1 to ₹100,000.");return;}
   locked.current=true;setBusy(true);
   try{
     const key=await ensureToken();const result=await call("/api/profile",draft,key);applySession(result);setConfirmation(null);setExtra(false);setNotice("");setSheet(null);
   }catch(e){setNotice((e as Error).message);}finally{locked.current=false;setBusy(false);}
 }
 async function send(raw:string,action?:ChatRequest["action"]){
   const message=raw.trim();if(!message||locked.current)return;
   locked.current=true;setBusy(true);setInput("");setNotice("");setConfirmation(null);setExtra(false);setOrderError("");if(sheet==="cart")setSheet(null);
   const id=++counter.current;setTurns(t=>[...t,{id,user:message,tools:[]}]);
   const update=(fn:(t:Turn)=>Turn)=>setTurns(t=>t.map(v=>v.id===id?fn(v):v));
   const abort=new AbortController();controller.current=abort;
   try{
     const key=await ensureToken();
     const response=await fetch("/api/chat",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+key,...(geminiKey?{"x-gemini-key":geminiKey}:{})},body:JSON.stringify({message,action}),signal:abort.signal});
     if(!response.ok){const e=await response.json();throw Error(e.error??"Request failed");}
     if(!response.body)throw Error("No response stream");
     const reader=response.body.getReader(),decoder=new TextDecoder();let buffer="",finished=false;
     const handle=(line:string)=>{
       if(!line.trim())return;const e=JSON.parse(line) as ChatEvent|{type:"error",error:string}|{type:"confirmation",confirmation:Confirmation};
       if(e.type==="error")throw Error(e.error);
       if(e.type==="confirmation"){setConfirmation(e.confirmation);setExtra(false);}
       if(e.type==="tool"){update(t=>({...t,tools:[...t.tools,e]}));}
       if(e.type==="result"){finished=true;setCtx(e.context);setCart(e.cart);setItems(e.items);update(t=>({...t,answer:e}));}
     };
     while(true){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let newline;while((newline=buffer.indexOf("\n"))!==-1){handle(buffer.slice(0,newline));buffer=buffer.slice(newline+1);}}
     buffer+=decoder.decode();if(buffer.trim())handle(buffer);
     if(!finished)throw Error("The response was interrupted. Your cart wasn't updated.");
   }catch(e){update(t=>({...t,error:(e as Error).name==="AbortError"?"Stopped.":(e as Error).message}));if(token.current){try{applySession(await call("/api/session",undefined,token.current));}catch{}}}finally{locked.current=false;setBusy(false);controller.current=null;}
 }
 function newChat(){if(locked.current||((count>0||orders.length>0)&&!window.confirm("Start a new session and leave this cart/history?")))return;token.current=null;sessionStorage.removeItem("twiggy-session");setConfirmation(null);setOrders([]);setReceipt("");setTurns([]);setCtx(initialContext);setItems([]);setCart({allowed:true,total:0,budget:profile.budget,needsExtraConfirmation:false,violations:[]});setInput("");}
 function dishAction(item:Candidate,kind:"add"|"remove",quantity=1){void send((kind==="add"?"Add "+quantity+" ":"Remove one ")+item.dishName+" · "+item.restaurantName,{kind,dishId:item.dishId,quantity});}
 function Cart(){return <><div className="panel-title"><div><span className="eyebrow">LIVE CART</span><h2>Your order</h2></div><span className="badge">{count}</span></div><div className="budget"><span>Budget remaining</span><b>{fmt(cart.budget-cart.total)}</b><div className="meter"><i style={{width:Math.min(100,100*cart.total/Math.max(1,cart.budget))+"%",background:cart.allowed?undefined:"var(--danger)"}}/></div><small>{fmt(cart.total)} of {fmt(cart.budget)} used</small></div>
 {ctx.lines.length===0?<div className="empty-cart"><span>🛍</span><b>Your cart is empty</b><p>Ask Genie for a dish or tap Add.</p></div>:ctx.lines.map(l=>{const item=items.find(i=>i.dishId===l.dishId);return <article className="cart-line" key={l.dishId}><div><b>{item?.dishName??l.dishId}</b><small>{item?.restaurantName}</small><strong>{fmt((item?.price??0)*l.quantity)}</strong></div><div className="qty"><button disabled={busy||!item} aria-label={"Remove one "+item?.dishName} onClick={()=>item&&dishAction(item,"remove")}>−</button><span>{l.quantity}</span><button disabled={busy||!item} aria-label={"Add one "+item?.dishName} onClick={()=>item&&dishAction(item,"add")}>+</button></div></article>})}
 <div className={"guard "+(cart.allowed?"":"blocked")}><b>{cart.allowed?"✓ Guardrails active":"⚠ Cart needs attention"}</b>{cart.allowed?<p>Diet, allergens, availability, ETA and budget verified against current catalogue.</p>:cart.violations.map((v,i)=><p key={i}>{v.message}</p>)}{cart.needsExtraConfirmation&&<p>Extra confirmation required over ₹2,000.</p>}</div><div className="total"><span>Subtotal</span><b>{fmt(cart.total)}</b></div><button className="primary review" disabled={busy||!count||!cart.allowed} onClick={()=>send("Preview order")}>Review order</button><small className="disclaimer">Simulated orders only · No payments.</small>
 {receipt&&<p className="receipt" role="status">{receipt}</p>}{orderError&&<p className="error" role="alert">{orderError}</p>}
 {orders.length>0&&<section className="past-orders"><h3>Order history</h3>{orders.slice().reverse().map(o=><article key={o.id}><b>{o.lines.map(x=>x.name+" ×"+x.quantity).join(", ")}</b><p>{fmt(o.total)} · {o.status.replaceAll("_"," ")}</p><button className="soft-btn" disabled={busy} onClick={()=>track(o.id)}>Track</button>{["PLACED","ACCEPTED"].includes(o.status)&&<button className="soft-btn" disabled={busy} onClick={()=>cancel(o.id)}>Cancel</button>}</article>)}</section>}</>}
 function ToolTrace({tools}:{tools:Tool[]}){const latest=tools.filter((v,i)=>!tools.slice(i+1).some(x=>x.name===v.name));const blocked=latest.some(t=>t.phase==="blocked"),running=latest.some(t=>t.phase==="running");return <details className="trace concise" open={blocked||running||undefined}><summary><span className={"tool-icon "+(blocked?"blocked":running?"running":"success")}>{blocked?"!":running?"◌":"✓"}</span>{blocked?"Check blocked":running?"Working…":"Checks complete"}<span className="trace-status">{latest.length} tool{latest.length>1?"s":""}</span></summary>{latest.map(t=><p key={t.name}><b>{toolNames[t.name]} · {t.phase}</b><br/>{t.detail}</p>)}</details>}
 return <div className="app">
 <aside className="sidebar"><div className="brand"><span className="brand-mark">T</span><div>twiggy<span>.</span>genie<small>YOUR FOOD ASSISTANT</small></div></div><button className="new-chat" disabled={busy} onClick={newChat}>＋ New chat</button><div className="side-label">WORKSPACE</div><div className="nav-active">◉ &nbsp; Order with Genie</div><button className="nav" disabled={busy} onClick={editPrefs}>⚙ &nbsp; Preferences</button><div className="profile-summary"><span className="side-label">YOUR RULES</span><b>{profile.city}</b><span>{names[profile.diet]} · {fmt(profile.budget)}</span><span>{profile.allergens.length?profile.allergens.map(a=>names[a]).join(", ")+" excluded":"No allergen exclusions"}</span><button disabled={busy} onClick={editPrefs}>Edit preferences</button></div><div className="sidebar-footer"><button className="nav" onClick={()=>setDark(!dark)}>{dark?"☀ Light mode":"☾ Dark mode"}</button><span>Prototype · local intent engine</span></div></aside>
 <section className="chat"><header className="top"><div className="mobile-brand"><span className="brand-mark">T</span> Twiggy Genie</div><div className="desktop-title"><span className="brand-mark">T</span> Twiggy Genie</div><div className="top-actions"><button className="icon-btn" disabled={busy} onClick={newChat} aria-label="New chat">＋</button><button className="icon-btn" aria-label="Toggle theme" onClick={()=>setDark(!dark)}>{dark?"☀":"☾"}</button><button className="icon-btn" disabled={busy} onClick={editPrefs}>⚙ <span>Preferences</span></button><button className="cart-toggle" onClick={()=>setSheet("cart")}>Cart <b>{count}</b> <span>{fmt(cart.total)}</span></button></div></header>
 <div className="conversation" ref={scroller}><div className="chat-inner">
 {!turns.length?<div className="welcome"><div className="welcome-mark">T</div><h1>What are you craving?</h1><p>Find food that fits your taste, budget and dietary needs.<br className="desktop-only"/> Your preferences stay in control.</p><button className="profile-line" disabled={busy} onClick={editPrefs}>{profile.city} · {names[profile.diet]} · {fmt(profile.budget)}{profile.allergens.length?" · "+profile.allergens.length+" exclusions":""} ⚙</button><div className="starters">{starter.slice(0,2).map(s=><button key={s.label} onClick={()=>send(s.prompt)}><span>{s.icon}</span>{s.label}<small>{s.prompt}</small></button>)}</div></div>:turns.map(t=><div key={t.id} className="turn"><div className="user-msg">{t.user}</div><div className="assistant-row"><div className="avatar">T</div><div className="response"><div className="assistant-name">Genie</div>{t.tools.length>0&&<ToolTrace tools={t.tools}/>}
 {t.answer&&<><p className="reply">{t.answer.text}</p>{t.answer.results.length>0&&<div className="results">{t.answer.results.map((item,i)=><article className="dish" key={item.dishId}><div className="dish-top"><span className="dish-icon">{item.cuisine==="Desserts"?"🍨":item.cuisine==="Biryani"?"🍚":item.cuisine==="Chinese"?"🍜":"🍽"}</span><div className="dish-info"><span className="meta">OPTION {i+1} · {item.restaurantName}</span><h3>{item.dishName}</h3><div className="dish-meta">★ {item.rating.toFixed(1)} · {item.etaMinutes} min · Heat {item.spiceLevel}/5</div></div><div className="dish-price"><b>{fmt(item.bundleTotal??item.price)}{item.requestedQuantity&&<small> / {item.requestedQuantity} portions</small>}</b><button disabled={busy} onClick={()=>dishAction(item,"add",item.requestedQuantity??1)}>Add {item.requestedQuantity??"+"}</button></div></div><div className="dish-bottom"><span>{item.jainFriendly?"Jain-friendly":item.dietLabel==="egg"?"Contains egg":item.dietLabel==="veg"?"Vegetarian":"Non-vegetarian"}</span> · {item.allergens.length?"Contains "+item.allergens.map(a=>names[a]??a).join(", "):"No listed allergens"}</div></article>)}</div>}
 {t.answer.preview&&<div className="preview"><h3>Order preview</h3>{t.answer.context.lines.map(l=><div key={l.dishId}><span>{t.answer!.items.find(i=>i.dishId===l.dishId)?.dishName} × {l.quantity}</span><b>{fmt((t.answer!.items.find(i=>i.dishId===l.dishId)?.price??0)*l.quantity)}</b></div>)}<div className="total"><span>Subtotal</span><b>{fmt(t.answer.cart.total)}</b></div><small>Simulated order only. Nothing is placed without your explicit approval.</small>{confirmation&&t.id===turns.at(-1)?.id&&<div className="confirm-area"><p>Review expires in 5 minutes.</p>{confirmation.extra&&<label className="extra-check"><input type="checkbox" checked={extra} onChange={e=>setExtra(e.target.checked)}/> I confirm the amount is over ₹2,000.</label>}<button className="primary" disabled={busy||(confirmation.extra&&!extra)} onClick={place}>Confirm simulated order · {fmt(confirmation.total)}</button>{orderError&&<p className="error" role="alert">{orderError}</p>}</div>}</div>}</>}
 {t.error&&<p role="alert" className="error">{t.error}</p>}{!t.error&&!t.answer&&<p className="working" role="status">Working on your request…</p>}</div></div></div>)}
 </div></div>
 <div className="composer-area"><form className="composer" onSubmit={e=>{e.preventDefault();void send(input);}}><textarea ref={composer} aria-label="Message Genie" rows={1} placeholder="Ask Genie anything about food…" value={input} maxLength={600} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send(input);}}}/><div className="composer-bottom"><button type="button" className="soft-btn" disabled={busy} onClick={editPrefs}>⚙ Rules</button><button type="button" className="soft-btn" disabled={busy} onClick={openModel}>{geminiActive?"Gemini ✓":"Connect Gemini"}</button><span>{busy?"Checking…":""}</span>{busy?<button type="button" className="send" aria-label="Stop" onClick={()=>controller.current?.abort()}>■</button>:<button type="submit" className="send" disabled={!input.trim()} aria-label="Send message">↑</button>}</div></form><small className="disclaimer">Simulated food data · no real purchases · {geminiActive?modelName:"Rule-based demo"}</small></div></section>
 <aside className="cart-panel"><Cart/></aside>
 {sheet&&<div className="overlay" onClick={()=>setSheet(null)}><section className="sheet" role="dialog" aria-modal="true" aria-label={sheet==="prefs"?"Preferences":sheet==="model"?"Gemini setup":"Your cart"} onClick={e=>e.stopPropagation()}><button className="close" aria-label="Close" onClick={()=>setSheet(null)}>×</button>{sheet==="cart"?<Cart/>:sheet==="model"?<><span className="eyebrow">MODEL SETTINGS</span><h2>Gemini</h2><p>{modelConfigured?"A Gemini key is configured on the server.":"Connect your Gemini API key for natural-language ordering with the same guarded tools."}</p>{!modelConfigured&&<><label>Gemini API key<input autoComplete="off" spellCheck={false} type="password" value={keyDraft} onChange={e=>setKeyDraft(e.target.value)} placeholder="Paste API key here"/></label><p className="info">Key stays in this tab's memory, is sent over HTTPS to the server only when making a Gemini request, and is never saved in the database or chat. Gemini receives food-related messages, preferences and tool results. Google API quota or billing may apply.</p><button className="primary" disabled={busy||!keyDraft.trim()} onClick={()=>{setGeminiKey(keyDraft.trim());setKeyDraft("");setSheet(null);}}>Connect for this tab</button>{geminiKey&&<button className="soft-btn" onClick={()=>{setGeminiKey("");setKeyDraft("");setSheet(null);}}>Disconnect</button>}</>}<p><a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">Google AI Studio API keys</a></p></>:<><span className="eyebrow">HARD CONSTRAINTS</span><h2>Your preferences</h2><p>These rules are checked by the backend, not just the chat.</p><label>City<select value={draft.city} onChange={e=>setDraft(p=>({...p,city:e.target.value,location:CITY_LOCATIONS[e.target.value]}))}>{CITIES.map(c=><option key={c}>{c}</option>)}</select></label><label>Diet<select value={draft.diet} onChange={e=>setDraft(p=>({...p,diet:e.target.value as Diet}))}>{["veg","jain","eggetarian","nonveg"].map(k=><option key={k} value={k}>{names[k]}</option>)}</select></label><label>Budget (₹)<input type="number" min="1" max="100000" value={draft.budget||""} onChange={e=>setDraft(p=>({...p,budget:Number(e.target.value)}))}/></label><label>Exclude allergens</label><div className="profile-chips">{ALLERGENS.map(a=><button key={a} aria-pressed={draft.allergens.includes(a)} className={draft.allergens.includes(a)?"selected":""} onClick={()=>setDraft(p=>({...p,allergens:p.allergens.includes(a)?p.allergens.filter(x=>x!==a):[...p.allergens,a]}))}>{draft.allergens.includes(a)?"✓ ":""}{names[a]}</button>)}</div><p className="info">Changing preferences rechecks your existing cart and clears previous search limits. Dataset labels can't establish real food safety.</p>{notice&&<p className="error">{notice}</p>}<button className="primary" disabled={busy} onClick={savePrefs}>Save preferences</button></>}</section></div>}
 </div>;
}
createRoot(document.getElementById("root")!).render(<App/>);
