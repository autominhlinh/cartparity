#!/usr/bin/env node
import {openSync,fstatSync,closeSync,readSync,lstatSync} from 'node:fs';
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
const args=process.argv.slice(2);
if(args.length===1&&args[0]==='--version'){
  console.log('0.3.0');
}else if(args.length===1&&args[0]==='--help'){
  console.log('cartparity STORE.json AGENT.json\n0 match | 1 difference | 2 review or invalid input');
}else{
  let result;
  try{
    if(args.length!==2) throw Error();
    result=compare(...args.map(read));
  }catch{result={verdict:'REVIEW',exitCode:2,reason:'input',action:'check_two_local_json_files'}}
  console.log(JSON.stringify(result,null,2));
  process.exitCode=result.exitCode;
}
