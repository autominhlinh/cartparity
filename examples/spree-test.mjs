import assert from 'node:assert/strict';
import {readSpree} from './spree.mjs';
import {readShipping} from '../docs/shipping.mjs';

const row = (type,amount) => ({type,amount});
const cost = n => row('fulfillment',n);
const off = n => row('discount',-n);
const total = n => row('total',n);
const tax = n => row('tax',n);
const option = (id,...totals) => ({id,totals});
const choices = [
  option('free',total(0)),
  option('covered',cost(500),off(500),total(0)),
  option('paid',cost(500),tax(40),total(540))
];
function quote(keys,...prices) {
  const lines = keys.map((_,i) => 'line-'+i);
  const groups = keys.map((key,i) => ({
    id:'parcel-'+i,line_item_ids:[lines[i]],selected_option_id:key,options:structuredClone(choices)
  }));
  return {currency:'USD',ucp:{status:'success',version:'2026-08-25'},status:'ready_for_complete',
    line_items:lines.map(id => ({id,totals:[row('subtotal',1800/keys.length),total(1800/keys.length)]})),totals:[row('subtotal',1800),...prices],
    fulfillment:{methods:[{type:'shipping',id:'shipping',line_item_ids:lines,groups}]}};
}
const fresh = {currency:'USD',fresh:true};
let count = 0;
function check(q,expected,context=fresh) {
  const before = structuredClone(q);
  const result = readSpree(q,context);
  assert.equal(result.decision,expected);
  assert.equal(result.paymentAuthorized,false);
  if (expected === 'REVIEW') assert.deepEqual(result.parcels,[]);
  assert.deepEqual(q,before);
  count++;
  return result;
}
const free = quote(['free'],total(1800));
check(free,'FREE_SELECTED');
check(free,'REVIEW',{currency:'USD'});
check(free,'REVIEW',{...fresh,currency:'EUR'});
check({...free,currency:'EUR'},'FREE_SELECTED',{...fresh,currency:'EUR'});
check(quote(['free','free'],total(1800)),'FREE_SELECTED');
check(quote(['paid'],cost(500),tax(40),total(2340)),'PRICED');
check(quote(['covered'],cost(500),off(500),total(1800)),'COVERED');
const pair = quote(['paid','covered'],cost(1000),off(500),tax(40),total(2340));
assert.deepEqual(check(pair,'MIXED').parcels.map(p => p.total),[540,0]);
for (const change of [
  (q,m,g) => { g.selected_option_id = null; },
  (q,m,g) => { g.selected_option_id = 'expired'; },
  (q,m,g) => { g.options.pop(); g.selected_option_id = 'paid'; },
  (q,m,g) => g.options.push(g.options[0]),
  (q,m,g) => g.options[1].totals.push(total(0)),
  (q,m,g) => { g.options[1].totals[0].currency = 'EUR'; },
  (q,m,g) => { g.options[1].totals[0].amount = 500.5; },
  (q,m,g) => { g.options[1].totals[2].amount = 1; },
  (q,m,g) => { g.id = m.groups[0].id; },
  (q,m,g) => { g.line_item_ids = ['line-0']; },
  (q,m) => m.line_item_ids.pop(),
  q => q.line_items.pop(),
  q => { q.line_items[0].totals[1].amount = 500; },
  q => { q.discounts = {codes:['unsettled'],applied:[{amount:500}]}; },
  q => q.totals.push(tax(40)),
  q => q.totals.push(row('unknown',0)),
  q => q.totals.pop(),
  q => { q.totals = [row('subtotal',1800),cost(500),tax(40),total(2340)]; },
  q => { q.totals = [row('subtotal',1800),cost(1000),off(500),total(2300)]; },
  q => { q.totals[0].amount = Number.MAX_SAFE_INTEGER; },
  q => { q.discounts = {codes:[],applied:[{amount:500,provisional:true}]}; },
  q => { q.messages = [{code:'price_changed'}]; },
  q => { q.status = 'canceled'; },
  q => { q.ucp.status = 'error'; },
  q => { q.ucp.version = 'unknown'; },
]) {
  const q = structuredClone(pair);
  const m = q.fulfillment.methods[0];
  change(q,m,m.groups[1]);
  check(q,'REVIEW');
}

// Reactionary-style Express. The quoted option stays at EUR 15.00.
// A balanced order can still disagree with that option.
const express = quote(['express'],cost(1500),total(2500));
express.currency = 'EUR';
express.line_items = [{id:'line-0'}];
express.totals[0].amount = 1000;
express.fulfillment.methods[0].groups[0].options = [option('standard',total(500)),option('express',total(1500))];
const compare = () => readShipping(express,{currency:'EUR',source:'ucp-sample'}).decision;
assert.equal(compare(),'PRICED');
express.totals[0].amount += 100;
express.totals[1].amount -= 100;
assert.equal(compare(),'REVIEW');
console.log(count+' Spree checks and two Express controls passed.');
