import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,existsSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {randomBytes} from 'node:crypto';
import {route} from './src/api.mjs';

const root=import.meta.dirname;
const dbPath=process.env.STUDY_DATABASE||resolve(root,'study.sqlite3');
const database=new DatabaseSync(dbPath);
database.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY)');
for(const file of ['0000_participants.sql','0001_position.sql']) {
  if(!database.prepare('SELECT name FROM migrations WHERE name=?').get(file)) {
    database.exec('BEGIN IMMEDIATE');
    try {
      database.exec(readFileSync(resolve(root,'drizzle',file),'utf8').replace(/^\uFEFF/,''));
      database.prepare('INSERT INTO migrations VALUES (?)').run(file);
      database.exec('COMMIT');
    } catch(error) { database.exec('ROLLBACK'); throw error; }
  }
}
const DB={prepare(sql) {return {bind(...args){return {async all(){return {results:database.prepare(sql).all(...args)}}}}}}};
mkdirSync(resolve(root,'.local'),{recursive:true});
const keyFile=resolve(root,'.local/admin-key.txt');
if(!existsSync(keyFile)) writeFileSync(keyFile,randomBytes(24).toString('base64url'));
const ADMIN_KEY=process.env.STUDY_ADMIN_KEY||readFileSync(keyFile,'utf8').trim();
const DURATIONS=JSON.parse(readFileSync(resolve(root,'durations.json'),'utf8'));
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.webp':'image/webp','.m4a':'audio/mp4','.wav':'audio/wav'};
const asset=async path=>new Response(readFileSync(resolve(root,'public','.'+path)),{headers:{'content-type':mime[extname(path)]||'application/octet-stream','cache-control':'no-store'}});
const port=Number(process.env.PORT||8765);
const server=createServer(async(req,res)=>{
  try {
    const parts=[]; let size=0;
    for await(const chunk of req) {size+=chunk.length; if(size>8192){res.writeHead(413).end();return;}parts.push(chunk);}
    const headers=new Headers();
    for(const [key,value] of Object.entries(req.headers)) if(value) headers.set(key,Array.isArray(value)?value.join('; '):value);
    const request=new Request('http://'+req.headers.host+req.url,{method:req.method,headers,body:parts.length?Buffer.concat(parts):undefined});
    const response=await route(request,{DB,ADMIN_KEY,DURATIONS,ALLOWED_ORIGINS:process.env.ALLOWED_ORIGINS||''},asset);
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch(error) {console.error(error.message);res.writeHead(500,{'content-type':'application/json'});res.end(JSON.stringify({error:'服务暂时不可用，请稍后重试。'}));}
});
server.listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port));
