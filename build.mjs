import {readFileSync,writeFileSync,mkdirSync,cpSync} from 'node:fs';
import {resolve} from 'node:path';
const root=import.meta.dirname;
mkdirSync(resolve(root,'dist/server'),{recursive:true});
mkdirSync(resolve(root,'dist/.openai'),{recursive:true});
cpSync(resolve(root,'.openai/hosting.json'),resolve(root,'dist/.openai/hosting.json'));
cpSync(resolve(root,'drizzle'),resolve(root,'dist/.openai/drizzle'),{recursive:true});
let code=readFileSync(resolve(root,'src/statistics.mjs'),'utf8')+'\n'+readFileSync(resolve(root,'src/api.mjs'),'utf8').replace(/^import .*statistics.mjs';\s*/,'');
const files=['index.html','admin.html','style.css','app.js','admin.js','client-api.js','config.js','hero.webp','test.wav',...['S','C'].flatMap(c=>['slow','medium','fast'].map(s=>'audio/'+c+'-'+s+'.m4a'))];
const mime={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8',webp:'image/webp',wav:'audio/wav',m4a:'audio/mp4'};
code+='\nconst ASSETS='+JSON.stringify(Object.fromEntries(files.map(file=>['/'+file,{data:readFileSync(resolve(root,'public',file)).toString('base64'),type:mime[file.split('.').pop()]}])))+';\n';
code+='const DURATIONS='+readFileSync(resolve(root,'durations.json'),'utf8')+';\n';
code+=`export default {async fetch(request,env) {
  const asset=async path=>{
    const entry=ASSETS[path];
    if(!entry)return new Response('Not found',{status:404});
    const bytes=Uint8Array.from(atob(entry.data),c=>c.charCodeAt(0));
    return new Response(bytes,{headers:{'content-type':entry.type,'cache-control':'no-store'}});
  };
  try {return await route(request,{...env,DURATIONS},asset);}
  catch(error){console.error(error.message);return new Response(JSON.stringify({error:'服务暂时不可用，请稍后重试。'}),{status:500,headers:{'content-type':'application/json'}});}
}};`;
writeFileSync(resolve(root,'dist/server/index.js'),code);
console.log('Worker bundle ready with '+files.length+' embedded assets.');
