import {Server} from "@modelcontextprotocol/sdk/server/index.js";
import {WebStandardStreamableHTTPServerTransport} from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {ListToolsRequestSchema,CallToolRequestSchema} from "@modelcontextprotocol/sdk/types.js";
import {invokeTool,specs} from "./tools.ts";
import {session,HttpError} from "./commerce.ts";
import type {Store} from "./commerce.ts";
export async function handleMcp(request:Request,store:Store):Promise<Response>{
 const auth=request.headers.get("authorization");
 try{await session(store,auth,Date.now());}catch(e){return Response.json({error:"Valid evaluation bearer token required"},{status:401,headers:{"www-authenticate":"Bearer","cache-control":"no-store"}});}
 const origin=request.headers.get("origin");
 if(origin&&origin!==new URL(request.url).origin)return Response.json({error:"Origin not permitted"},{status:403});
 if(request.method==="GET"||request.method==="DELETE")return new Response(null,{status:405,headers:{allow:"POST"}});
 const server=new Server({name:"twiggy-genie",version:"0.3.0"},{capabilities:{tools:{}}});
 const transport=new WebStandardStreamableHTTPServerTransport({enableJsonResponse:true,maxRequestBodySize:65536});
 server.setRequestHandler(ListToolsRequestSchema,async()=>({tools:[...specs]}));
 server.setRequestHandler(CallToolRequestSchema,async req=>{
   try{const data=await invokeTool(store,auth,req.params.name,req.params.arguments);return {content:[{type:"text",text:JSON.stringify(data)}],structuredContent:data,isError:data.ok===false};}
   catch(e){const message=e instanceof HttpError?e.message:"Tool request rejected";return {content:[{type:"text",text:message}],isError:true};}
 });
 await server.connect(transport);
 try{return await transport.handleRequest(request);}finally{await server.close();}
}
