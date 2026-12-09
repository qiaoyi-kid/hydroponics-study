import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {route} from '../src/api.mjs';
import {analyze,conditions,fSurvival} from '../src/statistics.mjs';

function fixture() {
  const db=new DatabaseSync(':memory:');
  for(const name of ['0000_participants.sql','0001_position.sql'])db.exec(readFileSync(new URL('../drizzle/'+name,import.meta.url),'utf8').replace(/^\uFEFF/,''));
  const DB={prepare(sql){return {bind(...args){return {async all(){return {results:db.prepare(sql).all(...args)}}}}}}};
  let time=1000000;
  const env={DB,ALLOWED_ORIGINS:'https://qiaoyi-kid.github.io',ADMIN_KEY:'test-administrator-key',DURATIONS:Object.fromEntries(conditions.map(c=>[c,50]))};
  const call=async(path,body,cookie='',extraHeaders={})=>{
    const request=new Request('http://study.test/api/'+path,{method:body===undefined?'GET':'POST',headers:{cookie,...extraHeaders},body:body===undefined?undefined:JSON.stringify(body)});
    const response=await route(request,env,async()=>new Response('audio'),()=>time);
    return {response,data:response.headers.get('content-type')?.includes('application/json')?await response.json():null,cookie:response.headers.get('set-cookie')?.split(';')[0]};
  };
  return {db,call,advance:ms=>time+=ms};
}
const scores={agreement:7,intelligence:6,knowledge:8,objectivity:5,speed:4,complexity:3,familiarity:2,issue:'none'};

test('Concurrent allocations are balanced, IDs unique, and all records survive',async()=>{
  const {call,db}=fixture();
  const results=await Promise.all(Array.from({length:60},(_,i)=>call('assign',{id:'P'+i,consent:true})));
  assert.ok(results.every(r=>r.response.status===200));
  const counts=db.prepare('SELECT COUNT(*) AS n FROM participants GROUP BY condition').all();
  assert.equal(counts.length,6);assert.ok(counts.every(r=>r.n===10));
  assert.equal((await call('assign',{id:'p1',consent:true})).response.status,409);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM participants').get().n,60);
  assert.equal((await call('admin/results')).response.status,401);
});

test('Playback completion, retries, resume state, validation and protected export',async()=>{
  const {call,db,advance}=fixture();
  const {cookie}=await call('assign',{id:'P01',consent:true});
  assert.equal((await call('submit',scores,cookie)).response.status,409);
  await call('start',{},cookie);
  assert.equal((await call('end',{},cookie)).response.status,409);
  await call('event',{type:'checkpoint',position:25},cookie);
  assert.equal((await call('state',undefined,cookie)).data.position,25);
  advance(50000);await call('end',{},cookie);
  assert.equal((await call('submit',{...scores,agreement:11},cookie)).response.status,400);
  assert.equal((await call('submit',scores,cookie)).response.status,200);
  assert.equal((await call('submit',{...scores,agreement:1},cookie)).response.status,200);
  assert.equal(JSON.parse(db.prepare('SELECT answers FROM participants').get().answers).agreement,7);
  assert.equal((await call('state',undefined,cookie)).data.status,'submitted');
  const login=await call('admin/login',{key:'test-administrator-key'});
  assert.equal((await call('admin/results',undefined,login.cookie)).data.submitted,1);
  assert.equal((await call('admin/export',undefined,login.cookie)).response.status,200);
});

test('Exit prevents later submission and does not enter analysis',async()=>{
  const {call}=fixture();const {cookie}=await call('assign',{id:'P01',consent:true});
  await call('exit',{},cookie);
  assert.equal((await call('start',{},cookie)).response.status,409);
  assert.equal((await call('submit',scores,cookie)).response.status,409);
});

test('Statistics handle empty data, insufficient samples and constant outcomes',()=>{
  assert.equal(analyze([]).outcomes[0].tests.length,0);
  const rows=conditions.flatMap(condition=>Array.from({length:2},()=>({condition,submitted_at:1,answers:scores})));
  const result=analyze(rows);
  assert.equal(result.outcomes[0].tests[0].f,null);
  assert.equal(result.manova,null);
  assert.ok(Math.abs(fSurvival(4,2,84)-0.021909)<.00001);
});

export const oracleRows=conditions.flatMap((condition,c)=>Array.from({length:c+5},(_,i)=>({
  condition,submitted_at:1,answers:{
    agreement:1+((i*3+c*2)%10),intelligence:1+((i*7+c*3)%10),
    knowledge:1+((i*i+c*4)%10),objectivity:1+((i*5+i*i+c)%10),issue:'none'
  }
})));
test('All factorial effects remain finite with unequal cell sizes',()=>{
  const result=analyze(oracleRows);
  assert.ok(result.outcomes.every(o=>o.tests.every(t=>Number.isFinite(t.f)&&t.p>=0&&t.p<=1)));
});

test('GitHub Pages requests use bearer sessions, reject other origins, and retry assignment safely', async () => {
  const {call,db} = fixture();
  const origin = 'https://qiaoyi-kid.github.io';
  const token = crypto.randomUUID() + crypto.randomUUID();
  const headers = {origin, authorization: 'Bearer ' + token};
  const assigned = await call('assign', {id:'GITHUB01',consent:true}, '', headers);
  assert.equal(assigned.response.status, 200);
  assert.equal(assigned.response.headers.get('access-control-allow-origin'), origin);
  assert.equal(assigned.response.headers.get('set-cookie'), null);
  assert.equal((await call('state', undefined, '', headers)).data.id, 'GITHUB01');
  assert.equal((await call('assign', {id:'GITHUB01',consent:true}, '', headers)).response.status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM participants').get().n, 1);
  assert.equal((await call('state', undefined, 'study_session=' + token, {origin})).data.status, 'new');
  assert.equal((await call('admin/results', undefined, '', headers)).response.status, 403);
  assert.equal((await call('state', undefined, '', {origin:'https://untrusted.example'})).response.status, 403);
});

test('Client keeps a secure session when private browsing blocks storage or randomUUID is unavailable', async () => {
  const keys = ['location', 'sessionStorage', 'STUDY_CONFIG', 'fetch', 'crypto'];
  const saved = Object.fromEntries(keys.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const nativeCrypto = globalThis.crypto;
  const calls = [];
  try {
    Object.defineProperty(globalThis, 'location', {configurable: true, value: {
      origin: 'https://qiaoyi-kid.github.io', pathname: '/hydroponics-study/'
    }});
    Object.defineProperty(globalThis, 'sessionStorage', {configurable: true, value: {
      getItem() { throw new Error('Storage denied'); },
      setItem() { throw new Error('Storage denied'); }
    }});
    Object.defineProperty(globalThis, 'STUDY_CONFIG', {configurable: true, value: {apiBase: 'https://study.example.edu.cn'}});
    Object.defineProperty(globalThis, 'crypto', {configurable: true, value: {
      getRandomValues: nativeCrypto.getRandomValues.bind(nativeCrypto)
    }});
    Object.defineProperty(globalThis, 'fetch', {configurable: true, value: async (url, options) => {
      calls.push({url, options});
      return new Response('{}');
    }});
    const client = await import('../public/client-api.js?storage-compatibility');
    await client.apiFetch('state');
    assert.equal(calls[0].options.headers.has('content-type'), false);
    assert.equal(calls[0].options.headers.has('authorization'), false);
    await client.apiFetch('assign', {method: 'POST'});
    await client.apiFetch('state');
    const token = calls[1].options.headers.get('authorization');
    assert.match(token, /^Bearer [0-9a-f-]{72}$/);
    assert.equal(calls[2].options.headers.get('authorization'), token);
  } finally {
    for (const key of keys) {
      if (saved[key]) Object.defineProperty(globalThis, key, saved[key]);
      else delete globalThis[key];
    }
  }
});
