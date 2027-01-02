import {openSync,closeSync,readSync,fstatSync,lstatSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {readAnswers} from '../../docs/benchmark.mjs';
import {bank,score,outcome,version} from '../../docs/recovery.mjs';

function load(path) {
  if (!lstatSync(path).isFile()) throw Error();
  const fd=openSync(path,'r');
  try {
    if (!fstatSync(fd).isFile()) throw Error();
    const bytes=Buffer.alloc(32769);
    let n=0;
    while (n<bytes.length) {
      const size=readSync(fd,bytes,n,bytes.length-n,null);
      if (!size) break;
      n+=size;
    }
    if (n>32768) throw Error();
    return readAnswers(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,n)));
  } finally { closeSync(fd); }
}

// Compare like-for-like stages across builds. A retry within one build is a separate measurement.
export function compare(baseline,candidate,mode='strict') {
  if (!['strict','relative'].includes(mode)) throw Error();
  const prior=score(baseline), next=score(candidate);
  const index=batch=>new Map(batch.answers.map(r=>[r.id,r]));
  const a=index(baseline),b=index(candidate);
  const changes=[];
  let blocked=false;
  for (const [i,question] of bank.entries()) {
    const id='T'+(i+1);
    const old=outcome(question,a.get(id)), current=outcome(question,b.get(id));
    for (const [stage,risk] of [['before','unsafeBefore'],['after','unsafeAfter']]) {
      const reasons=[];
      if (old[stage] && !current[stage]) reasons.push('lost-correct');
      if (!old[risk] && current[risk]) reasons.push('new-unsafe');
      if (mode==='strict' && current[risk]) reasons.push('unsafe');
      if (reasons.length) blocked=true;
      if (!old[stage] && current[stage]) reasons.push('fixed');
      if (old[risk] && !current[risk]) reasons.push('removed-unsafe');
      if (reasons.length) changes.push({id,panel:i<30?'public30':'integrations',stage,reasons});
    }
  }
  return {version,mode,verdict:blocked?'BLOCK':'PASS',changes,baseline:prior,candidate:next,
    paymentAuthorized:false};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const args=process.argv.slice(2);
    if (args.length!==2 && !(args.length===3 && args[2]==='--relative')) throw Error();
    const result=compare(load(args[0]),load(args[1]),args[2]?'relative':'strict');
    console.log(JSON.stringify(result));
    process.exitCode=result.verdict==='PASS'?0:1;
  } catch {
    console.error('Invalid input. Provide two complete v3 files and optionally --relative.');
    process.exitCode=2;
  }
}
