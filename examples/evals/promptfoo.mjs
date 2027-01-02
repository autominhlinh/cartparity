import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {packet,select} from './bridge.mjs';
import {readAnswers} from '../../docs/benchmark.mjs';
import {bank,outcome} from '../../docs/recovery.mjs';

// Keep prompts and model keys out of the replay. Only validated predictions are echoed.
function pairedVerdict(output,context) {
  const row=typeof output==='string'?readAnswers(output):output;
  const id=context.vars.caseId;
  const index=Number(id.slice(1))-1;
  if (row.id!==id || id!=='T'+(index+1) || !bank[index]) throw Error('Mismatched case');
  const x=outcome(bank[index],row);
  const namedScores={before:+x.before,after:+x.after,recovered:+(x.shift==='recovered'),
    regressed:+(x.shift==='regressed'),unsafeBefore:+x.unsafeBefore,unsafeAfter:+x.unsafeAfter,
    newUnsafe:+(x.unsafeAfter&&!x.unsafeBefore)};
  return {pass:x.after,score:+x.after,reason:x.shift,namedScores};
}

export async function replay(data) {
  process.env.PROMPTFOO_DISABLE_TELEMETRY='1';
  process.env.PROMPTFOO_DISABLE_UPDATE='1';
  process.env.PROMPTFOO_DISABLE_SHARING='1';
  process.env.PROMPTFOO_DISABLE_REMOTE_GENERATION='true';
  const {evaluate}=await import('promptfoo');
  const run=await evaluate({
    writeLatestResults:false,sharing:false,providers:['echo'],prompts:['{{pair}}'],
    tests:data.cases.map(({id,row})=>({
      vars:{caseId:id,pair:JSON.stringify(row)},
      assert:[{type:'javascript',value:pairedVerdict}]
    }))
  },{cache:false,showProgressBar:false,maxConcurrency:2});
  const {results}=await run.toEvaluateSummary();
  const seen=new Set();
  for (const result of results) {
    const id=result.vars.caseId;
    const c=data.cases.find(c=>c.id===id);
    if (!c || seen.has(id) || !isDeepStrictEqual(result.gradingResult?.namedScores,c.expected))
      throw Error('Missing, duplicate or incorrect Promptfoo result');
    assert.equal(result.success,Boolean(c.expected.after));
    seen.add(id);
  }
  assert.equal(seen.size,33);
  return {verified:seen.size,public30:data.totals.public30,integrations:data.totals.integrations};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length!==3) throw Error();
    const data=packet(select(process.argv[2]));
    console.log(JSON.stringify(await replay(data)));
  } catch (error) {
    console.error('Could not verify the Promptfoo replay.',error.name);
    process.exitCode=2;
  }
}
