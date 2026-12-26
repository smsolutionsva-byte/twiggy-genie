import test from "node:test";
import assert from "node:assert/strict";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StreamableHTTPClientTransport} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {createServer} from "node:http";
import {handleMcp} from "../src/mcp.ts";
import {geminiChat} from "../src/gemini.ts";
import {invokeTool,specs} from "../src/tools.ts";
import {issueToken,commerce} from "../src/commerce.ts";
import {SqliteStore} from "../src/sqlite-store.ts";
const profile={city:"Bengaluru",diet:"veg",allergens:["peanut"],budget:300};
const db=()=>new SqliteStore(":memory:");
const auth=async(s:SqliteStore,p=profile)=>"Bearer "+(await issueToken(s,p)).token;
test("all eight named tools are present",()=>{assert.deepEqual(specs.map(t=>t.name),["search_restaurants","get_menu","add_to_cart","view_cart","preview_order","place_order","track_order","cancel_order"]);});
test("tool chain shares state, preserves constraints and requires preview",async()=>{
 const s=db(),a=await auth(s);
 const list:any=await invokeTool(s,a,"search_restaurants",{max_price:300,max_eta:30,min_spice:4});assert.ok(list.dishes.length);
 const menu:any=await invokeTool(s,a,"get_menu",{restaurant_id:list.dishes[0].restaurantId});assert.ok(menu.dishes.length);
 const blocked:any=await invokeTool(s,a,"add_to_cart",{dish_id:"D0002",quantity:1});assert.equal(blocked.ok,false);
 const added:any=await invokeTool(s,a,"add_to_cart",{dish_id:menu.dishes[0].dishId,quantity:1});assert.equal(added.ok,true);
 const viewed:any=await invokeTool(s,a,"view_cart",{});assert.equal(viewed.context.lines.length,1);
 await assert.rejects(invokeTool(s,a,"place_order",{confirmation_id:"fake"}),/Preview expired/);
 const preview:any=await invokeTool(s,a,"preview_order",{});
 const placed:any=await invokeTool(s,a,"place_order",{confirmation_id:preview.confirmation_id});assert.ok(placed.order.id);
 const tracked:any=await invokeTool(s,a,"track_order",{order_id:placed.order.id});assert.equal(tracked.status,"PLACED");
 const cancelled:any=await invokeTool(s,a,"cancel_order",{order_id:placed.order.id});assert.equal(cancelled.status,"CANCELLED");
 s.close();
});
test("real MCP SDK client over localhost HTTP discovers and invokes tools",async()=>{
 const s=db(),a=await auth(s);
 const server=createServer(async(req,res)=>{
  try{
   let raw="";for await(const chunk of req)raw+=chunk;
   const headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(typeof v==="string")headers.set(k,v);
   const r=await handleMcp(new Request("http://"+req.headers.host+req.url,{method:req.method,headers,...(req.method==="POST"?{body:raw}:{})}),s);
   res.writeHead(r.status,Object.fromEntries(r.headers.entries()));res.end(Buffer.from(await r.arrayBuffer()));
  }catch(e){res.writeHead(500);res.end(String(e));}
 });
 await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));const address=server.address() as {port:number};const endpoint=new URL("http://127.0.0.1:"+address.port+"/mcp");
 const client=new Client({name:"test-client",version:"1.0"});
 try{
  const bad=await fetch(endpoint,{method:"POST",headers:{"content-type":"application/json","accept":"application/json, text/event-stream"},body:"{}"});assert.equal(bad.status,401);
  const transport=new StreamableHTTPClientTransport(endpoint,{requestInit:{headers:{authorization:a}}});await client.connect(transport);
  const tools=await client.listTools();assert.deepEqual(tools.tools.map(t=>t.name),specs.map(t=>t.name));
  const result:any=await client.callTool({name:"search_restaurants",arguments:{query:"paneer",max_price:300}});
  assert.equal(result.isError,false);assert.ok(result.structuredContent.dishes.length>0);
 }finally{await client.close();server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));s.close();}
});
test("Gemini fake response tool loop preserves thought signatures and uses real catalogue",async()=>{
 const s=db(),a=await auth(s);let call=0;
 const fetcher=(async(url,options)=>{
   assert.equal(new URL(String(url)).hostname,"generativelanguage.googleapis.com");assert.equal(new Headers(options?.headers).get("x-goog-api-key"),"test-key");
   const body=JSON.parse(String(options?.body));assert.ok(!JSON.stringify(body).includes("test-key"));
   assert.ok(!body.tools[0].functionDeclarations.some((t:any)=>t.name==="place_order"));
   if(call++===0)return Response.json({candidates:[{content:{role:"model",parts:[{functionCall:{name:"search_restaurants",args:{max_price:300,max_eta:30,min_spice:4}},thoughtSignature:"opaque-example"}]}}]});
   assert.equal(body.contents[1].parts[0].thoughtSignature,"opaque-example");
   assert.ok(body.contents[2].parts[0].functionResponse.response.dishes.length>0);
   return Response.json({candidates:[{content:{role:"model",parts:[{text:"Here are spicy options."}]}}]});
 }) as typeof fetch;
 const result=await geminiChat(s,a,"Show spicy food",{key:"test-key",fetcher});const final=result.events?.at(-1) as any;assert.equal(final.type,"result");assert.ok(final.results.length>0);assert.equal(call,2);s.close();
});
test("model hallucinated placement or suggestion-only add is blocked",async()=>{
 const s=db(),a=await auth(s);let calls=0;
 const fetcher=(async()=>calls++===0?Response.json({candidates:[{content:{role:"model",parts:[{functionCall:{name:"place_order",args:{confirmation_id:"fake"} }},{functionCall:{name:"add_to_cart",args:{dish_id:"D0001",quantity:1}}}]}}]}):Response.json({candidates:[{content:{role:"model",parts:[{text:"No change made."}]}}]})) as typeof fetch;
 const result=await geminiChat(s,a,"Suggest dinner",{key:"test-key",fetcher});assert.equal(result.events?.filter(e=>e.type==="tool"&&e.phase==="blocked").length,2);const current:any=(await commerce(s,"/api/session","GET",a,{})).json;assert.equal(current.context.lines.length,0);assert.equal(current.orders.length,0);s.close();
});

test("Gemini accepts new dotted authorization keys without accepting unsafe header input",async()=>{
 const s=db(),a=await auth(s);let sent=0;
 const synthetic="AQ.synthetic_test-key";
 const fetcher=(async(_url,options)=>{sent++;assert.equal(new Headers(options?.headers).get("x-goog-api-key"),synthetic);return Response.json({candidates:[{content:{role:"model",parts:[{text:"Test reply."}]}}]});}) as typeof fetch;
 try{
   await geminiChat(s,a,"Suggest dinner",{key:synthetic,fetcher});
   for(const key of ["","invalid key","invalid\r\nheader","invalid/key","a".repeat(257)])await assert.rejects(geminiChat(s,a,"Suggest dinner",{key,fetcher}),/missing or malformed/);
   assert.equal(sent,1);
 }finally{s.close();}
});

test("diet and allergen descriptors use existing profile rather than literal cuisine",async()=>{
 const s=db();try{
  const a=await auth(s,{city:"Mumbai",diet:"jain",allergens:["gluten"],budget:500});
  for(const args of [{query:"Jain gluten-free"},{cuisine:"Jain"},{query:"light Jain lunch"}]){
    const list:any=await invokeTool(s,a,"search_restaurants",args);
    assert.ok(list.matchCount>0);
    assert.ok(list.dishes.every((d:any)=>d.jainFriendly&&d.dietLabel==="veg"&&!d.allergens.includes("gluten")));
  }
  const specific:any=await invokeTool(s,a,"search_restaurants",{query:"Jain nonexistent-dish"});
  assert.equal(specific.matchCount,0,"specific dish must not broaden");
  const b=await auth(s,{city:"Mumbai",diet:"nonveg",allergens:[],budget:500});
  const other:any=await invokeTool(s,b,"search_restaurants",{query:"Jain gluten-free"});
  assert.equal(other.matchCount,0,"unconfigured constraints must not be stripped");
 }finally{s.close();}
});
test("tool prices multiple portions under a total budget with verifiable totals",async()=>{
 const s=db();try{
  const a=await auth(s,{city:"Mumbai",diet:"nonveg",allergens:[],budget:500});
  const list:any=await invokeTool(s,a,"search_restaurants",{query:"chicken biryani",quantity:2});
  assert.ok(list.matchCount>0);
  assert.ok(list.dishes.every((x:any)=>x.price*2<=500&&x.bundleTotal===x.price*2&&x.requestedQuantity===2));
  await assert.rejects(invokeTool(s,a,"search_restaurants",{quantity:0}),/Invalid quantity/);
  const next:any=await invokeTool(s,a,"search_restaurants",{query:"chicken biryani"});
  assert.ok(next.dishes.some((x:any)=>x.price>250),"a new single-portion search is not stuck with the previous quantity");
 }finally{s.close();}
});
const modelTool=(name:string,args:unknown)=>Response.json({candidates:[{content:{role:"model",parts:[{functionCall:{name,args}}]}}]});
const modelText=(text:string)=>Response.json({candidates:[{content:{role:"model",parts:[{text}]}}]});
test("quantity request survives a model omitting quantity",async()=>{
 const s=db();try{
  const a=await auth(s,{city:"Mumbai",diet:"nonveg",allergens:[],budget:500});
  let calls=0;
  const fetcher=(async()=>calls++===0?modelTool("search_restaurants",{query:"chicken biryani"}):modelText("I found options.")) as typeof fetch;
  const r=await geminiChat(s,a,"chicken biryani for two",{key:"test-key",fetcher});
  const result:any=r.events?.find(e=>e.type==="result");assert.ok(result.results.length);assert.ok(result.results.every((x:any)=>x.bundleTotal===x.price*2&&x.bundleTotal<=500));assert.match(result.text,/2 portions.*₹500/);
 }finally{s.close();}
});
test("unavailable multi-portion dish reports quantity and budget without repeated searches",async()=>{
 const s=db();try{
  const a=await auth(s,{city:"Pune",diet:"veg",allergens:[],budget:400});let calls=0;
  const fetcher=(async()=>{calls++;return modelTool("search_restaurants",{query:"paneer biryani"});}) as typeof fetch;
  const r=await geminiChat(s,a,"order 10 paneer biryanis for the office",{key:"test-key",fetcher});
  const result:any=r.events?.find(e=>e.type==="result");assert.match(result.text,/10 portions.*₹400.*budget/);assert.equal(result.results.length,0);assert.equal(result.cart.total,0);assert.equal(calls,1);
 }finally{s.close();}
});
test("vague food or quantity requests clarify without an unnecessary model call or cart edit",async()=>{
 const s=db();try{
  const a=await auth(s);const fetcher=(async()=>{throw Error("Should not call provider");}) as typeof fetch;
  for(const message of ["something nice","recommend something tasty","make it two"]){
    const r=await geminiChat(s,a,message,{key:"test-key",fetcher});const result:any=r.events?.find(e=>e.type==="result");
    assert.match(result.text,/\?/);assert.equal(result.results.length,0);assert.equal(result.cart.total,0);
  }
 }finally{s.close();}
});
test("explicit card action adds full displayed quantity and revalidates total",async()=>{
 const s=db();try{
  const a=await auth(s,{city:"Mumbai",diet:"nonveg",allergens:[],budget:500});
  const list:any=await invokeTool(s,a,"search_restaurants",{query:"chicken biryani",quantity:2});
  const dish=list.dishes[0];
  const r=await commerce(s,"/api/chat","POST",a,{message:"Add 2 "+dish.dishName,action:{kind:"add",dishId:dish.dishId,quantity:2}});
  const result:any=r.events?.find(x=>x.type==="result");
  assert.equal(result.cart.total,dish.price*2);assert.equal(result.context.lines[0].quantity,2);
 }finally{s.close();}
});
test("model cannot reduce explicit requested quantity or mutate a negated order",async()=>{
 const s=db();try{
  const a=await auth(s);const list:any=await invokeTool(s,a,"search_restaurants",{query:"paneer"});assert.ok(list.dishes.length);
  const id=list.dishes[0].dishId;
  for(const message of ["order 10 paneer dishes","do not add paneer"]){
    let call=0;const fetcher=(async()=>call++===0?modelTool("add_to_cart",{dish_id:id,quantity:1}):modelText("No change.")) as typeof fetch;
    const r=await geminiChat(s,a,message,{key:"test-key",fetcher});
    assert.ok(r.events?.some(e=>e.type==="tool"&&e.phase==="blocked"));assert.equal((r.events?.find(e=>e.type==="result") as any).cart.total,0);
  }
 }finally{s.close();}
});
