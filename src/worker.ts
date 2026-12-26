import {handleMcp} from "./mcp.ts";
import {geminiChat} from "./gemini.ts";
import {commerce,D1Store,HttpError} from "./commerce.ts";
import type {D1} from "./commerce.ts";
import assets from "../.preview-assets.json" with {type:"json"};
const files=assets as Record<string,{content:string,type:string}>;
const response=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"no-store","x-content-type-options":"nosniff"}});
export default {async fetch(request:Request,env:{DB:D1,GEMINI_API_KEY?:string,GEMINI_MODEL?:string}):Promise<Response>{
 const path=new URL(request.url).pathname;
 try{
  if(path==="/mcp"){if(!env?.DB)return response({error:"Session database unavailable"},503);return handleMcp(request,new D1Store(env.DB));}
  if(path==="/api/model/status")return response({configured:!!env?.GEMINI_API_KEY,model:env?.GEMINI_MODEL??"gemini-3.1-flash-lite"});
  if(path.startsWith("/api/")){
   const raw=await request.text();if(raw.length>65536)return response({error:"Request too large"},413);
   if(!env?.DB)return response({error:"Session database unavailable"},503);
   const body=raw?JSON.parse(raw):{},store=new D1Store(env.DB);
   const key=env.GEMINI_API_KEY??request.headers.get("x-gemini-key")??undefined;
   if(path==="/api/chat"&&request.method==="POST"&&key&&!body.action){
    const enc=new TextEncoder();
    return new Response(new ReadableStream({async start(controller){
     const emit=(e:unknown)=>controller.enqueue(enc.encode(JSON.stringify(e)+"\n"));
     try{await geminiChat(store,request.headers.get("authorization"),body.message,{key,model:env.GEMINI_MODEL,onEvent:emit});}
     catch(e){emit({type:"error",error:e instanceof HttpError?e.message:"Gemini request failed"});}
     finally{controller.close();}
    }}),{headers:{"content-type":"application/x-ndjson; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
   }
   const result=await commerce(store,path,request.method,request.headers.get("authorization"),body);
   if(result.events){
    const enc=new TextEncoder(),events=result.events;
    return new Response(new ReadableStream({start(controller){for(const event of events)controller.enqueue(enc.encode(JSON.stringify(event)+"\n"));controller.close();}}),{headers:{"content-type":"application/x-ndjson; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
   }
   return response(result.json);
  }
  const file=files[path==="/"?"/index.html":path];if(request.method!=="GET"||!file)return response({error:"Not found"},404);
  return new Response(file.content,{headers:{"content-type":file.type,"x-content-type-options":"nosniff"}});
 }catch(e){return response({error:e instanceof HttpError?e.message:e instanceof Error?e.message:"Unable to process request"},e instanceof HttpError?e.status:400);}
}};
