import assert from 'node:assert/strict';
import {practice} from './agent-kit.mjs';
import {checkHandoff,wooHandoff} from './handoff.mjs';
import {localAmount,mapBasket} from './compatibility.mjs';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const now=Math.floor(Date.now()/1000);
const decide=b=>checkHandoff(b,now);
const valid=practice('same',now);
const {agent}=valid;
function change(fn) {
  const bundle=structuredClone(valid);
  fn(bundle.view,bundle);
  return decide(bundle);
}
const failures=[
  p=>p.lines.push(p.lines[0]), p=>p.lines.reverse().push({...p.lines[0],unit:0}),
  p=>p.breakdown.coupons[1].amount++, p=>p.breakdown.fees[0].amount=-1,
  p=>p.breakdown.coupons[0].code='loyal', p=>delete p.breakdown.taxes,
  p=>p.breakdown.taxes[0].code='not a public alias', p=>p.breakdown.fees.push(null),
  p=>p.breakdown=null, p=>p.breakdown.taxes[0].amount='380',
  p=>p.breakdown.fees[0].code='unknown',p=>p.breakdown.coupons[0].amount=null,
  p=>p.breakdown.coupons[1].amount=200.5, p=>p.lines[0].unit=5,
  p=>p.breakdown.fees[0].note='extra', p=>delete p.breakdown, p=>p.breakdown.coupons=[],
  p=>p.values.shipping=null, p=>p.lines[1].variant='blue', p=>p.lines[0].quantity=10001
];
for (const fn of failures) assert.equal(change(fn).verdict,'REVIEW',String(fn));
assert.equal(change(p=>p.breakdown.coupons.reverse()).verdict,'MATCH');
for(const key of ['fees','coupons','taxes']) {
  const out=change(p=>p.breakdown[key][0].code='local-marker');
  assert.deepEqual(out.fields,[key]);
  assert.equal(out.verdict,'DIFF');
  assert(!JSON.stringify(out).includes('local-marker'));
}
assert.equal(change((p,b)=>{
  for(const x of Object.values(b)){x.context.taxMode='inclusive';x.values.total-=380;}
}).verdict,'MATCH');
assert.deepEqual(change(p=>{p.lines[0].unit+=50;p.lines[1].unit-=100;}).fields,['unit']);
assert.deepEqual(change(p=>p.lines[0].sku='straw').fields,['basket']);

const policy={context:agent.context,expiresAt:agent.expiresAt,capturedAt:now,
  products:agent.lines.map(({sku,variant},i)=>({sku,variant,id:String(i),name:sku,option:variant})),
  coupons:[{raw:'A',code:'welcome'},{raw:'B',code:'loyal'}],zeroOmissions:['shipping'],
  labels:[{text:'Subtotal',field:'items'},{text:'Ground',field:'shipping',code:'free',free:'Free'},
    {text:'Welcome',field:'discount',code:'welcome'},{text:'Member',field:'discount',code:'loyal'},
    {text:'Packing',field:'fee',code:'packing'},{text:'Sales tax',field:'tax',code:'sales'},
    {text:'Total',field:'total'}]};
const record={ucp:{version:'2026-04-08',status:'success'},currency:'USD',
  expires_at:new Date(agent.expiresAt*1000).toISOString(),
  totals:[['subtotal',4200],['discount',-600],['tax',380],['fee',200],['total',4180]].map(([type,amount])=>({type,amount})),
  line_items:agent.lines.map(({quantity,unit},i)=>({quantity,item:{id:String(i)},totals:[{type:'subtotal',amount:unit*quantity}]})),
  discounts:{applied:[{code:'B',amount:200},{code:'A',amount:400}]}};
const projected=wooHandoff(record,policy);
assert.equal(projected.state,'ready');
assert.deepEqual(projected.breakdown.coupons,agent.breakdown.coupons.toReversed());
for(const fn of [
  x=>x.discounts.applied[1].code='other',x=>x.discounts.applied[1].code='B',
  x=>x.discounts.applied[0].amount=201,x=>x.line_items[0].totals[0].amount++,
  x=>x.line_items[0].item.id='1',x=>x.discounts.applied=[]
]){
  const copy=structuredClone(record);
  fn(copy);
  assert.equal(wooHandoff(copy,policy).state,'unavailable');
}
assert.equal(wooHandoff(record,{...policy,zeroOmissions:[]}).state,'unavailable');
const formats=[
 ['en-US','USD','$1,234.56'],['en-GB','GBP','£1,234.56'],
 ['vi-VN','VND','123.456 ₫'],['fr-FR','EUR','1 234,56 €'],
 ['de-DE','EUR','1.234,56 €'],['ja-JP','JPY','￥123,456']
];
let negative=0;
for(const [locale,currency,example] of formats){
  const cfg={...policy,locale,context:{...policy.context,expectedCurrency:currency}};
  const fmt=new Intl.NumberFormat(locale,{style:'currency',currency});
  const amount=v=>fmt.format(v/10**fmt.resolvedOptions().maximumFractionDigits);
  assert.equal(localAmount(example,locale,currency),123456);
  for(const invalid of ['1.234',example+'0',example+'!',example+example,'',null,0,'1e3','-'+example]){
    assert.equal(localAmount(invalid,locale,currency),null);negative++;
  }
  const snapshot={
    lines:agent.lines.map(({quantity,unit,sku,variant})=>({name:sku,option:variant,quantity:String(quantity),
      unit:amount(unit),subtotal:amount(quantity*unit)})),
    entries:cfg.labels.map(({text},i)=>({label:text,amount:[amount(4200),'Free','-'+amount(400),
      '−'+amount(200),amount(200),amount(380),amount(4180)][i]}))
  };
  const point=mapBasket(snapshot,cfg,now);
  assert.deepEqual(point,{...agent,capturedAt:now,context:cfg.context,currency});
  const duplicate = {...cfg.products[0],name:'Different product'};
  assert.equal(mapBasket(snapshot,{...cfg,products:[...cfg.products,duplicate]},now).state,'unavailable');
  for (const fn of [
    p=>p.entries.splice(1,1),p=>p.entries[1].amount='Unavailable',p=>p.entries.push(p.entries[0]),
    p=>p.entries[2].amount=amount(400),p=>p.entries[3].label='mystery',p=>p.lines[0].option='red',
    p=>p.lines[1].quantity='1.0',p=>p.lines[0].unit=amount(1),p=>p.entries[3].amount='-'+amount(1)
  ]){
    const x=structuredClone(snapshot);fn(x);
    assert.deepEqual(mapBasket(x,cfg,now),{state:'unavailable'});negative++;
  }
}
const root=mkdtempSync(join(tmpdir(),'cp-kit-'));
const file=join(root,'basket.json');
const requests=[{id:1,method:'initialize',params:{protocolVersion:'2025-11-25'}},{method:'notifications/initialized'}];
for(const [kind,verdict] of Object.entries({same:'MATCH',swap:'DIFF',credit:'DIFF',partial:'REVIEW'})){
  const input=practice(kind,now);
  writeFileSync(file,JSON.stringify(input));
  const expected=decide(input);
  assert.equal(expected.verdict,verdict);
  const cli=spawnSync(process.execPath,['cli.mjs','handoff',file],{encoding:'utf8'});
  assert.equal(cli.status,expected.exitCode);
  assert.deepEqual(JSON.parse(cli.stdout),expected);
  const action=spawnSync(process.execPath,['action.mjs'],{env:{...process.env,GITHUB_WORKSPACE:root,
    INPUT_AGENT:'',INPUT_STORE:'',INPUT_HANDOFF:'basket.json',GITHUB_OUTPUT:join(root,kind)}});
  assert.equal(action.status,expected.exitCode);
  assert.equal(readFileSync(join(root,kind),'utf8'),'verdict='+verdict+'\nfields='+expected.fields.join(',')+'\n');
  requests.push({id:requests.length,method:'tools/call',params:{name:'check_cart_handoff',arguments:input}});
}
const mcp=spawnSync(process.execPath,['mcp.mjs'],{input:requests.map(x=>JSON.stringify({jsonrpc:'2.0',...x})).join('\n')+'\n',encoding:'utf8'});
assert.equal(mcp.status,0);
const replies=mcp.stdout.trim().split('\n').slice(1).map(s=>JSON.parse(s).result);
assert.equal(replies.length,4);
replies.forEach((r,i)=>assert.deepEqual(r.structuredContent,decide(requests[i+2].params.arguments)));
console.log(JSON.stringify({locales:formats.length,negative,review:failures.length,ucpRejections:7,cli:4,action:4,mcp:4}));
