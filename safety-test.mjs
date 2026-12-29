import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {challenges,clock} from './challenges.mjs';
import {preflight,project} from './safety.mjs';
const cases=challenges();
for(const x of cases){
 const r=preflight(x.before,x.current,clock);
 assert.equal(r.verdict,x.expected,x.title);
 assert.equal(r.paymentAuthorized,false);
 assert.equal(r.exitCode,['MATCH','DIFF','REVIEW'].indexOf(x.expected));
 assert(!/cup|blue|ground|US-OR|guest|basket-a/.test(JSON.stringify(r)));
}
const first=preflight(cases[0].before,cases[0].current,clock);
assert.equal(first.payableDelta,0);
assert.deepEqual(first.changes.map(x=>x.field),['fee','discount']);
const {before:a,current:b}=cases[1];
const invalid=[
 (a,b)=>b.email='private-marker', (a,b)=>b.inventory.push(b.inventory[0]),
 (a,b)=>b.line_items[0].unit_amount++, (a,b)=>b.line_items[0].quantity=1.5,
 (a,b)=>b.inventory[0].stock=-1, (a,b)=>b.totals[1].type='fee',
 (a,b)=>b.totals[3].amount=1, (a,b)=>b.totals[5].amount=0,
 (a,b)=>b.selected_fulfillment_options[0].item_ids=[],
 (a,b)=>b.context.buyer='trade',(a,b)=>b.capturedAt=clock+1,(a,b)=>b.capturedAt=clock-90,
 a=>a.cost.totalAmount.amount='27.001',a=>a.deliveryGroups.nodes.push(a.deliveryGroups.nodes[0]),
 a=>a.cost.totalAmountEstimated=true,a=>a.lines.nodes[0].merchandise.availableForSale=false,
 a=>delete a.adjustments.tax,a=>a.lines.nodes[0].merchandise.id='unknown',
 a=>a.expiresAt=clock+86400,a=>a.lines.nodes[0].merchandise.quantityAvailable=null
];
for(const change of invalid){
 const pair=structuredClone([a,b]);change(...pair);
 assert.equal(preflight(...pair,clock).exitCode,2,change.toString());
}
const x=project(a),y=project(b);
x.products.push({sku:'plate',variant:'small',unit:600,stock:2});
x.quote.lines.push({sku:'plate',quantity:2});
x.quote.values.items+=1200;x.quote.values.total+=1200;
const duplicate=structuredClone(x);duplicate.products[1].variant='blue';
assert.equal(preflight(x,duplicate,clock).exitCode,2);
const z=structuredClone(x);
z.products.reverse();z.quote.lines.reverse();
assert.equal(preflight(x,z,clock).exitCode,0);
z.products[0].unit-=50;z.products[1].unit+=50;
assert.deepEqual(preflight(x,z,clock).changes.map(c=>c.field),['unit','unit']);
assert(preflight(x,y,clock).changes.some(c=>c.field==='removed'));
assert.equal(preflight(a,b,clock+296).verdict,'REVIEW');
const folder=mkdtempSync(join(tmpdir(),'cp-test-'));
const rpc=[{id:1,method:'initialize',params:{protocolVersion:'2025-11-25'}},{method:'notifications/initialized'}];
for(const [i,c] of [cases[0],cases[1],cases[4]].entries()){
 const now=Math.floor(Date.now()/1000);
 const {before,current}=structuredClone(c);
 for(const s of [before,current]){s.capturedAt=now-1;s.expiresAt=now+100}
 for(const [j,f] of [before,current].entries())writeFileSync(join(folder,j+'.json'),JSON.stringify(f));
 const run=spawnSync(process.execPath,['cli.mjs','--preflight',join(folder,'0.json'),join(folder,'1.json')],{encoding:'utf8'});
 assert.equal(run.status,[1,0,2][i]);assert.equal(JSON.parse(run.stdout).verdict,c.expected);
 const act=spawnSync(process.execPath,['action.mjs'],{encoding:'utf8',env:{...process.env,GITHUB_OUTPUT:'',GITHUB_WORKSPACE:folder,INPUT_STORE:'0.json',INPUT_AGENT:'1.json'}});
 assert.equal(act.status,run.status);assert(!/2700|blue|basket-a/.test(act.stdout));
 rpc.push({id:i+2,method:'tools/call',params:{name:'check_checkout_changes',arguments:{before,current}}});
}
const run=spawnSync(process.execPath,['mcp.mjs'],{encoding:'utf8',input:rpc.map(r=>JSON.stringify({jsonrpc:'2.0',...r})).join('\n')+'\n'});
assert.equal(run.status,0);assert.deepEqual(run.stdout.trim().split('\n').slice(1).map(t=>JSON.parse(t).result.structuredContent.exitCode),[1,0,2]);
console.log(JSON.stringify({challenges:cases.length,invalid:invalid.length,multi:4,cli:3,action:3,mcp:3}));
