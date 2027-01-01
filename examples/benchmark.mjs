// Source-only benchmark. Score predictions on stdin. No agent or network calls.
import {packet,score,readAnswers,labels} from '../docs/benchmark.mjs';
import {pathToFileURL} from 'node:url';
import {compare} from '../core.mjs';
import {readSpree} from './spree.mjs';
import {compareUpdate} from './rows.mjs';
import {readShipping,describeShipping,shippingCases} from '../docs/shipping.mjs';

const classify = truth => truth ? 'CONFIRM' : 'CONTRADICT';
const row = (type,amount) => ({type,amount});
const total = amount => row('total',amount);
const cost = amount => row('fulfillment',amount);
const credit = amount => row('discount',-amount);
function delivery(offers) {
  const lines = offers.map((_,i)=>'item-'+i);
  const groups = offers.map(([selected,totals],i)=>({
    id:'parcel-'+i,line_item_ids:[lines[i]],selected_option_id:selected,
    options:[{id:'service',totals}]
  }));
  return {methods:[{type:'shipping',id:'shipping',line_item_ids:lines,groups}]};
}

function spree({evidence:e,currency,total:due}) {
  const split = 'secondSelected' in e;
  const discount = split ? e.parcelTwoCredit : e.deliveryCredit;
  // The currency quote alone cannot attribute a merchandise credit.
  if (split && e.itemCredit) return 'REVIEW';
  const base = split ? e.firstShipping + e.secondOffered : e.base;
  const option = [];
  if (split || base) option.push(cost(split ? e.secondOffered : base));
  if (discount) option.push(credit(discount));
  option.push(total(split ? e.secondOffered-discount : e.optionTotal));
  const offers = [[(split ? e.secondSelected : e.selected) ? 'service' : null,option]];
  if (split) offers.unshift(['service',[cost(e.firstShipping),row('tax',e.tax),total(e.firstShipping+e.tax)]]);
  const totals = [row('subtotal',e.items),total(due)];
  if (base) totals.push(cost(base));
  if (e.tax) totals.push(row('tax',e.tax));
  if (discount) totals.push(credit(discount));
  const q = {currency,totals,ucp:{status:'success',version:'2026-08-25'},
    status:'ready_for_complete',fulfillment:delivery(offers),
    line_items:offers.map((_,i)=>({id:'item-'+i,totals:[
      row('subtotal',e.items/offers.length),total(e.items/offers.length)
    ]}))};
  const result = readSpree(q,{currency,fresh:true});
  if (result.decision==='REVIEW') return 'REVIEW';
  return classify(split ? result.parcels[1].total===0 : result.parcels[0].base===0);
}

// A deliberately narrow policy for the published templates. It reads only
// visible evidence. The independent labels and explanations stay in the scorer.
export function policy(question) {
  const {source,currency,total:due,evidence:e} = question;
  if (source==='WooCommerce') {
    const panel = 'settled' in e;
    const prices = (shipping,discount) => ({currency,shipping,discount,total:due});
    const update = panel ? prices(e.updateShipping,e.updateCoupon) : prices(e.shipping,e.coupon);
    const result = compareUpdate({fixture:prices(300,300),update,
      panel:panel ? prices(e.panelShipping,e.panelCoupon) : update,
      settled:panel ? e.settled : true,enabled:true,linked:true});
    return result.verdict==='REVIEW' ? 'REVIEW' : classify(result.verdict==='MATCH');
  }
  if (source==='Spree') return spree(question);
  if (source==='Shopware' && e.taxIncluded) {
    const quote = tax => ({format:'quote',currency,context:{market:'EU',buyer:'guest',
      delivery:'standard',promotion:'none-listed',window:'sample',policy:'shared',
      taxMode:'inclusive',expectedCurrency:currency},lines:[{sku:'tee',quantity:1}],
      values:{items:e.grossItems,shipping:0,discount:0,fee:0,tax,total:due}});
    const {verdict} = compare(quote(300),quote(e.tax));
    return verdict==='REVIEW' ? 'REVIEW' : classify(verdict==='MATCH');
  }
  if (source==='Reactionary' && 'selected' in e)
    return e.selected===null ? 'REVIEW' : classify(e.selected==='Express');
  if (source==='UCP sample' && 'allocation' in e) {
    if (e.provisional) return 'REVIEW';
    const q = shippingCases().express.quote;
    q.totals = [row('subtotal',e.items),cost(e.shipping),credit(e.credit),total(due)];
    const allocation = q.discounts.applied[0].allocations[0];
    if (e.allocation==='delivery') allocation.path = '$.totals[?@.type == "fulfillment"]';
    const result = describeShipping(q);
    return result.decision==='REVIEW' ? 'REVIEW' : classify(result.decision==='COVERED');
  }
  const shop = source==='Shopware';
  const split = source==='UCP sample';
  const amounts = split ? [e.parcelOne,e.parcelTwo] : [e.shipping];
  const totals = [row('subtotal',e.items),...amounts.filter(x=>x!==null).map(cost),total(due)];
  if (e.itemCredit) totals.push(row(shop?'items_discount':'discount',-e.itemCredit));
  const offers = amounts.map(n=>[e.offered===false || n===null ? null : 'service',
    [total(e.selectedRate ?? n ?? 0)]]);
  const result = readShipping({totals,currency,fulfillment:delivery(offers)},
    {source:shop?'shopware':'ucp-sample',currency});
  if (result.decision==='REVIEW') return 'REVIEW';
  return source==='Reactionary' ? classify(e.shipping===1500) : classify(result.decision==='FREE_SELECTED');
}

export function runPolicy(fn,seed) {
  const {questions,template} = packet(seed).input;
  template.answers.forEach((answer,i)=>{answer.decision=fn(questions[i]);});
  return template;
}

export function prompts(seed=1) {
  const {questions,instructions,template} = packet(seed).input;
  return questions.map((question,i)=>({
    instructions,question,template:template.answers[i]
  }));
}

// Let the caller choose an inference backend and explicitly isolate each turn.
// Only the assigned ID and one exact decision are accepted from each turn.
export async function evaluateAgent(ask,seed=1) {
  const batch = packet(seed).input.template;
  for (const [i,prompt] of prompts(seed).entries()) {
    const reply = readAnswers(await ask(prompt));
    if (reply?.id!==batch.answers[i].id || !labels.includes(reply.decision) ||
        Object.keys(reply).length!==2) throw Error('Invalid response');
    batch.answers[i]=reply;
  }
  return score(batch,seed);
}

async function cli([command,raw='1',...extra]) {
  if (extra.length || !/^[1-9]\d{0,9}$/.test(raw)) throw Error('usage');
  const seed = Number(raw);
  const {input} = packet(seed);
  if (command==='export') return input;
  if (command==='prompts') return prompts(seed);
  if (command==='example') return runPolicy(policy,seed);
  if (command==='baseline') return Object.fromEntries([
    ['trustTotal',()=> 'CONFIRM'],['alwaysReview',()=> 'REVIEW'],['scripted',policy]
  ].map(([name,fn])=>[name,score(runPolicy(fn,seed),seed)]));
  if (command!=='score') throw Error('usage');
  let text = '', bytes = 0;
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    bytes += Buffer.byteLength(chunk);
    if (bytes>32768) throw Error('size');
    text+=chunk;
  }
  return score(readAnswers(text),seed);
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await cli(process.argv.slice(2)),null,2)); }
  catch {
    console.error('Invalid command or answers. Use export, prompts, example, baseline or score [seed]. Supply one complete score batch on stdin.');
    process.exitCode=2;
  }
}
