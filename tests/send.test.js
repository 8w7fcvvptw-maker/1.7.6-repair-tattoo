import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../api/send.js';
const valid = {name:'Анна',phone:'+7 (000) 000-00-00',service:'tattoo',consent:true,date:'2026-12-01',message:'Идея'};
const env = {TELEGRAM_BOT_TOKEN:'dummy-secret',TELEGRAM_CHAT_ID:'1'};
const headers = {'content-type':'application/json',host:'localhost:3000',origin:'http://localhost:3000'};
const telegram = () => ({ok:true,json:async()=>({ok:true,result:{message_id:1}})});
async function invoke(body=valid, options={}, dependencies={}) {
  let calls=0, sent;
  const fetchImpl=async(url, init)=>{calls++;sent=JSON.parse(init.body);return telegram();};
  const handler=dependencies.handler || createHandler({env,fetchImpl,...dependencies});
  const res={statusCode:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.statusCode=n;return this;},json(data){this.body=data;return this;}};
  await handler({method:'POST',headers,body,...options},res);
  return {...res,calls,sent};
}

test('valid JSON, raw JSON and Buffer deliver once with receipt',async()=>{
  for(const body of [valid,JSON.stringify(valid),Buffer.from(JSON.stringify(valid))]) {
    const r=await invoke(body);assert.equal(r.statusCode,200);assert.equal(r.calls,1);assert.equal(r.body.delivered,true);assert.match(r.body.receipt,/^\d{13}\.[a-f0-9]{64}$/);assert.match(r.sent.text,/Согласие/);
  }
});
test('method/content type/origin boundaries',async()=>{
  for(const [options,status] of [[{method:'GET'},405],[{headers:{}},415],[{headers:{...headers,'content-type':'text/plain'}},415],
    [{headers:{...headers,origin:'https://evil.example'}},403],[{headers:{...headers,origin:'null'}},403],
    [{headers:{...headers,'sec-fetch-site':'cross-site'}},403]]) {
    const r=await invoke(valid,options);assert.equal(r.statusCode,status);assert.equal(r.calls,0);
  }
});
test('malformed JSON vs non-object values',async()=>{
  assert.equal((await invoke('{broken')).statusCode,400);
  for(const body of [null,[],3,true,'null','[]',undefined]) {
    const r=await invoke(body,{body});assert.equal(r.statusCode,422);assert.equal(r.calls,0);
  }
});
test('every mandatory field must be present',async()=>{
  for(const field of ['name','phone','service','consent']) {const body={...valid};delete body[field];assert.equal((await invoke(body)).statusCode,422,field);}
});
test('wrong types, invalid values, controls, consent and honeypot are rejected',async()=>{
  for(const patch of [{name:22},{name:'--'},{name:'А'},{name:'<script>'},{phone:123},{phone:'abcdefghijk'},{phone:'+7000'},
    {service:[]},{service:'toString'},{service:'invalid'},{message:42},{message:'bad\u0000'},
    {date:4},{date:'2026-02-30'},{date:'01.12.2026'},{consent:'true'},{consent:false},{website:'bot'},{receipt:{}}]) {
    const r=await invoke({...valid,...patch});assert.equal(r.statusCode,422,JSON.stringify(patch));assert.equal(r.calls,0);
  }
});
test('field maxima and UTF-8 body size enforced independently of Content-Length',async()=>{
  for(const patch of [{name:'А'.repeat(81)},{phone:'1'.repeat(33)},{message:'я'.repeat(2001)},{receipt:'x'.repeat(201)}]) assert.equal((await invoke({...valid,...patch})).statusCode,422);
  assert.equal((await invoke({...valid,message:'я'.repeat(2000)})).statusCode,200);
  for(const body of [' '.repeat(12001),{...valid,extra:'я'.repeat(7000)}]) assert.equal((await invoke(body)).statusCode,413);
  assert.equal((await invoke(valid,{headers:{...headers,'content-length':'12001'}})).statusCode,413);
});
test('configuration missing is controlled',async()=>{const r=await invoke(valid,{}, {env:{}});assert.equal(r.statusCode,503);assert.equal(r.calls,0);});
test('Telegram HTTP and logical failures do not report success or leak details',async()=>{
  for(const [ok,payload] of [[false,{ok:false,description:'dummy-secret'}],[true,{ok:false,description:'dummy-secret'}]]) {
    const r=await invoke(valid,{}, {fetchImpl:async()=>({ok,json:async()=>payload})});assert.equal(r.statusCode,502);assert.equal(r.body.ok,false);assert.ok(!JSON.stringify(r.body).includes('dummy-secret'));
  }
});
test('network, invalid response JSON and timeout are delivery-unknown without retries',async()=>{
  for(const fetchImpl of [async()=>{throw new Error('URL dummy-secret');},async()=>({ok:true,json:async()=>{throw new Error('bad');}})]) {
    const r=await invoke(valid,{}, {fetchImpl});assert.equal(r.statusCode,502);assert.equal(r.body.code,'delivery_unknown');
  }
  let signal,calls=0;
  const r=await invoke(valid,{}, {timeoutMs:10,fetchImpl:async(_url,init)=>{calls++;signal=init.signal;return new Promise(()=>{});}});
  assert.equal(r.statusCode,504);assert.equal(signal.aborted,true);assert.equal(calls,1);
});
test('timeout includes reading Telegram response body',async()=>{
  const r=await invoke(valid,{}, {timeoutMs:10,fetchImpl:async()=>({ok:true,json:()=>new Promise(()=>{})})});assert.equal(r.statusCode,504);
});
test('malformed success is ambiguous, never acknowledged as delivered',async()=>{
  for (const payload of [{ok:true},{},null]) {
    const r=await invoke(valid,{}, {fetchImpl:async()=>({ok:true,json:async()=>payload})});
    assert.equal(r.body.code,'delivery_unknown'); assert.equal(r.body.ok,false);
  }
});
test('signed delivered receipt suppresses duplicate across fresh handler instances',async()=>{
  const first=await invoke();const second=await invoke({...valid,receipt:first.body.receipt});assert.equal(second.calls,0);assert.equal(second.body.duplicate,true);
});
test('changed payload, forged and expired receipts cannot suppress a new delivery',async()=>{
  const first=await invoke();
  assert.equal((await invoke({...valid,message:'Другая идея',receipt:first.body.receipt})).calls,1);
  assert.equal((await invoke({...valid,receipt:first.body.receipt.slice(0,-1)+'z'})).calls,1);
  const time=1700000000000;
  const old=await invoke(valid,{}, {now:()=>time});
  assert.equal((await invoke({...valid,receipt:old.body.receipt},{},{now:()=>time+600001})).calls,1);
});
