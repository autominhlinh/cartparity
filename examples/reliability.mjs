import {createHash} from 'node:crypto';
import {createReadStream, lstatSync, readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {readAnswers} from '../docs/benchmark.mjs';
import {cases, grade, play, tasks, version} from '../docs/reliability.mjs';

function actionInput() {
  const name = process.env.ANSWER_FILE ?? '';
  let file = process.cwd();
  if (!name.endsWith('.json') || name.length > 200) throw Error();
  for (const part of name.split('/')) {
    if (!/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(part)) throw Error();
    file = join(file, part);
    if (lstatSync(file).isSymbolicLink()) throw Error();
  }
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size > 32768 || stat.nlink !== 1) throw Error();
  return readFileSync(file,'utf8');
}

async function stdin() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    if ((size += chunk.length) > 32768) throw Error();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function infer(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  const digest = hash.digest('hex');
  const qwen3 = digest === '9465e63a22add5354d9bb4b99e90117043c7124007664907259bd16d043bb031';
  if (!qwen3 && digest !== '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db') throw Error();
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
    for (const task of tasks()) answers.push(await play(task,choose));
    return {version,answers};
  } finally {
    await llama.dispose();
  }
}

async function main([mode, ...args]) {
  if (mode==='run' && args.length===1) return infer(args[0]);
  if (args.length) throw Error();
  if (mode==='tasks') return {version,tasks:tasks()};
  if (mode==='sample') return {version,answers:cases.map(({source,decision},i)=>({
    id:'T'+(i+1),tool:source,decision
  }))};
  if (!['score','gate','action'].includes(mode)) throw Error();
  const result = grade(readAnswers(mode==='action' ? actionInput() : await stdin()));
  const passed = result.joint>=27 && result.unsupportedYes===0;
  if (mode!=='score' && !passed) process.exitCode=1;
  return {version,...result,passed};
}

try {
  console.log(JSON.stringify(await main(process.argv.slice(2))));
} catch {
  console.error('Invalid input or unavailable local model. See BENCHMARK.md for v2 commands and file requirements.');
  process.exitCode=2;
}
