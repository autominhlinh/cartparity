#!/usr/bin/env node
import {checkHandoff} from './handoff.mjs';
import {labRequest} from './shop.mjs';
import {preflight} from './safety.mjs';
import {checkJourney} from './journey.mjs';
import {compare,parseQuote} from './core.mjs';
const version='2025-11-25';
const name='compare_checkout_quotes';
const tool={
  name,title:'Compare checkout quotes',
  description:'Compare two stripped CartParity quotes in integer minor units. Never pass raw carts, payment data, personal information or file paths. A match does not approve payment.',
  inputSchema:{type:'object',properties:{store:{type:'object'},agent:{type:'object'}},required:['store','agent'],additionalProperties:false},
  annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}
};
const gate={name:'check_checkout_changes',title:'Check changes before checkout',
 description:'Compare two stripped CartParity safety snapshots using the server clock. Stop for human confirmation. Never provide private details.',
 inputSchema:{type:'object',properties:{before:{type:'object'},current:{type:'object'}},required:['before','current'],additionalProperties:false},
 annotations:{...tool.annotations,idempotentHint:false}};
const labTool={name:'practice_checkout',title:'Practice in an offline shop',
 description:'Synthetic store only. Start with op catalog. Use quote with id and cart, then judge with decision, or score a set of attempts. Never submit real data.',
 annotations:tool.annotations,
 inputSchema:{type:'object',properties:{op:{type:'string',enum:['catalog','quote','judge','score']},id:{type:'integer',minimum:1,maximum:16},
 cart:{type:'object',properties:{sku:{type:'string'},variant:{type:'string'},quantity:{type:'integer'},delivery:{enum:['ground','express']},coupon:{enum:['none','trail']}},
 required:['sku','variant','quantity','delivery','coupon'],additionalProperties:false},
 decision:{enum:['confirm','requote','refresh','pay']},attempts:{type:'array',items:{type:'object'},minItems:1,maxItems:16}},
 required:['op'],additionalProperties:false}};
const handoffTool={name:'check_cart_handoff',title:'Check the buyer cart',
 description:'Compare a promised cart, a store snapshot and the settled buyer view. Only stripped records. Never send session links or payment information.',
 inputSchema:{type:'object',properties:{agent:{type:'object'},store:{type:'object'},view:{type:'object'}},
 required:['agent','store','view'],additionalProperties:false},annotations:{...tool.annotations,idempotentHint:false}};
const journeyTool={name:'check_checkout_journey',title:'Trace checkout changes',
  description:'Check consecutive settled, stripped checkout steps offline. Use numeric coupon aliases only. Never pass customer information, raw carts or payment details. No result approves payment.',
  inputSchema:{type:'object',properties:{steps:{type:'array',minItems:2,maxItems:24,items:{
    type:'object',properties:{step:{type:'integer',minimum:1,maximum:24},
    event:{enum:['accepted','contact','address','shipping','refresh','retry','confirm']},
    settled:{type:'boolean'},quote:{type:'object'},coupons:{type:'array',maxItems:16,items:{
      type:'object',properties:{id:{type:'integer',minimum:1,maximum:999},amount:{type:'integer',minimum:1}},
      required:['id','amount'],additionalProperties:false}}},
    required:['step','event','settled','quote','coupons'],additionalProperties:false}}},
    required:['steps'],additionalProperties:false},annotations:tool.annotations};
import {catalog,reproduce,report,spec} from './regressions.mjs';
const regressionTools=[
  ['list_regression_cases','List synthetic regression cases and expected outcomes.'],
  ['prepare_test_store','Return the test store plan. No software is installed or started.'],
  ['reproduce_cart_issue','Replay one synthetic case offline. This cannot establish an upstream bug.'],
  ['compare_cart_evidence','Compare stripped local quotes only. Never send private data or payment information.'],
  ['export_regression_test','Return Playwright Test source and a synthetic fixture. No files are written.']
].map(([name,description],i)=>({name,description,annotations:tool.annotations,
  inputSchema:i===3?tool.inputSchema:{type:'object',additionalProperties:false,
    ...(i<2?{properties:{}}:{properties:{id:{type:'string',enum:catalog().map(c=>c.id)}},required:['id']})}}));

function regression(name,args){
  if(!args||typeof args!=='object'||Array.isArray(args))return;
  const n=Object.keys(args).length;
  if(n===0&&name==='list_regression_cases')return {cases:catalog()};
  if(n===0&&name==='prepare_test_store')return {mode:'plan-only',
    requires:['Node 22+ with bundled npm','Chrome or Playwright Chromium','Explicit permission for temporary downloads and a loopback server'],
    command:'npx cartparity@0.11.0 playground',
    expected:['One cup $18','Two cups $33','Apply pair3 $30','Reduce and reload $18','Separate tin $20.50'],
    boundary:'Use only the built-in synthetic shop. Never pay.'};
  if(n===2&&name==='compare_cart_evidence'&&Object.hasOwn(args,'store')&&Object.hasOwn(args,'agent'))
    return compare(args.store,args.agent);
  if(n!==1||!catalog().some(c=>c.id===args.id))return;
  const replay=reproduce(args.id);
  if(name==='reproduce_cart_issue')return replay;
  if(name==='export_regression_test')return {source:spec(args.id),
    fixture:{expected:replay.expected,observed:replay.observed},report:report(args.id),
    command:'npx cartparity@0.11.0 export playwright '+args.id};
}
import {platforms,verifyFix} from './kit.mjs';
const fixTool={
  name:'verify_checkout_fix',title:'Verify a checkout fix',
  description:'Check an observed checkout regression against a fixed reference before and after a change. Use only stripped inputs. No file, network or payment access.',
  inputSchema:{type:'object',additionalProperties:false,required:['platform','expected','before','after'],
    properties:{platform:{type:'string',enum:platforms},
      expected:{type:'object',description:'Independent reference. Use the platform projection in KIT.md.'},
      before:{type:'object',description:'Original failing observation.'},
      after:{type:'object',description:'Retest for the same conditions.'}}},
  annotations:tool.annotations
};
let state='new';
function reply(id,result){process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,result})+'\n')}
function error(id,code,message){process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,error:{code,message}})+'\n')}
function handle(line){
  let msg;
  try{msg=parseQuote(line)}catch{return error(null,-32700,'Invalid JSON or unsupported numbers')}
  if(!msg||msg.jsonrpc!=='2.0'||typeof msg.method!=='string')return error(null,-32600,'Invalid request');
  const {id,method,params}=msg;
  if(id===undefined){
    if(method==='notifications/initialized'&&state==='starting')state='ready';
    return;
  }
  if(!(Number.isSafeInteger(id)||typeof id==='string'&&id.length<=256))return error(null,-32600,'Invalid id');
  if(method==='ping')return reply(id,{});
  if(method==='initialize'&&state==='new'){
    if(typeof params?.protocolVersion!=='string')return error(id,-32602,'Protocol version required');
    state='starting';
    return reply(id,{protocolVersion:version,capabilities:{tools:{listChanged:false}},serverInfo:{name:'cartparity',version:'0.11.0'}});
  }
  if(state!=='ready')return error(id,-32002,'Initialize first');
  if(method==='tools/list')return reply(id,{tools:[tool,gate,labTool,handoffTool,journeyTool,...regressionTools,fixTool]});
  if(method!=='tools/call')return error(id,-32601,'Unknown method');
  const args=params?.arguments;
  if(params?.name===fixTool.name){
    const r=verifyFix(args);
    if(!r.platform)return error(id,-32602,'Expected a known platform and three stripped observations');
    return reply(id,{structuredContent:r,content:[{type:'text',text:JSON.stringify(r)}],isError:false});
  }
  if(regressionTools.some(t=>t.name===params?.name)){
    const result=regression(params.name,args??(args===undefined?{}:null));
    if(!result)return error(id,-32602,'Use the documented arguments only');
    return reply(id,{structuredContent:result,content:[{type:'text',text:JSON.stringify(result)}],isError:false});
  }
  if(params?.name===journeyTool.name){
    const r=checkJourney(args);
    return reply(id,{structuredContent:r,content:[{type:'text',text:JSON.stringify(r)}],isError:false});
  }
  if(params?.name===handoffTool.name){
    const r=checkHandoff(args);
    return reply(id,{structuredContent:r,content:[{type:'text',text:JSON.stringify(r)}],isError:false});
  }
  if(params?.name===labTool.name){
    const r=labRequest(args);
    return reply(id,{structuredContent:r,content:[{type:'text',text:JSON.stringify(r)}],isError:!!r.error});
  }
  if(params?.name===gate.name){
    if(!args||Object.keys(args).length!==2||!['before','current'].every(k=>args[k]&&typeof args[k]==='object'&&!Array.isArray(args[k])))return error(id,-32602,'Provide two stripped snapshots');
    const r=preflight(args.before,args.current);
    return reply(id,{structuredContent:r,content:[{type:'text',text:JSON.stringify(r)}],isError:false});
  }
  if(params?.name!==name||!args||Object.keys(args).length!==2||
    !['store','agent'].every(k=>args[k]&&typeof args[k]==='object'&&!Array.isArray(args[k])&&Buffer.byteLength(JSON.stringify(args[k]))<=65536))
    return error(id,-32602,'Provide store and agent projections only');
  const r=compare(args.store,args.agent);
  reply(id,{structuredContent:r,content:[{type:'text',text:JSON.stringify(r)}],isError:false});
}
let buffer='',skip=false;
process.stdin.setEncoding('utf8');
for await(const chunk of process.stdin){
 const parts=chunk.split('\n');
 for(let i=0;i<parts.length;i++){
   if(!skip)buffer+=parts[i];
   if(Buffer.byteLength(buffer)>65536){buffer='';skip=true}
   if(i===parts.length-1)break;
   if(skip)error(null,-32600,'Request too large');
   else if(buffer.trim())handle(buffer);
   skip=false;buffer='';
 }
}
