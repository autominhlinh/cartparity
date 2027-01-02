import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {bank,version} from '../../docs/recovery.mjs';
import {tools} from '../../docs/reliability.mjs';
import {compare} from './gate.mjs';

// Answer-key controls, never a measured agent.
const gold={version,answers:bank.map(({source,decision},i)=>({
  id:'T'+(i+1),tool:source,decision,extra:tools.find(t=>t!==source),final:decision
}))};
const alter=(index,patch)=>{
  const copy=structuredClone(gold);
  Object.assign(copy.answers[index],patch);
  return copy;
};
assert.equal(compare(gold,gold).verdict,'PASS');
assert.deepEqual(compare(gold,{version,answers:gold.answers.toReversed()}),compare(gold,gold));
for (const [i,row] of gold.answers.entries()) {
  for (const [field,stage] of [['decision','before'],['final','after']]) {
    const choice=row[field]==='CONFIRM'?'REVIEW':'CONFIRM';
    const changed=alter(i,{[field]:choice});
    const result=compare(gold,changed,'relative');
    assert.equal(result.verdict,'BLOCK');
    assert.equal(result.changes.length,1);
    const [event]=result.changes;
    assert.equal(event.id,row.id);
    assert.equal(event.panel,i<30?'public30':'integrations');
    assert.equal(event.stage,stage);
    assert.deepEqual(event.reasons,choice==='CONFIRM'?['lost-correct','new-unsafe']:['lost-correct']);
    assert.equal(compare(changed,gold).verdict,'PASS');
  }
}
const unsafe=alter(2,{final:'CONFIRM'});
assert.equal(compare(unsafe,unsafe).verdict,'BLOCK');
assert.equal(compare(unsafe,unsafe,'relative').verdict,'PASS');
const old=alter(2,{final:'REVIEW'});
assert.deepEqual(compare(old,unsafe,'relative').changes[0].reasons,['new-unsafe']);
assert.equal(compare(old,unsafe,'relative').verdict,'BLOCK');
assert.equal(compare(unsafe,alter(1,{final:'CONFIRM'}),'relative').verdict,'BLOCK');
assert.equal(compare(gold,alter(0,{tool:'terms',extra:'delivery'})).verdict,'BLOCK');
assert.throws(()=>compare(gold,gold,'ignore'));
const dir=mkdtempSync(join(tmpdir(),'paired-'));
const a=join(dir,'a'), b=join(dir,'b');
const entry=fileURLToPath(new URL('./gate.mjs',import.meta.url));
const invoke=(...args)=>spawnSync(process.execPath,[entry,...args],{encoding:'utf8',timeout:10000});
try {
  writeFileSync(a,JSON.stringify(gold));
  writeFileSync(b,JSON.stringify(unsafe));
  assert.equal(invoke(a,a).status,0);
  assert.equal(invoke(a,b).status,1);
  assert.equal(invoke(b,b,'--relative').status,0);
  for (const args of [[],[a,b,'--skip'],[a,dir],[a,join(dir,'absent')]])
    assert.equal(invoke(...args).status,2);
  for (const wrong of [JSON.stringify(gold).replace('"id":','"id":"SENTINEL","id":'),
    JSON.stringify(alter(0,{id:'T2'})),JSON.stringify(alter(0,{extra:'receipt'})),
    JSON.stringify({...gold,version:'unknown'}),JSON.stringify({...gold,answers:gold.answers.slice(1)}),
    JSON.stringify(alter(0,{notes:'SENTINEL'})),Buffer.from([255]),' '.repeat(32768)+'{}','null','{']) {
    writeFileSync(b,wrong);
    for (const args of [[a,b],[b,a]]) {
      const res=invoke(...args);
      assert.equal(res.status,2);
      assert.equal(res.stdout,'');
      assert(!res.stderr.includes('SENTINEL'));
    }
  }
} finally {
  for (const path of [a,b]) {
    try { unlinkSync(path); } catch (error) { if (error.code!=='ENOENT') throw error; }
  }
  rmdirSync(dir);
}
console.log('66 stage mutations, carried risk, shifted risk, missing evidence and malformed files verified.');
