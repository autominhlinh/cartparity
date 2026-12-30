#!/usr/bin/env node
import {openSync,fstatSync,closeSync,readSync,lstatSync} from 'node:fs';
import {checkHandoff,handoffMarkdown} from './handoff.mjs';
import {labRequest,benchmark} from './shop.mjs';
import {preflight} from './safety.mjs';
import {checkJourney} from './journey.mjs';
import {compare,parseQuote} from './core.mjs';
function read(path){
  if(!lstatSync(path).isFile()) throw Error();
  const fd=openSync(path,'r');
  try{
    const info=fstatSync(fd);
    if(!info.isFile()||info.size>65536) throw Error();
    const buf=Buffer.alloc(65537);
    let offset=0, n;
    while(offset<buf.length&&(n=readSync(fd,buf,offset,buf.length-offset,null))>0) offset+=n;
    if(offset!==info.size) throw Error();
    return parseQuote(new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,offset)));
  }finally{closeSync(fd)}
}
import {start} from './starter.mjs';
const args=process.argv.slice(2);
if(['doctor','verify-fix','undo'].includes(args[0]) ||
    args[0]==='init' && !['playwright','qit'].includes(args[1])){
  process.exitCode=(await import('./kit-cli.mjs')).kitCommand(args);
}else if(['cases','reproduce','export','playground'].includes(args[0])){
  process.exitCode=(await import('./playground.mjs')).playground(args);
}else if(['demo','init'].includes(args[0])){
  process.exitCode=start(args);
}else if(args.length===1&&args[0]==='--version'){
  console.log('0.11.0');
}else if(args.length===1&&args[0]==='--help'){
  console.log('cartparity cases | reproduce ID | export playwright [ID] | playground\ncartparity demo | doctor [--json] | init playwright | init qit\ncartparity init|undo medusa|saleor|vendure|hydrogen|woocommerce|quote [--dry-run]\ncartparity verify-fix EVIDENCE.json [--ci | --json | --html FILE.html]\ncartparity journey TRACE.json\ncartparity handoff BUNDLE.json [--markdown]\ncartparity STORE.json AGENT.json\ncartparity --preflight BEFORE.json CURRENT.json\ncartparity lab catalog | cartparity lab benchmark | cartparity lab REQUEST.json\n0 match | 1 difference | 2 review or invalid input');
}else if(args[0]==='journey'){
  let input;
  try{if(args.length===2) input=read(args[1])}catch{}
  const decision=checkJourney(input);
  console.log(JSON.stringify(decision,null,2));
  process.exitCode=decision.exitCode;
}else if(args[0]==='handoff'){
  let input;
  const markdown=args[2]==='--markdown';
  try{if(args.length===(markdown?3:2)) input=read(args[1])}catch{}
  const now=Math.floor(Date.now()/1000);
  const decision=checkHandoff(input,now);
  console.log(markdown?handoffMarkdown(input,now):JSON.stringify(decision,null,2));
  process.exitCode=decision.exitCode;
}else if(args[0]==='lab'&&args.length===2){
  let result;
  try{result=args[1]==='benchmark'?benchmark():labRequest(args[1]==='catalog'?{op:'catalog'}:read(args[1]))}
  catch{result=labRequest(null)}
  console.log(JSON.stringify(result,null,2));
  process.exitCode=result.error?2:result.correct===false||result.passed===false?1:0;
}else{
  let result;
  try{
    const gate=args[0]==='--preflight';if(gate)args.shift();
    if(args.length!==2) throw Error();
    result=(gate?preflight:compare)(...args.map(read));
  }catch{result={verdict:'REVIEW',exitCode:2,reason:'input',action:'check_two_local_json_files'}}
  console.log(JSON.stringify(result,null,2));
  process.exitCode=result.exitCode;
}
