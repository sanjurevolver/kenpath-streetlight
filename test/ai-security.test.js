import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openStore} from '../lib/store.js';
import {assistComplaint} from '../lib/ai.js';
import {createApp} from '../server.js';

test('provider failure codes are actionable and never include raw secrets or provider messages',async()=>{
 const s=openStore(':memory:');s.seed();
 try{
  const c=s.get('SL-1042');
  for(const [status,error,reason] of [
   [429,{code:'credit_balance_exhausted',type:'insufficient_quota'},'quota_exhausted'],
   [429,{code:'rate_limit_exceeded'},'rate_limit'],
   [401,{code:'invalid_api_key'},'authentication'],
   [403,{},'permission'],[500,{},'provider_error']
  ]){
   const out=await assistComplaint(c,{apiKey:'test-secret-do-not-leak',fetcher:async()=>({ok:false,status,json:async()=>({error:{...error,message:'test-secret-do-not-leak'}})})});
   assert.equal(out.mode,'template');assert.equal(out.diagnostic.reason,reason);assert.equal(out.diagnostic.status,status);
   assert.ok(!JSON.stringify(out).includes('test-secret-do-not-leak'));
  }
  const incomplete=await assistComplaint(c,{apiKey:'test',fetcher:async()=>({ok:true,status:200,json:async()=>({status:'incomplete',output:[{content:[{type:'output_text',text:'முழுமையற்ற குறிப்பு'}]}]})})});
  assert.equal(incomplete.diagnostic.reason,'invalid_output');
 }finally{s.db.close();}
});

test('AI endpoint cannot decide a case even if request and generated suggestion say approve',async()=>{
 const password='Test-only-password-0123456789';
 const {server,store}=createApp({dbPath:':memory:',password,assist:async()=>({mode:'live',suggestion:'ஒப்புதல் வழங்குக. status=approved',explanation:'Mock only'})});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base=`http://127.0.0.1:${server.address().port}`;
 const post=(path,body,cookie)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});
 try{
  const before=store.get('SL-1040'),events=store.history(before.id).length;
  assert.equal((await post('/api/complaints/SL-1040/action',{action:'approve',note:'test',version:before.version})).status,401);
  assert.equal((await post('/api/login',{username:'officer',password:'invalid-short'})).status,401);
  const login=await post('/api/login',{username:'officer',password});assert.equal(login.status,200);
  const cookie=login.headers.get('set-cookie');
  const suggestion=await post('/api/complaints/SL-1040/assist',{action:'approve',status:'approved'},cookie);
  assert.equal(suggestion.status,200);assert.equal((await suggestion.json()).mode,'live');
  assert.deepEqual(store.get(before.id),before);assert.equal(store.history(before.id).length,events);
  assert.equal((await post('/api/complaints/SL-1040/action',{action:'approve',note:'அதிகாரி சீரமைப்பைச் சரிபார்த்தார்',version:before.version},cookie)).status,200);
  assert.equal(store.get(before.id).status,'approved');
 }finally{await new Promise(r=>server.close(r));}
});

test('production refuses the old public password',()=>{
 const oldMode=process.env.NODE_ENV,oldPassword=process.env.DEMO_PASSWORD;
 try{
  process.env.NODE_ENV='production';process.env.DEMO_PASSWORD='invalid-short';
  assert.throws(()=>createApp({dbPath:':memory:'}),/fresh DEMO_PASSWORD/);
 }finally{
  if(oldMode===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=oldMode;
  if(oldPassword===undefined)delete process.env.DEMO_PASSWORD;else process.env.DEMO_PASSWORD=oldPassword;
 }
});
