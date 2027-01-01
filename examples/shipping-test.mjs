import './benchmark-test.mjs';
import './spree-test.mjs';
import {compareUpdate, readUpdate} from './rows.mjs';
import assert from 'node:assert/strict';
import {describeShipping, shippingCases} from '../docs/shipping.mjs';

const fixtures = shippingCases();
const expected = {
  cart:'NO_PRICE', offer:'AVAILABLE', express:'PRICED', standard:'FREE_SELECTED',
  tax:'NO_PRICE', split:'MIXED', credit:'COVERED', partial:'INCOMPLETE', both:'FREE_SELECTED'
};
function check(quote, decision) {
  const before = structuredClone(quote);
  const answer = describeShipping(quote);
  assert.equal(answer.decision, decision);
  assert.equal(answer.paymentAuthorized, false);
  assert.deepEqual(quote, before);
  return answer;
}
for (const [name, {quote}] of Object.entries(fixtures)) {
  const answer = check(quote, expected[name]);
  console.log(name, answer.decision, answer.reason);
}
// A small direct check when the shop contract already fixes the rest of the shape.
const group = fixtures.express.quote.fulfillment.methods[0].groups[0];
const selected = group.options.filter(o => o.id === group.selected_option_id);
assert.equal(selected.length, 1);
assert.deepEqual(selected[0].totals.filter(t => t.type === 'total'), [{type:'total', amount:500}]);
assert.deepEqual(fixtures.express.quote.totals, fixtures.credit.quote.totals);
assert.deepEqual(describeShipping(fixtures.partial.quote).packages, [
  {freeOffered:true, selectedCents:0}, {freeOffered:true, selectedCents:null}
]);

function variant(id, edit, want = 'REVIEW') {
  const {quote} = shippingCases()[id];
  const method = quote.fulfillment.methods[0];
  edit(quote, method, method.groups[0]);
  check(quote, want);
}
variant('standard', (_,m) => m.type = 'pickup', 'PICKUP');
variant('offer', (_,m,g) => g.selected_option_id = null, 'AVAILABLE');
variant('credit', q => q.discounts.applied[0].provisional = true, 'PRICED');
variant('credit', q => delete q.discounts.applied[0].allocations, 'PRICED');
variant('credit', q => q.discounts.applied[0].allocations[0].amount--);
variant('credit', q => q.discounts.applied.push(q.discounts.applied[0]));
variant('credit', q => q.discounts.applied[0].allocations[0].path += ' ', 'PRICED');
variant('standard', (_,m,g) => g.options[0].totals.push({type:'total',amount:0}));
variant('standard', (_,m,g) => g.options[0].totals.length = 0);
variant('standard', (_,m,g) => g.options[0].totals[0].amount = '0');
variant('standard', (_,m,g) => g.options[1].id = 'standard');
variant('standard', (_,m,g) => g.selected_option_id = 'expired');
variant('both', (_,m) => m.groups.length = 1);
variant('both', (_,m,g) => m.groups[1].id = g.id);
variant('both', (_,m,g) => m.groups[1].line_item_ids = g.line_item_ids);
variant('split', (_,m) => {
  const second = m.groups[1];
  second.options.reverse();
  second.options[0].id = second.selected_option_id = 'standard';
  second.options[1].id = 'express';
}, 'MIXED');
variant('express', q => q.totals.at(-1).amount++);
variant('express', q => q.totals.push({type:'total',amount:2800}));
variant('express', (_,m,g) => g.selected_option_id = 'standard');
variant('express', q => q.currency = 'EUR');
variant('express', q => q.fulfillment.methods.push(q.fulfillment.methods[0]));
variant('express', (_,m) => delete m.groups);
for (const bad of [null, {}, {totals:[]}, {currency:'USD', totals:null}]) check(bad, 'REVIEW');

const reference = {currency:'USD', total:3000, shipping:300, discount:300};
const cart = {totals:{currency_code:'USD', currency_minor_unit:2, total_price:'3000',
  total_shipping:'300', total_discount:'300'}, items:[{key:'sample',quantity:2}]};
const origin = 'https://example.invalid';
const makeResponse = (path, status, input, body) => ({
  request:() => ({method:() => 'POST',postDataJSON:() => input}),
  url:() => origin + '/wp-json/wc/store/v1/' + path,
  status:() => status, json:async () => body
});
const change = {key:'sample',quantity:2};
const direct = makeResponse('cart/update-item', 200, change, cart);
assert.deepEqual(await readUpdate(direct,origin,'update-item',change), reference);
assert.equal(await readUpdate(direct,origin,'update-item',{quantity:3}), null);
assert.equal(await readUpdate(direct,origin+'/other','update-item',change), null);
const coupon = {code:'pair3'};
const sub = {path:'/wc/store/v1/cart/apply-coupon', method:'POST', body:coupon};
const ok = {status:200,body:cart};
const batch = (requests,responses) => readUpdate(makeResponse('batch',207,{requests},{responses}),
  origin,'apply-coupon',coupon);
assert.deepEqual(await batch([{...sub,path:'/other'},sub],[{status:400},ok]), reference);
assert.equal(await batch([sub,sub],[ok,ok]), null);
assert.equal(await batch([sub],[{...ok,status:403}]), null);
assert.equal(await batch([sub],[ok,ok]), null);
assert.equal(await batch([{...sub,body:{code:'old'}}],[ok]), null);
assert.equal(await batch([sub],[{status:200,body:{totals:{...cart.totals,total_shipping:null}}}]), null);
const observation = {fixture:reference,update:reference,panel:reference,linked:true,settled:true,enabled:true};
assert.equal(compareUpdate(observation).verdict,'MATCH');
for (const field of ['linked','settled','panel']) assert.equal(compareUpdate({...observation,[field]:null}).verdict,'REVIEW');
assert.equal(compareUpdate({...observation,enabled:false}).verdict,'HOLD');
const wrong = {...reference,shipping:500,discount:500};
assert.deepEqual(compareUpdate({...observation,update:wrong,panel:wrong}).fields,['shipping','discount']);

import {readShipping} from '../docs/shipping.mjs';
function profile(id, source, decision, change = () => {}) {
  const {quote} = shippingCases()[id];
  quote.currency = 'EUR';
  change(quote,quote.fulfillment.methods[0].groups);
  const saved = structuredClone(quote);
  const value = readShipping(quote,{currency:'EUR',source});
  assert.equal(value.decision, decision);
  assert.equal(value.paymentAuthorized,false);
  assert.deepEqual(quote,saved);
  assert.equal(readShipping(quote,{currency:'USD',source}).decision,'REVIEW');
}
const sample = 'ucp-sample';
const store = 'shopware';
function splitFees(q,a,b) {
  delete q.discounts;
  q.totals = [{type:'subtotal',amount:2800},{type:'fulfillment',amount:a},
    {type:'fulfillment',amount:b},{type:'total',amount:2800+a+b}];
}
profile('split',sample,'MIXED',q=>splitFees(q,0,500));
profile('both',sample,'FREE_SELECTED',q=>splitFees(q,0,0));
profile('split',sample,'REVIEW',q=>splitFees(q,100,400));
profile('split',sample,'REVIEW',q=>splitFees(q,500,0));
profile('split',sample,'REVIEW');
profile('split',sample,'REVIEW',(q,g)=>{splitFees(q,0,500);g[1].line_item_ids=g[0].line_item_ids;});
profile('partial',sample,'INCOMPLETE');
profile('partial',sample,'REVIEW',q=>q.totals.push({type:'fulfillment',amount:0}));
profile('both',store,'REVIEW',q=>splitFees(q,0,0));
profile('standard',store,'FREE_SELECTED');
profile('standard',store,'REVIEW',(q,g)=>{g[0].options[0].totals[0].currency='USD';});
profile('standard',store,'REVIEW',q=>q.messages=[{}]);
profile('standard',store,'REVIEW',q=>q.totals.push({type:'fulfillment',amount:0}));
profile('standard','other','REVIEW');
profile('standard',store,'REVIEW',(q,g)=>g[0].options[0].totals.push({type:'fee',amount:100}));
profile('credit',store,'REVIEW');
function merchandise(q) {
  q.totals.find(x=>x.type==='discount').type='items_discount';
  delete q.discounts;
}
profile('express',store,'PRICED',merchandise);
profile('credit',store,'REVIEW',q=>{q.totals.find(x=>x.type==='discount').type='items_discount';});
profile('express',store,'REVIEW',q=>{merchandise(q);q.totals.push({type:'discount',amount:-500});});
profile('express',store,'REVIEW',q=>{merchandise(q);q.totals.at(-1).amount++;});
profile('express',store,'REVIEW',q=>{merchandise(q);q.discounts={applied:[{amount:499,provisional:false}]};});
profile('express',sample,'REVIEW',merchandise);
profile('express',store,'PRICED',q=>{merchandise(q);q.discounts={applied:[{amount:500,provisional:false}]};});
console.log('Shipping profiles and rejection controls passed.');

function addSubtotal(groups, amount) {
  groups[0].options[0].totals.unshift({type:'subtotal',amount});
}
profile('standard',sample,'FREE_SELECTED',(q,g)=>addSubtotal(g,0));
profile('standard',sample,'REVIEW',(q,g)=>addSubtotal(g,1));
profile('standard',store,'REVIEW',(q,g)=>addSubtotal(g,0));
profile('standard',sample,'REVIEW',(q,g)=>{addSubtotal(g,0);addSubtotal(g,0);});
