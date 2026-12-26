import fs from "node:fs";
import path from "node:path";
import{rolldown}from"rolldown";
const files={};
const types={".html":"text/html; charset=utf-8",".js":"application/javascript",".css":"text/css"};
function walk(dir){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,entry.name);if(entry.isDirectory())walk(p);else if(types[path.extname(p)])files["/"+path.relative("dist",p)]={content:fs.readFileSync(p,"utf8"),type:types[path.extname(p)]};}}
walk("dist");
fs.writeFileSync(".preview-assets.json",JSON.stringify(files));
fs.mkdirSync("dist/server",{recursive:true});
const bundle=await rolldown({input:"src/worker.ts",platform:"neutral",resolve:{mainFields:["browser","module","main"]}});
await bundle.write({file:"dist/server/index.js",format:"esm"});
await bundle.close();
fs.rmSync(".preview-assets.json");
