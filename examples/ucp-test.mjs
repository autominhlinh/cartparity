import './shipping-test.mjs';
import assert from 'node:assert/strict';
import {inspectFlowers} from './ucp-basket.mjs';

const now = 1800000000;
const totals = n => [{type:'subtotal',amount:n},{type:'total',amount:n}];
const offered = {items:{rose:2,tulip:1},ten:false};
const flowers = {
  ucp:{version:'2026-04-08',status:'success'}, currency:'USD',
  expires_at:new Date((now+300)*1000).toISOString(),
  line_items:[{item:{id:'rose',price:1000},quantity:2,totals:totals(2000)},
    {item:{id:'tulip',price:800},quantity:1,totals:totals(800)}],
  totals:totals(2800),discounts:{}
};

export function flowerControls() {
  let checked = 0;
  function check(mutate, expected, field) {
    const cart = structuredClone(flowers);
    const request = structuredClone(offered);
    mutate(cart,request);
    const before = JSON.stringify(cart);
    const result = inspectFlowers(cart,request,now);
    assert.deepEqual(result,{merchandise:expected,field,handoff:'REVIEW',paymentAuthorized:false});
    assert.equal(JSON.stringify(cart),before);
    checked++;
  }
  check(c=>c.line_items.reverse(),'MATCH','none');
  check((c,r)=>{r.items.rose=1;},'DIFF','quantity');
  check((c,r)=>{delete r.items.tulip;},'DIFF','items');
  check((c,r)=>{r.ten=true;},'DIFF','discount');
  check(c=>{
    c.line_items[0].item.price=950;
    c.line_items[0].totals=totals(1900);
    c.line_items[1].item.price=900;
    c.line_items[1].totals=totals(900);
  },'DIFF','unit');
  for (const mutate of [
    c=>c.line_items[0].quantity++, c=>c.line_items[0].item.id='private-marker',
    c=>c.line_items[0].item.id='tulip', c=>c.totals.pop(), c=>c.totals.push(c.totals[0]),
    c=>c.currency='EUR', c=>c.ucp.version='future', c=>c.ucp.status='error',
    c=>c.messages=[{text:'private-marker'}], c=>c.expires_at='invalid',
    c=>c.expires_at=new Date(now*1000).toISOString(), c=>c.discounts={codes:['TEN']},
    c=>c.discounts={applied:[{code:'TEN',amount:280,provisional:true}],codes:['TEN']},
    c=>c.line_items[0].item.price=1000.5,c=>c.totals[0].amount='2800'
  ]) check(mutate,'REVIEW','evidence');
  return checked;
}
