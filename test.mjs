import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {compare,decimal,parseQuote,inspect,amounts} from './core.mjs';
import {compareLocators} from './playwright.mjs';
import {examples,pair} from './cases.mjs';
import './examples/failures/workflow-test.mjs';
import {replay} from './examples/failures/lab.mjs';
assert.equal(Object.keys(replay()).length,4);
console.log('Agent Failure Lab verified four recorded cases and field mutations.');
const samples=examples();
let checked=0;
function verdict(a,b,expected){
  const r=compare(a,b);
  assert.equal(r.verdict,expected);
  assert.equal(r.exitCode,['MATCH','DIFF','REVIEW'].indexOf(expected));
  assert.equal(compare(b,a).verdict,expected);
  assert(!JSON.stringify(r).includes('mug-blue'));
  checked++;
  return r;
}
for(const {store,agent,expected} of samples) verdict(store,agent,expected);
const base=samples[0].store;
const copy=fn=>{const x=structuredClone(base);fn(x);return x};
const [woo,ucp]=pair();
for(const [j,name] of ['store','agent'].entries()){
  const raw=readFileSync(new URL('./docs/'+name+'.json',import.meta.url),'utf8');
  assert.deepEqual(parseQuote(raw),[woo,ucp][j]);
}
verdict(woo,base,'MATCH');
verdict(ucp,samples[1].agent,'MATCH');
const split=verdict(woo,ucp,'DIFF');
assert.equal(split.payableDelta,0);
assert.deepEqual(split.changes.map(c=>c.field),['fee','discount']);
for(const mutate of [
  a=>a[0].totals.total_shipping=null,a=>a[0].totals.currency_minor_unit=0,
  a=>a[0].totals.total_tax='0.5',a=>a[0].totals.total_items='1e3',
  a=>a[1].totals.push({type:'tax',amount:0}),a=>a[1].totals[3].amount=500,
  a=>a[1].totals[3].type='items_discount',a=>a[1].noDiscount=true,
  a=>a[1].status='incomplete',a=>a[1].version='wrong',a=>a[1].totals.splice(2,1),
  a=>a[1].totals[0].type=['subtotal'],a=>a[1].buyer={},a=>a[0].items[0].quantity=0
]){
  const a=pair();mutate(a);verdict(...a,'REVIEW');
}
const no=pair()[1];no.totals.splice(3,1);no.noDiscount=true;no.totals[2].amount=0;
verdict(no,woo,'MATCH');
for(const k of Object.keys(base.context)){
  verdict(base,copy(q=>q.context[k]='different'),'REVIEW');
  verdict(base,copy(q=>delete q.context[k]),'REVIEW');
}
for(const k of amounts){
  for(const n of [null,-1,NaN,1.01,Number.MAX_SAFE_INTEGER,'0',undefined])
    verdict(base,copy(q=>q.values[k]=n),'REVIEW');
}
for(const x of [null,{},[],false,...[
  q=>q.extra='redacted',q=>q.lines=[],q=>q.lines[0].quantity++,q=>q.lines[0].sku='variant',
  q=>q.lines.push(q.lines[0]),q=>q.currency='JPY',q=>q.context.buyer='unknown',
  q=>q.values.total++,q=>q.context.taxMode='unsure'
].map(copy)]) verdict(base,x,'REVIEW');
const two=copy(q=>q.lines.push({sku:'green',quantity:2}));
verdict(two,{...two,lines:[...two.lines].reverse()},'MATCH');
assert.equal(decimal('1.005','KWD'),1005);
assert.equal(decimal('10','VND'),10);
assert.equal(decimal('0.10','USD'),10);
for(const bad of ['-1','1.001','1e3','1,000','NaN',''])assert.throws(()=>decimal(bad,'USD'));
assert.throws(()=>decimal('2.0','JPY'));
for(const bad of ['{"a":1,"a":2}','{"a":0,"\\u0061":1}','{"a":1.00000000000000001}','1e2','['.repeat(14)+']'.repeat(14),' '.repeat(65537)])assert.throws(()=>parseQuote(bad));
for(let n=1;n<=250;n++){
  const q=copy(q=>{q.values.fee=n;q.values.discount=n});
  assert.equal(verdict(base,q,'DIFF').changes.length,2);
  q.values.total++;
  verdict(base,q,'REVIEW');
}
const tmp=mkdtempSync(join(tmpdir(),'cartparity-'));
let commands=0;
function cli(a,b,exit){
  const files=[a,b].map((value,i)=>{
    const file=join(tmp,i+'.json');writeFileSync(file,typeof value==='string'?value:JSON.stringify(value));return file;
  });
  const r=spawnSync(process.execPath,['cli.mjs',...files],{encoding:'utf8'});
  assert.equal(r.status,exit);assert.equal(JSON.parse(r.stdout).exitCode,exit);
  assert(!r.stdout.includes(tmp)&&!r.stdout.includes('redacted'));assert.equal(r.stderr,'');commands++;
}
cli(woo,base,0);cli(woo,ucp,1);cli(base,null,2);cli(base,'{',2);cli(base,' '.repeat(65537),2);
cli(base,{...base,extra:'redacted'},2);
const locator=q=>({textContent:async()=>JSON.stringify(q)});
assert.deepEqual(await compareLocators(locator(woo),locator(ucp)),split);
assert.equal((await compareLocators({},{})).exitCode,2);
assert.equal(inspect(base).ok,true);
console.log(JSON.stringify({examples:samples.length,comparisons:checked,cli:commands,locatorControls:2}));
