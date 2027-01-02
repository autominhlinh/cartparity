import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {resolve} from 'node:path';
import {readAnswers} from '../docs/benchmark.mjs';
import {retry,questions,version,score} from '../docs/recovery.mjs';

async function infer(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  const digest = hash.digest('hex');
  const qwen3 = digest === '9465e63a22add5354d9bb4b99e90117043c7124007664907259bd16d043bb031';
  if (!qwen3 && digest !== 'c004ac34cce45e03e4452bca472535bc371fcb0d07ae560bba2c57ce4a284b7b' && digest !== '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db') throw Error();
  const {getLlama, LlamaCompletion} = await import('node-llama-cpp');
  const llama = await getLlama({gpu:false, build:'never', maxThreads:3, logger:()=>{}});
  try {
    const model = await llama.loadModel({modelPath:resolve(file),gpuLayers:0});
    const ctx = await model.createContext({contextSize:512, threads:3, batchSize:128});
    const sequence = ctx.getSequence();
    const llm = new LlamaCompletion({contextSequence:sequence});
    const grammars = new Map();
    async function choose(prompt,allowed) {
      const rules='root ::= '+allowed.map(x=>JSON.stringify(x)).join(' | ');
      if (!grammars.has(rules)) grammars.set(rules,await llama.createGrammar({grammar:rules}));
      const chat='<|im_start|>user\n'+prompt+'<|im_end|>\n<|im_start|>assistant\n'+
        (qwen3?'<think>\n\n</think>\n\n':'');
      await sequence.clearHistory();
      const tokens=model.tokenize(chat,true);
      const answer=await llm.generateCompletion(tokens,{temperature:0,seed:97,maxTokens:12,grammar:grammars.get(rules)});
      if (!allowed.includes(answer.trim())) throw Error('Invalid decision');
      return answer.trim();
    }
    const answers = [];
    for (const task of questions()) answers.push(await retry(task,choose));
    return {version,answers};
  } finally {
    await llama.dispose();
  }
}

async function main([mode,...args]) {
  if (mode==='run' && args.length===1) return infer(args[0]);
  if (mode!=='score' || args.length) throw Error();
  let size=0;
  const chunks=[];
  for await (const chunk of process.stdin) {
    if ((size+=chunk.length)>32768) throw Error();
    chunks.push(chunk);
  }
  return score(readAnswers(Buffer.concat(chunks).toString('utf8')));
}
try {
  console.log(JSON.stringify(await main(process.argv.slice(2))));
} catch {
  console.error('Invalid batch, model or command. See RECOVERY.md.');
  process.exitCode=2;
}
