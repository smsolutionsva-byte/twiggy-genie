import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {handleMcp} from "./mcp.ts";
import {geminiChat} from "./gemini.ts";
import {commerce,HttpError} from "./commerce.ts";
import {SqliteStore} from "./sqlite-store.ts";
const store=new SqliteStore(process.env.TWIGGY_DB??"twiggy-local.sqlite");
const dist=fileURLToPath(new URL("../dist",import.meta.url));
const types:Record<string,string>={".html":"text/html; charset=utf-8",".js":"application/javascript",".css":"text/css",".svg":"image/svg+xml"};
const server=createServer(async(req,res)=>{
 const url=new URL(req.url??"/","http://localhost");
 const json=(status:number,data:unknown)=>{res.writeHead(status,{"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff"});res.end(JSON.stringify(data));};
 try{
  if(url.pathname==="/mcp"){
   let raw="";for await(const chunk of req){raw+=chunk;if(raw.length>65536){json(413,{error:"Request too large"});return;}}
   const h=new Headers();for(const [k,v] of Object.entries(req.headers))if(typeof v==="string")h.set(k,v);
   const request=new Request(new URL(req.url??"/","http://"+(req.headers.host??"localhost")),{method:req.method??"GET",headers:h,...(["GET","HEAD"].includes(req.method??"GET")?{}:{body:raw})});
   const response=await handleMcp(request,store);res.writeHead(response.status,Object.fromEntries(response.headers.entries()));res.end(Buffer.from(await response.arrayBuffer()));return;
  }
  if(url.pathname.startsWith("/api/")){
   let raw="";for await(const chunk of req){raw+=chunk;if(raw.length>65536){json(413,{error:"Request too large"});return;}}
   const body=raw?JSON.parse(raw):{};
   const key=process.env.GEMINI_API_KEY??(typeof req.headers["x-gemini-key"]==="string"?req.headers["x-gemini-key"]:undefined);
   if(url.pathname==="/api/model/status"){json(200,{configured:!!process.env.GEMINI_API_KEY,model:process.env.GEMINI_MODEL??"gemini-3.1-flash-lite"});return;}
   if(url.pathname==="/api/chat"&&req.method==="POST"&&key&&!body.action){
     res.writeHead(200,{"content-type":"application/x-ndjson; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});
     try{await geminiChat(store,req.headers.authorization??null,body.message,{key,model:process.env.GEMINI_MODEL,onEvent:e=>res.write(JSON.stringify(e)+"\n")});}
     catch(e){res.write(JSON.stringify({type:"error",error:e instanceof HttpError?e.message:"Gemini request failed"})+"\n");}
     res.end();return;
   }
   const result=await commerce(store,url.pathname,req.method??"GET",req.headers.authorization??null,body);
   if(result.events){res.writeHead(200,{"content-type":"application/x-ndjson; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});for(const e of result.events)res.write(JSON.stringify(e)+"\n");res.end();}
   else json(200,result.json);return;
  }
  if(req.method!=="GET"){json(404,{error:"Not found"});return;}
  const file=resolve(dist,"."+(url.pathname==="/"?"/index.html":url.pathname));
  if(!file.startsWith(dist+sep)){json(403,{error:"Forbidden"});return;}
  const data=await readFile(file),ext=file.slice(file.lastIndexOf("."));
  res.writeHead(200,{"content-type":types[ext]??"application/octet-stream","x-content-type-options":"nosniff"});res.end(data);
 }catch(e){json(e instanceof HttpError?e.status:400,{error:e instanceof HttpError?e.message:e instanceof Error?e.message:"Unable to process request"});}
});
server.listen(Number(process.env.PORT??4173),"0.0.0.0",()=>console.log("Twiggy demo running on port "+(process.env.PORT??4173)));
