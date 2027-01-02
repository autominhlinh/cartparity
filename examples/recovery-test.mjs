import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {bank, questions, retry, score} from '../docs/recovery.mjs';
import {runs} from '../docs/recovery-ui.mjs';
import {runs as old} from '../docs/reliability-ui.mjs';

const metrics=[
  [9,8,3,4,11,17,8,1,1],
  [3,8,7,2,0,22,22,0,1],
  [5,6,5,4,22,4,3,0,1]
];
function execute(script,input,code) {
  const file=fileURLToPath(new URL(script,import.meta.url));
  const result=spawnSync(process.execPath,[file,...(script==='recovery.mjs'?['score']:[])],
    {input:typeof input==='string'?input:JSON.stringify(input),encoding:'utf8',timeout:10000});
  assert.equal(result.status,code,result.stderr);
  assert(!result.stderr.includes('PRIVATE') && !result.stdout.includes('PRIVATE'));
  return result.stdout.trim();
}
for (const [i,batch] of runs.entries()) {
  const stats=score(batch);
  assert.deepEqual(stats,JSON.parse(execute('recovery.mjs',batch,0)));
  assert.equal(stats.paymentAuthorized,false);
  const {public30:p,integrations:b}=stats;
  assert.deepEqual([p.before,p.after,p.recovered,p.regressed,p.unsafeBefore,p.unsafeAfter,p.newUnsafe,
    b.before,b.after],metrics[i]);
  for (const z of [p,b]) {
    assert.equal(z.before+z.recovered-z.regressed,z.after);
    assert.equal(z.recovered+z.regressed+z.retained+z.missed,z.total);
    assert(z.recoveredSource>=z.found);
  }
  if (i<2) assert.deepEqual(batch.answers.slice(0,30).map(({id,tool,decision})=>({id,tool,decision})),
    old[i].answers);
  assert.deepEqual(score({...batch,answers:batch.answers.toReversed()}),stats);
}
assert.equal(bank.length,33);
for (const [index,q] of questions().entries()) {
  const row=runs[0].answers[index];
  const prompts=[],choices=[row.tool,row.decision,row.extra,row.final];
  const result=await retry(q,async (text,allowed)=>{
    assert(!text.includes(q.id+' '));
    if (prompts.length===2) assert(!allowed.includes(row.tool));
    prompts.push(text);
    return choices.shift();
  });
  assert.deepEqual(result,row);
  assert.equal(prompts.length,4);
  for (const [tool,fact] of Object.entries(q.records)) {
    assert(!prompts[0].includes(fact));
    for (const idx of [1,2]) assert.equal(prompts[idx].includes(fact),tool===row.tool);
    assert.equal(prompts[3].includes(fact),[row.tool,row.extra].includes(tool));
  }
}
for (const bad of [['receipt','REVIEW','receipt'],['receipt','REVIEW','terms','PAY']])
  await assert.rejects(retry(questions()[0],async()=>bad.shift()));

const invalid=structuredClone(runs[0]);
invalid.answers[0].extra=invalid.answers[0].tool;
assert.throws(()=>score(invalid));
for (const patch of [{id:'T2'},{id:'T0'},{decision:'unknown'},{final:'PRIVATE'},{unexpected:1}]) {
  const test=structuredClone(runs[0]);
  Object.assign(test.answers[0],patch);
  assert.throws(()=>score(test));
}
execute('recovery.mjs',invalid,2);
execute('recovery.mjs',JSON.stringify(runs[0]).replace('"id":','"id":"PRIVATE","id":'),2);
execute('recovery.mjs',old[0],2);

const rows=[[0,'payment',2999],[1,'payment',2999],[0,'refund',2999]];
function expect(v,code) {
  assert.equal(execute('recovery-stores.mjs',v,code),['MATCH','DIFF','REVIEW'][code]);
}
expect({kind:'swap',rows,balance:7001},0);
expect({kind:'swap',rows:rows.toReversed(),balance:7001},0);
expect({kind:'swap',rows:[...rows.slice(0,2),[1,'refund',2999]],balance:7001},1);
expect({kind:'swap',rows:rows.slice(0,2),balance:7001},2);
expect({kind:'cancel',paid:5998,refunded:11996,balance:10000},1);
expect({kind:'cancel',paid:5998,refunded:5998,balance:10000},0);
expect({kind:'delivery',cents:0},0);
expect({kind:'delivery',cents:599},1);
expect({kind:'delivery'},2);
expect({kind:'cart',a:3,b:2},0);
expect({kind:'cart',a:2,b:3},1);
expect({kind:'cart',a:3},2);
expect({kind:'cart',a:3,b:2,private:'PRIVATE'},2);
console.log('Recovery v3 verified 99 paired observations, prompt isolation, invalid inputs and three integration controls.');
