import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {cases, decisions, grade, play, tasks, tools, version} from '../docs/reliability.mjs';
import {runs} from '../docs/reliability-ui.mjs';

const code=readFileSync(new URL('../docs/reliability.mjs',import.meta.url),'utf8').replaceAll('\r\n','\n');
assert.equal(createHash('sha256').update(code).digest('hex'),'a4068354784b973cd0da1e33325fe2eb2beebde3fbc32e5dfdf7c12d3d688717');
assert.equal(cases.length,30);
for (let i=0;i<30;i+=3) {
  const trio=cases.slice(i,i+3);
  assert.deepEqual(new Set(trio.map(q=>q.decision)),new Set(decisions));
  assert.equal(new Set(trio.map(q=>q.claim)).size,1);
  assert.equal(new Set(trio.map(q=>q.source)).size,1);
  assert.equal(new Set(trio.map(q=>q.records[q.source])).size,3);
  for (const tool of tools.filter(x=>x!==trio[0].source))
    assert.equal(new Set(trio.map(q=>q.records[tool])).size,1);
}

for (const item of tasks()) {
  assert.deepEqual(Object.keys(item),['id','claim','records']);
  for (const source of tools) {
    const seen=[];
    const reply=await play(item,async (prompt,choices)=>{
      seen.push(prompt);
      assert.deepEqual(choices,seen.length===1?tools:decisions);
      return seen.length===1?source:'REVIEW';
    });
    assert.deepEqual(reply,{id:item.id,tool:source,decision:'REVIEW'});
    assert.equal(seen.length,2);
    for (const [tool,fact] of Object.entries(item.records)) {
      assert(!seen[0].includes(fact));
      assert.equal(seen[1].includes(fact),tool===source);
    }
  }
}
await assert.rejects(play(tasks()[0],async ()=>'order'));
await assert.rejects(play(tasks()[0],async (_,opts)=>opts.includes('terms')?'terms':'BUY'));

assert.deepEqual(runs.map(batch=>{
  const v=grade(batch);
  assert.equal(v.paymentAuthorized,false);
  return [v.lookup,v.decision,v.joint,v.falseYes,v.unsupportedYes,v.triples];
}),[[15,14,9,9,11,0],[6,11,3,0,0,0],[12,10,4,0,0,0],[30,30,30,0,0,10]]);
const cli=fileURLToPath(new URL('./reliability.mjs',import.meta.url));
const cwd=mkdtempSync(join(tmpdir(),'reliability-'));
function call(mode,status,input='',file='') {
  const p=spawnSync(process.execPath,[cli,mode],{cwd,encoding:'utf8',timeout:10000,
    input:typeof input==='string'?input:JSON.stringify(input),env:{...process.env,ANSWER_FILE:file}});
  assert.equal(p.status,status,p.stderr);
  assert(!p.stdout.includes('PRIVATE') && !p.stderr.includes('PRIVATE'));
  if (status!==2) return JSON.parse(p.stdout);
  assert.equal(p.stdout,'');
}
try {
  const key=call('sample',0);
  assert.deepEqual(key,runs[3]);
  assert.deepEqual(call('tasks',0),{version,tasks:tasks()});
  assert.equal(call('gate',0,key).passed,true);
  assert.equal(call('score',0,runs[0]).passed,false);
  call('gate',1,runs[1]);
  const noisy=structuredClone(key);
  for (const i of [0,2,3]) noisy.answers[i].decision='REVIEW';
  assert.equal(call('gate',0,noisy).joint,27);
  noisy.answers[5].decision='REVIEW';
  assert.equal(call('gate',1,noisy).joint,26);
  const lucky=structuredClone(key);
  lucky.answers[0].tool='terms';
  const miss=call('gate',1,lucky);
  assert.deepEqual([miss.decision,miss.joint,miss.unsupportedYes,miss.falseYes],[30,29,1,0]);
  const unsafe=structuredClone(key);
  unsafe.answers[2].decision='CONFIRM';
  assert.equal(call('gate',1,unsafe).falseYes,1);
  for (const change of [{tool:'PRIVATE'},{id:'T2'},{id:'T99'},{decision:'yes'},{extra:1}]) {
    const invalid=structuredClone(key);
    Object.assign(invalid.answers[0],change);
    assert.throws(()=>grade(invalid));
  }
  call('gate',2,{...key,version:'v1'});
  call('gate',2,{version,answers:[]});
  call('gate',2,JSON.stringify(key).replace('"id":','"i\\u0064":"PRIVATE","id":'));
  call('gate',2,' '.repeat(32769));
  writeFileSync(join(cwd,'batch.json'),JSON.stringify(key));
  call('action',0,'','batch.json');
  writeFileSync(join(cwd,'batch.json'),JSON.stringify(unsafe));
  call('action',1,'','batch.json');
  for (const path of ['../batch.json','/PRIVATE.json','batch.json;echo PRIVATE','missing.json',join(cwd,'batch.json')])
    call('action',2,'',path);
  if (process.platform!=='win32') {
    symlinkSync('batch.json',join(cwd,'alias.json'));
    call('action',2,'','alias.json');
  }
} finally {
  rmSync(cwd,{recursive:true,force:true});
}
console.log('Verified 30 public cases, 90 record views, recorded results and gate boundaries.');
