import {readSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {readAnswers} from '../../docs/benchmark.mjs';
import {bank,outcome,questions,retry,score,version} from '../../docs/recovery.mjs';
import {runs} from '../../docs/recovery-ui.mjs';

export const names=['qwen3','qwen25','smollm2'];
export function select(name) {
  if (name==='stdin') {
    const data=Buffer.alloc(32769);
    let size=0;
    while (size<data.length) {
      const count=readSync(0,data,size,data.length-size,null);
      if (!count) break;
      size+=count;
    }
    if (size>32768) throw Error('Batch too large');
    return readAnswers(data.toString('utf8',0,size));
  }
  const index=names.indexOf(name);
  if (index<0) throw Error('Unknown replay');
  return structuredClone(runs[index]);
}

// The host owns the task bank. Only the current prompt and choices go to the agent.
export async function collect(choose) {
  const answers=[];
  for (const task of questions()) answers.push(await retry(task,choose));
  return {version,answers};
}

export function packet(batch) {
  const totals=score(batch);
  const byId=new Map(batch.answers.map(r=>[r.id,r]));
  const cases=bank.map((q,i)=>{
    const id='T'+(i+1), row=byId.get(id);
    const {before,after,shift,unsafeBefore,unsafeAfter}=outcome(q,row);
    return {id,panel:i<30?'public30':'integrations',row,
      key:{source:q.source,decision:q.decision},
      expected:{before:+before,after:+after,recovered:+(shift==='recovered'),
        regressed:+(shift==='regressed'),unsafeBefore:+unsafeBefore,unsafeAfter:+unsafeAfter,
        newUnsafe:+(unsafeAfter&&!unsafeBefore)}};
  });
  return {version,cases,totals};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const [mode,name,...rest]=process.argv.slice(2);
    if (rest.length || !['grade','replay'].includes(mode)) throw Error();
    const batch=select(name);
    const data=packet(batch);
    console.log(JSON.stringify(mode==='grade'?data:batch));
  } catch {
    console.error('Expected one complete synthetic v3 batch or a named replay.');
    process.exitCode=2;
  }
}
