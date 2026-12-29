import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkHandoff,wooHandoff,handoffMarkdown} from './handoff.mjs';
import {sampleHandoff,scenarios} from './handoff-demo.mjs';
import {readWooBasket} from './handoff-browser.mjs';

const clock=Math.floor(Date.now()/1000);
const expected = {
  same:'MATCH view',variant:'DIFF view variant',empty:'DIFF view empty',fees:'DIFF store fee,discount',
  pickup:'DIFF view delivery',loading:'REVIEW view unsettled',market:'REVIEW view context',
  basis:'REVIEW view basis',expired:'REVIEW agent freshness',missing:'REVIEW view quote',
  count:'DIFF view quantity,items,total',coupon:'DIFF store promotion,discount,total'
};
const dir=mkdtempSync(join(tmpdir(),'handoff-'));
const file=join(dir,'example.json');
const spawn=(program,args=[],options={})=>spawnSync(process.execPath,[program,...args],{encoding:'utf8',...options});
const requests=[{id:1,method:'initialize',params:{protocolVersion:'2025-11-25'}},{method:'notifications/initialized'}];
assert.deepEqual(scenarios.map(x=>x[0]),Object.keys(expected));
for(const [id] of scenarios){
  const input=sampleHandoff(id,clock);
  const baseline=JSON.stringify(input);
  const r=checkHandoff(input,clock);
  assert.equal([r.verdict,r.stage,r.fields.join(',')].join(' ').trim(), expected[id],id);
  assert.equal(JSON.stringify(input),baseline);
  assert.equal(r.paymentAuthorized,false);
  assert.equal(r.exitCode,['MATCH','DIFF','REVIEW'].indexOf(r.verdict));
  writeFileSync(file,baseline);
  const cli=spawn('cli.mjs',['handoff',file]);
  assert.equal(cli.status,r.exitCode);
  assert.deepEqual(JSON.parse(cli.stdout),r);
  const ci=spawn('action.mjs',[],{env:{...process.env,GITHUB_WORKSPACE:dir,INPUT_HANDOFF:'example.json',
    INPUT_AGENT:'',INPUT_STORE:'',GITHUB_OUTPUT:join(dir,id)}});
  assert.equal(ci.status,r.exitCode);
  assert.equal(readFileSync(join(dir,id),'utf8'),'verdict='+r.verdict+'\nfields='+r.fields.join(',')+'\n');
  requests.push({id:requests.length,method:'tools/call',params:{name:'check_cart_handoff',arguments:input}});
}
const mcp=spawn('mcp.mjs',[],{input:requests.map(x=>JSON.stringify({jsonrpc:'2.0',...x})).join('\n')+'\n'});
assert.equal(mcp.status,0);
const replies=mcp.stdout.trim().split('\n').slice(1).map(x=>JSON.parse(x).result);
assert.equal(replies.length,scenarios.length);
replies.forEach((r,i)=>assert.deepEqual(r.structuredContent,checkHandoff(requests[i+2].params.arguments,clock)));
const failures=[
  x=>x.store.lines.push(x.store.lines[0]), x=>x.view.lines[0].unit+=1,
  x=>x.view.lines[0].quantity=0, x=>x.view.context.window='other',
  x=>x.view.currency='EUR', x=>x.store.values.tax=null, x=>x.view.values.total++,
  x=>x.store.capturedAt=clock+1,x=>x.store.capturedAt=x.agent.capturedAt-1,
  x=>x.view.state='unknown',x=>x.store.lines[0].variant='pending',
  x=>x.agent.capturedAt=clock-301,x=>x.view.context.taxMode='inclusive',
  x=>x.view.lines[0].quantity=1.1,x=>x.agent.values.items=Number.MAX_SAFE_INTEGER,
  x=>x.store.context.policy='other',x=>x.extra='private-marker',x=>delete x.view
];
for(const mutate of failures){
  const x=sampleHandoff('same',clock);
  mutate(x);
  assert.equal(checkHandoff(x,clock).verdict,'REVIEW');
  assert(!handoffMarkdown(x,clock).includes('private-marker'));
}
const first=sampleHandoff('fees',clock);
first.view={state:'pending'};
assert.equal(checkHandoff(first,clock).stage,'store');
const many=sampleHandoff('same',clock);
for(const point of Object.values(many)){
  point.lines.push({sku:'lid',variant:'plastic',quantity:1,unit:200});
  point.values.items+=200;point.values.total+=200;
}
many.view.lines.reverse();
assert.equal(checkHandoff(many,clock).verdict,'MATCH');
many.view.lines[0].variant='steel';
assert.deepEqual(checkHandoff(many,clock).fields,['variant']);
for(const text of ['{"agent":0,"agent":1}','{"view":"private-marker"}',' '.repeat(65537),'broken']){
  writeFileSync(file,text);
  const cli=spawn('cli.mjs',['handoff',file,'--markdown']);
  assert.equal(cli.status,2);assert.match(cli.stdout,/REVIEW/);assert(!cli.stdout.includes('private-marker'));
}
const {agent}=sampleHandoff('same',clock);
const settings={...agent,products:[{id:'12',sku:'cup',variant:'blue'}],coupon:'trial5',zeroOmissions:['fee']};
const raw={ucp:{version:'2026-04-08',status:'success'},currency:'USD',
  expires_at:new Date(agent.expiresAt*1000).toISOString(),continue_url:'private-marker',
  totals:[['subtotal',2400],['discount',-500],['fulfillment',300],['tax',0],['total',2200]].map(([type,amount])=>({type,amount})),
  line_items:[{item:{id:'12'},quantity:2,totals:[{type:'subtotal',amount:2400}]}],
  discounts:{applied:[{code:'trial5',amount:500}]}};
assert.deepEqual(wooHandoff(raw,settings),agent);
const bad=[
 x=>x.ucp.status='error',x=>x.messages=[{}],x=>x.totals.push(x.totals[0]),
 x=>x.totals.splice(3,1),x=>x.totals[1].amount=500,x=>x.line_items[0].item.id='99',
 x=>x.discounts.applied=[],x=>x.expires_at='expired',x=>x.ucp.version='old',
 x=>x.line_items[0].quantity=0,x=>x.totals[0].amount='2400'
];
for(const mutate of bad){
  const x=structuredClone(raw);mutate(x);
  assert.deepEqual(wooHandoff(x,settings),{state:'unavailable'});
}
assert.equal(wooHandoff(raw,{...settings,zeroOmissions:[]}).state,'unavailable');
assert.equal((await readWooBasket(null,{})).state,'unavailable');
assert.equal((await readWooBasket(null,{...settings,layout:'blocks',noTax:true,noFees:true,singleRate:true,service:'Ground'})).state,'unavailable');

// Test the root readiness gate without a browser dependency. The empty marker is
// deliberately present throughout loading and must never be accepted while busy.
const marker={getClientRects:()=>[{}],innerText:'Your cart is empty'};
const area={
  getClientRects:()=>[{}],
  closest:selector=>selector.includes('aria-busy')?area:null,
  querySelectorAll:selector=>selector.includes('cart-empty')?[marker]:[]
};
const fakePage={locator:()=>({evaluate:(fn,layout)=>fn({querySelectorAll:()=>[area]},layout)})};
const policy={...settings,layout:'blocks',singleRate:true,noTax:true,noFees:true,service:'Ground',timeoutMs:550};
globalThis.getComputedStyle=()=>({visibility:'visible'});
try {
  assert.equal((await readWooBasket(fakePage,policy)).state,'unavailable');
  area.closest=()=>null;
  assert.equal((await readWooBasket(fakePage,policy)).state,'empty');
} finally { delete globalThis.getComputedStyle; }
console.log(JSON.stringify({busyControls:2,handoff:scenarios.length,cli:scenarios.length+4,mcp:replies.length,action:scenarios.length,
  reviewControls:failures.length,ucpRejections:bad.length+1}));
