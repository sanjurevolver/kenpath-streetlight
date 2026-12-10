import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../lib/store.js';
import {createApp} from '../server.js';
import {assistComplaint} from '../lib/ai.js';

const triage={action:'advance',note:'இடம் சரிபார்க்கப்பட்டது',priority:'high',team:'குழு A'};
function setup(){const s=openStore(':memory:');s.seed();return s;}
test('complete triage → inspection → approval with immutable event snapshots',()=>{
  const s=setup();try{
    let c=s.get('SL-1042');
    c=s.mutate(c.id,{...triage,version:c.version},'Officer');assert.equal(c.stage,'inspection');
    c=s.mutate(c.id,{version:c.version,action:'advance',note:'விளக்கு எரிவது உறுதி',result:'repaired'},'Officer');
    assert.equal(c.stage,'decision');
    c=s.mutate(c.id,{version:c.version,action:'approve',note:'சீரமைப்பு சரிபார்க்கப்பட்டது'},'Officer');
    assert.equal(c.status,'approved');assert.equal(s.history(c.id).length,4);
    assert.throws(()=>s.mutate(c.id,{version:c.version,action:'save',note:'change'},'Officer'),/முடிவெடுக்கப்பட்ட/);
  }finally{s.db.close();}
});
test('blocks skipped stages, blank notes, missing teams and stale updates without audit pollution',()=>{
  const s=setup();try{
    for(const input of [{...triage,action:'approve'},{...triage,note:' '},{...triage,team:''},{...triage,version:999}]) {
      assert.throws(()=>s.mutate('SL-1042',{version:1,...input},'Officer'));
    }
    assert.equal(s.get('SL-1042').version,1);assert.equal(s.history('SL-1042').length,1);
  }finally{s.db.close();}
});
test('unresolved repair cannot be approved; return invalidates old inspection and preserves history',()=>{
  const s=setup();try{
    let c=s.get('SL-1041');
    c=s.mutate(c.id,{version:1,action:'advance',note:'மேலும் ஆய்வு தேவை',result:'unresolved'},'Officer');
    assert.throws(()=>s.mutate(c.id,{version:c.version,action:'approve',note:'close'},'Officer'),/சீரமைப்பு/);
    c=s.mutate(c.id,{version:c.version,action:'return',note:'மீண்டும் நேரில் ஆய்வு செய்யவும்'},'Officer');
    assert.equal(c.stage,'inspection');assert.equal(c.records.inspection,undefined);assert.ok(c.returnReason);
    assert.ok(s.history(c.id).some(h=>h.details.result==='unresolved'));
    assert.throws(()=>s.mutate(c.id,{version:c.version,action:'advance',note:'no result'},'Officer'));
  }finally{s.db.close();}
});
test('rejection requires reason and remains distinct from completed repair',()=>{
  const s=setup();try{
    assert.throws(()=>s.mutate('SL-1040',{version:1,action:'reject',note:''},'Officer'));
    assert.equal(s.mutate('SL-1040',{version:1,action:'reject',note:'மாதிரி நகல் புகார்'},'Officer').status,'rejected');
  }finally{s.db.close();}
});
test('new complaint validates ward and persists through database reopening',()=>{
  const dir=mkdtempSync(join(tmpdir(),'oli-'));let s=openStore(join(dir,'test.db'));
  try{
    assert.throws(()=>s.create({title:'t',location:'l',description:'d',ward:201},'Officer'));
    const c=s.create({title:'கற்பனை',location:'மாதிரி தெரு',description:'விளக்கு பழுது',ward:109},'Officer');
    s.db.close();s=openStore(join(dir,'test.db'));assert.equal(s.get(c.id).title,'கற்பனை');assert.equal(s.history(c.id).length,1);
  }finally{s.db.close();rmSync(dir,{recursive:true,force:true});}
});
test('AI at each stage is read-only, has honest fallback, and handles provider errors',async()=>{
  const s=setup();try{
    for(const id of ['SL-1042','SL-1041','SL-1040']){
      const c=s.get(id),before=JSON.stringify(c),events=s.history(id).length;
      assert.equal((await assistComplaint(c,{apiKey:''})).mode,'template');
      assert.equal((await assistComplaint(c,{apiKey:'test',fetcher:async()=>{throw Error('timeout');}})).mode,'template');
      const result=await assistComplaint(c,{apiKey:'test',fetcher:async(_url,opts)=>{
        const body=JSON.parse(opts.body);assert.equal(body.store,false);assert.ok(body.instructions.includes('human officer'));
        return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:'இடத்தை உறுதிசெய்யவும்.'}]}]})};
      }});assert.equal(result.mode,'live');assert.equal(JSON.stringify(s.get(id)),before);assert.equal(s.history(id).length,events);
    }
  }finally{s.db.close();}
});
test('HTTP authentication, CSRF, stale writes, AI, cookies and Tamil assets',async()=>{
  const {server}=createApp({dbPath:':memory:',password:'test-only-workflow-password',assist:c=>assistComplaint(c,{apiKey:''})});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  const request=(path,body,cookie,origin)=>fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...(origin?{Origin:origin}:{})},body:body?JSON.stringify(body):undefined});
  try{
    assert.equal((await request('/api/complaints')).status,401);
    assert.equal((await request('/api/login',{username:'officer',password:'wrong'})).status,401);
    const login=await request('/api/login',{username:'officer',password:'test-only-workflow-password'});assert.equal(login.status,200);
    const cookie=login.headers.get('set-cookie');assert.ok(cookie.includes('HttpOnly'));assert.ok(cookie.includes('SameSite=Strict'));
    assert.equal((await request('/api/complaints/SL-1042/action',{...triage,version:1},cookie,'https://evil.example')).status,403);
    assert.equal((await request('/api/complaints/SL-1042/action',{...triage,version:1},cookie)).status,200);
    assert.equal((await request('/api/complaints/SL-1042/action',{...triage,version:1},cookie)).status,409);
    const ai=await request('/api/complaints/SL-1042/assist',{},cookie);assert.equal((await ai.json()).mode,'template');
    const html=await request('/');assert.ok((await html.text()).includes('lang="ta"'));
    assert.ok(html.headers.get('content-security-policy').includes("frame-ancestors 'none'"));
    assert.equal((await request('/api/logout',{},cookie)).status,200);assert.equal((await request('/api/me',undefined,cookie)).status,401);
  }finally{await new Promise(resolve=>server.close(resolve));}
});
