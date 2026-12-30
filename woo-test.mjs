import assert from 'node:assert/strict';
import {checkWoo,wooReport} from './woo.mjs';

const expected={product:'Test cup',sku:'sample',quantity:1,coupon:'local-only-code',service:'Ground',feeLabel:'Handling',
  items:3000,shipping:300,discount:300,fee:150,tax:150,total:3300};
const origin='http://127.0.0.1:8085';
const options={origin,expected,environment:'local'};
const record={items:3000,shipping:300,discount:300,fee:150,tax:150,total:3300,
  product:true,quantity:true,coupon:true,service:true,feeLabel:true};
const capture=(api={},page={})=>({api:{...record,...api},page:{...record,...page}});
let calls=0;
const fake=(responses=[capture(),capture()],url=origin)=>({
  url:()=>url+'/cart/',
  evaluate:async(fn,args)=>{
    calls++;
    assert(!Object.hasOwn(args.expected,'private'));
    return responses.shift();
  }
});
for(const patch of [{environment:'other'},{environment:'staging',authorized:true},{origin:'https://store.example'},
  {origin:'http://localhost.evil.invalid'},{origin:'file:///tmp'},{origin:'http://localhost:8085/path'},
  {expected:{...expected,total:1}},{expected:{...expected,sku:''}},{expected:{...expected,quantity:0}}]){
  assert.equal((await checkWoo(fake(undefined,patch.origin),{...options,...patch})).exitCode,2);
}
assert.equal((await checkWoo(fake(undefined,'http://localhost:8085'),options)).exitCode,2);
assert.equal(calls,0);
assert.equal((await checkWoo(fake(),{...options,expected:{...expected,private:'local'}})).exitCode,0);
assert.equal(calls,2);
const stage='https://staging.example';
for(const authorized of [false,true]){
  const result=await checkWoo(fake(undefined,stage),{...options,origin:stage,environment:'staging',authorized});
  assert.equal(result.verdict,authorized?'MATCH':'REVIEW');
}
for (const [first,last] of [[null,null],[capture(),capture({coupon:false})],[capture(),null],
  [capture({tax:null}),capture({tax:null})],[capture({product:null}),capture({product:null})]]){
  assert.equal((await checkWoo(fake([first,last]),options)).verdict,'REVIEW');
}
for(const field of Object.keys(record)){
  for(const side of ['api','page']){
    const data=capture();
    data[side][field]=record[field]===true?false:record[field]+1;
    const result=await checkWoo(fake([data,data]),options);
    assert.equal(result.verdict,'DIFF');
    assert(result[side].includes(field));
    assert.deepEqual(result[side==='api'?'page':'api'],[]);
    assert(!JSON.stringify(result).includes(expected.coupon));
    assert(!wooReport(result).includes(expected.sku));
  }
}
assert(!wooReport({verdict:'DIFF',api:['<script>','tax'],page:['local-only-code']}).includes('<script>'));
assert(!wooReport({verdict:'<script>',api:[expected.coupon]}).includes(expected.coupon));
assert.match(wooReport({verdict:'MATCH'}),/REVIEW/);
console.log('Origin, evidence, independent field changes and HTML allowlist passed');
