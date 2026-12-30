import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {compare,parseQuote} from './core.mjs';
import {international,convert,refunds} from './international.mjs';
import {pair,examples} from './cases.mjs';
import {projectCart,compareCart} from './checkout.mjs';
const rows=international();
assert.equal(rows.length,65);
for(const [a,b,v] of rows)assert.equal(compare(a,b).verdict,v);
const refund={paid:1000,previous:400,requested:600,currency:'EUR',scope:'A1'};
for(const [patch,status] of [[{},'MATCH'],[{requested:599},'DIFF'],[{requested:601},'REVIEW'],[{previous:401},'REVIEW'],[{requested:-1},'REVIEW'],[{currency:'JPY'},'REVIEW'],[{scope:'A2'},'REVIEW'],[{requested:1.1},'REVIEW']])
 assert.equal(refunds(refund,{...refund,...patch}).verdict,status);
for(const [v,from,to,n,d,round,expected] of [
 [100,'USD','VND',25000,1,'half-up',25000],[125,'USD','JPY',150,1,'half-even',188],
 [1,'USD','JPY',50,1,'half-even',0],[1,'USD','JPY',50,1,'half-up',1],
 [101,'USD','KWD',1,2,'half-even',505],[1000,'KWD','USD',3,1,'half-up',300],
 [999999999999,'JPY','VND',999999999999,999999999999,'half-up',999999999999]
])assert.equal(convert(v,from,to,n,d,round),expected);
for(const args of [[1,'USD','EUR',1,0,'half-up'],[1,'USD','XXX',1,1,'half-up'],[1,'JPY','JPY',1,1,'floor'],[1e12,'VND','USD',1e12,1,'half-up']])
 assert.throws(()=>convert(...args));
const [store,agent]=pair();
const raw={...store,items:[{sku:'blue',variation:[],quantity:1}],shipping_rates:[{shipping_rates:[{method_id:'flat_rate',selected:true}]}],fees:[],coupons:[],errors:[],needs_shipping:true,has_calculated_shipping:true,billing_address:{label:'synthetic-only'}};
const settings={context:store.context,aliases:{blue:'mug-blue'},method:'flat_rate',fees:0,coupons:0};
assert.deepEqual(projectCart(raw,settings),store);
for(const patch of [{items:[]},{shipping_rates:[]},{fees:[{}]},{has_calculated_shipping:false},{totals:{...raw.totals,total_shipping:null}}])assert.throws(()=>projectCart({...raw,...patch},settings));
assert.equal((await compareCart({},raw,settings)).verdict,'REVIEW');
assert.throws(()=>parseQuote('"'+ 'é'.repeat(35000)+'"'));
const temp=mkdtempSync(join(tmpdir(),'cartparity-check-'));
for(const [index,[file,exit]] of [['store.json',0],['agent.json',1],['../store.json',2],['missing.json',2],['.git/info.json',2]].entries()){
 const output=join(temp,String(index));
 const r=spawnSync(process.execPath,['action.mjs'],{encoding:'utf8',env:{...process.env,GITHUB_WORKSPACE:process.cwd(),INPUT_STORE:'docs/store.json',INPUT_AGENT:file.includes('/')?file:'docs/'+file,GITHUB_OUTPUT:output}});
 assert.equal(r.status,exit);const text=readFileSync(output,'utf8');
 assert(text.includes('verdict='+['MATCH','DIFF','REVIEW'][exit]));
 assert(!/[0-9]|mug-blue/.test(r.stdout+text));
}
const calls=[{id:1,method:'initialize',params:{protocolVersion:'2025-11-25'}},{method:'notifications/initialized'},
 {id:2,method:'tools/list'},...examples().map(({store,agent},i)=>({id:i+3,method:'tools/call',params:{name:'compare_checkout_quotes',arguments:{store,agent}}})),
 {id:20,method:'tools/call',params:{name:'compare_checkout_quotes',arguments:{store,agent,extra:'synthetic-only'}}},
 {id:21,method:'unknown'},{id:22,method:'ping'}];
const r=spawnSync(process.execPath,['mcp.mjs'],{input:'{\n'+'x'.repeat(66000)+'\n'+calls.map(m=>JSON.stringify({jsonrpc:'2.0',...m})).join('\n')+'\n',encoding:'utf8'});
assert.equal(r.status,0);assert(!/synthetic-only|mug-blue/.test(r.stdout));assert.equal(r.stderr,'');
const replies=r.stdout.trim().split('\n').map(v=>JSON.parse(v));
assert.equal(replies[0].error.code,-32700);assert.equal(replies[1].error.code,-32600);
assert.equal(replies[3].result.tools.length,11);
for(const [i,x] of examples().entries())assert.equal(replies[i+4].result.structuredContent.verdict,x.expected);
assert.equal(replies.at(-3).error.code,-32602);assert.equal(replies.at(-2).error.code,-32601);assert.deepEqual(replies.at(-1).result,{});
console.log(JSON.stringify({international:rows.length,refund:8,fx:11,action:5,mcp:14,cart:7}));
