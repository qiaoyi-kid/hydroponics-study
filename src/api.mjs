import { analyze, conditions, scales } from './statistics.mjs';

const json=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...headers}});
const cookieValue=(request,name)=>request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))?.slice(name.length+1)||'';
const bearerToken = request => {
  const authorization = request.headers.get('authorization') || '';
  return authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
};
const statusOf=row=>row.submitted_at?'submitted':row.exited_at?'exited':row.ended_at?'questionnaire':row.started_at?'playing':'ready';
async function digest(value) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).map(b=>b.toString(16).padStart(2,'0')).join(''); }
async function adminToken(key,time) { return time+'.'+await digest(key+':study-admin:'+time); }
async function authorized(request,env) {
  if(!env.ADMIN_KEY) return false;
  const [time]=cookieValue(request,'study_admin').split('.');
  return Number(time)>Date.now()-12*3600000 && Number(time)<=Date.now() && cookieValue(request,'study_admin')===await adminToken(env.ADMIN_KEY,time);
}
function exportCSV(rows) {
  const fields=['id','condition','assigned_at','started_at','ended_at','submitted_at','exited_at',...Object.keys(scales),'issue','duration','events','version'];
  const escape=v=>'"'+String(v??'').replaceAll('"','""')+'"';
  return '\ufeff'+[fields,...rows.map(r=>fields.map(k=>r.answers?.[k]??r[k]))].map(row=>row.map(escape).join(',')).join('\r\n');
}
export async function route(request, env, asset, now = Date.now) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const foreignOrigin = origin && origin !== url.origin;
  if (!foreignOrigin) return handleRoute(request, env, asset, now);

  const allowedOrigins = (env.ALLOWED_ORIGINS || '').split(',').map(value => value.trim());
  const participantAPI = url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/admin/');
  if (!participantAPI || !allowedOrigins.includes(origin)) {
    return json({error: '此页面来源未获授权。'}, 403);
  }
  const corsHeaders = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin'
  };
  if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: corsHeaders});
  const headers = new Headers(request.headers);
  headers.delete('cookie');
  const forwarded = new Request(request, {headers});
  const response = await handleRoute(forwarded, {...env, crossOrigin: true}, asset, now);
  const responseHeaders = new Headers(response.headers);
  responseHeaders.delete('set-cookie');
  for (const [key, value] of Object.entries(corsHeaders)) responseHeaders.set(key, value);
  return new Response(response.body, {status: response.status, headers: responseHeaders});
}

async function handleRoute(request,env,asset,now) {
  const url=new URL(request.url), path=url.pathname;
  const secure=url.protocol==='https:'?'; Secure':'';
  const cookies=(name,value,age=60*60*24*30)=>`${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}`;
  const db=env.DB;
  const query=async(sql,...args)=>(await db.prepare(sql).bind(...args).all()).results;
  const one=async(sql,...args)=>(await query(sql,...args))[0];
  let body = {};
  if(request.method==='POST') {
    if(!env.crossOrigin&&request.headers.get('origin')&&request.headers.get('origin')!==url.origin) return json({error:'请求来源有误。'},403);
    const text = await request.text();
    if(text.length > 8192) return json({error:'请求过大。'},413);
    try { body = JSON.parse(text); } catch { return json({error:'请求格式有误。'},400); }
    if(!body || Array.isArray(body) || typeof body !== 'object') return json({error:'请求格式有误。'},400);
  }
  if(path.startsWith('/api/admin/')) {
    if(path==='/api/admin/login'&&request.method==='POST') {
      if(typeof body.key!=='string'||!env.ADMIN_KEY||await digest(body.key)!==await digest(env.ADMIN_KEY)) return json({error:'研究者口令有误。'},401);
      return json({ok:true},200,{'set-cookie':cookies('study_admin',await adminToken(env.ADMIN_KEY,String(Date.now())),43200)});
    }
    if(!await authorized(request,env)) return json({error:'请先输入研究者口令。'},401);
    if(path==='/api/admin/logout'&&request.method==='POST') return json({ok:true},200,{'set-cookie':cookies('study_admin','',0)});
    const rows=(await query('SELECT * FROM participants ORDER BY assigned_at')).map(r=>({...r,answers:r.answers?JSON.parse(r.answers):null,token:undefined}));
    if(path==='/api/admin/export') return new Response(exportCSV(rows),{headers:{'content-type':'text/csv; charset=utf-8','content-disposition':'attachment; filename="study-results.csv"','cache-control':'no-store'}});
    if(path==='/api/admin/results') return json(analyze(rows,url.searchParams.get('excludeIssues')==='1'));
    if(path==='/api/admin/rows') return json(rows);
    return json({error:'页面不存在。'},404);
  }
  let row=await one('SELECT * FROM participants WHERE token=?',bearerToken(request)||cookieValue(request,'study_session'));
  const state=()=>({status:statusOf(row),id:row.id,position:row.position||0,duration:row.duration});
  if(path==='/api/state') return json(row?state():{status:'new'});
  if(path==='/api/assign'&&request.method==='POST') {
    const id=typeof body.id==='string'?body.id.trim().toUpperCase():'';
    if(!body.consent||!/^[A-Z0-9_-]{2,32}$/.test(id)) return json({error:'请输入 2–32 位字母、数字、下划线或短横线组成的被试编号。'},400);
    if(row) return row.id===id?json(state()):json({error:'此浏览器已有参与记录，请使用原编号继续。'},409);
    const proposedToken = bearerToken(request);
    const token = /^[0-9a-f-]{72}$/.test(proposedToken)
      ? proposedToken : crypto.randomUUID() + crypto.randomUUID();
    // A single atomic INSERT balances allocations, including concurrent requests.
    await query(`INSERT OR IGNORE INTO participants(id,token,condition,assigned_at)
      SELECT ?,?,c.value,?
      FROM json_each(?) AS c
      LEFT JOIN participants p ON p.condition=c.value
      GROUP BY c.value ORDER BY COUNT(p.id), RANDOM() LIMIT 1`,
      id,token,now(),JSON.stringify(conditions));
    row=await one('SELECT * FROM participants WHERE token=?',token);
    if(!row) return json({error:'此编号已有参与记录。请核对编号，或联系研究成员。'},409);
    return json({...state(),sessionToken:token},200,{'set-cookie':cookies('study_session',token)});
  }
  if(path==='/api/audio') {
    if(!row||row.exited_at||row.submitted_at) return json({error:'此会话无法播放录音。'},403);
    return asset('/audio/'+row.condition+'.m4a');
  }
  if(path.startsWith('/api/')) {
    if(!row) return json({error:'参与记录已失效，请重新进入。'},401);
    if(request.method!=='POST') return json({error:'请求方法有误。'},405);
    if(path==='/api/exit') {
      await query('UPDATE participants SET exited_at=COALESCE(exited_at,?) WHERE token=? AND submitted_at IS NULL',now(),row.token);
      return json({ok:true});
    }
    if(row.exited_at) return json({error:'此参与记录已退出。'},409);
    if(path==='/api/start') {
      if(row.submitted_at) return json({error:'答卷已提交。'},409);
      const duration=env.DURATIONS[row.condition];
      await query('UPDATE participants SET started_at=COALESCE(started_at,?),duration=? WHERE token=?',now(),duration,row.token);
      return json({ok:true});
    }
    if(path==='/api/event') {
      const types=['pause','resume','hidden','visible','error','reload','checkpoint','seeking'];
      if(!types.includes(body.type)) return json({error:'事件有误。'},400);
      const position=Number(body.position);
      if(!Number.isFinite(position)||position<0||position>(row.duration||1000)+1) return json({error:'播放位置有误。'},400);
      await query("UPDATE participants SET events=json_insert(events, '$[#]', json(?)),position=? WHERE token=? AND submitted_at IS NULL AND json_array_length(events)<500", JSON.stringify({type:body.type,time:now(),position}),position,row.token);
      return json({ok:true});
    }
    if(path==='/api/end') {
      if(!row.started_at||now()-row.started_at<(row.duration-2)*1000) return json({error:'请完整听完录音后继续。'},409);
      await query('UPDATE participants SET ended_at=COALESCE(ended_at,?) WHERE token=?',now(),row.token);
      return json({ok:true});
    }
    if(path==='/api/submit') {
      if(row.submitted_at) return json({ok:true});
      if(!row.ended_at) return json({error:'请先完成录音收听。'},409);
      if(Object.keys(body).length!==8||!Object.entries(scales).every(([k,n])=>Number.isInteger(body[k])&&body[k]>=1&&body[k]<=n)||!['none','silent','interrupted','other'].includes(body.issue)) return json({error:'请完成所有题目后提交。'},400);
      await query('UPDATE participants SET answers=?,submitted_at=? WHERE token=? AND submitted_at IS NULL',JSON.stringify(body),now(),row.token);
      return json({ok:true});
    }
    return json({error:'请求不存在。'},404);
  }
  if(!['GET','HEAD'].includes(request.method)) return json({error:'请求方法有误。'},405);
  const allowed=['/','/admin','/app.js','/admin.js','/client-api.js','/config.js','/style.css','/hero.webp','/test.wav'];
  if(!allowed.includes(path)) return json({error:'页面不存在。'},404);
  return asset(path==='/'?'/index.html':path==='/admin'?'/admin.html':path);
}
