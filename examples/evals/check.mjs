import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {collect,names,packet,select} from './bridge.mjs';

const entry=fileURLToPath(new URL('./bridge.mjs',import.meta.url));
for (const name of names) {
  const batch=select(name);
  const queued=batch.answers.flatMap(({tool,decision,extra,final})=>[tool,decision,extra,final]);
  const made=await collect(async (prompt,allowed)=>{
    assert.equal(typeof prompt,'string');
    const decision=queued.shift();
    assert(allowed.includes(decision));
    return decision;
  });
  assert.equal(queued.length,0);
  assert.deepEqual(made,batch);
  const data=packet(batch);
  assert.deepEqual(packet({...batch,answers:batch.answers.toReversed()}),data);
  for (const [panel,totals] of Object.entries({public30:30,integrations:3})) {
    const pick=data.cases.filter(c=>c.panel===panel);
    assert.equal(pick.length,totals);
    for (const key of Object.keys(pick[0].expected))
      assert.equal(pick.reduce((n,c)=>n+c.expected[key],0),data.totals[panel][key]);
  }
  const stdin=input=>spawnSync(process.execPath,[entry,'grade','stdin'],{input,encoding:'utf8',timeout:10000});
  assert.deepEqual(JSON.parse(stdin(JSON.stringify(batch)).stdout),data);
  const bad=structuredClone(batch);
  bad.answers[0].extra=bad.answers[0].tool;
  for (const input of [JSON.stringify(bad),JSON.stringify(batch).replace('"id":','"id":"PRIVATE","id":'),
      JSON.stringify({...batch,answers:batch.answers.slice(1)}),JSON.stringify({...batch,extra:'PRIVATE'})]) {
    const res=stdin(input);
    assert.equal(res.status,2);
    assert(!res.stderr.includes('PRIVATE') && !res.stdout);
  }
}
await assert.rejects(collect(async ()=>'INVALID'));
console.log('Three complete replays, 396 adapter turns, 99 case mappings and malformed input checks passed.');
