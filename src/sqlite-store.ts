import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import type {State,Store} from "./commerce.ts";
export class SqliteStore implements Store{
 private db:DatabaseSync;
 constructor(path:string){this.db=new DatabaseSync(path);this.db.exec(readFileSync(new URL("../drizzle/0000_sessions.sql",import.meta.url),"utf8"));}
 async create(hash:string,state:State,expiresAt:number){this.db.prepare("INSERT INTO commerce_sessions(token_hash,state,expires_at) VALUES(?,?,?)").run(hash,JSON.stringify(state),expiresAt);}
 async load(hash:string){const r=this.db.prepare("SELECT revision,state,expires_at FROM commerce_sessions WHERE token_hash=?").get(hash);return r?{revision:Number(r.revision),state:JSON.parse(String(r.state)) as State,expiresAt:Number(r.expires_at)}:null;}
 async save(hash:string,revision:number,state:State){return this.db.prepare("UPDATE commerce_sessions SET revision=revision+1,state=? WHERE token_hash=? AND revision=?").run(JSON.stringify(state),hash,revision).changes===1;}
 close(){this.db.close();}
}
