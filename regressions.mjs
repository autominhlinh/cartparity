import {compare} from './core.mjs';

const one=[{sku:'cup',quantity:1}];
function quote(values={}, context={}, lines=one) {
  const v={items:1500,shipping:300,fee:0,discount:0,tax:0,...values};
  v.total=v.items+v.shipping+v.fee-v.discount+(context.taxMode==='inclusive'?0:v.tax);
  return {format:'quote',context:{market:'sample',buyer:'guest',delivery:'ground',
    promotion:'pair3',window:'slot1',policy:'shared',taxMode:'exclusive',expectedCurrency:'USD',...context},
    currency:context.expectedCurrency||'USD',lines,values:v};
}
const two=[{sku:'cup',quantity:2}];
const pair=quote({items:3000,discount:300},{},two);
const single=quote();
const taxed=quote({tax:150});
const mixed=[...one,{sku:'tin',quantity:2}];
const mix=quote({items:4500},{},mixed);
const missing=key=>{
  const q=quote();
  delete q.values[key];
  return q;
};
const rows=[];
function scenario(id,title,step,diagnosis,want,expected,observed){
  rows.push({id,title,step,diagnosis,want,expected,observed});
}

// Each pair describes the same intended checkpoint, not two different purchases.
scenario('coupon-threshold','Coupon below minimum','Reduce two cups to one and keep the old $3 discount.','After the edit the subtotal is $15. Revalidate the $30 minimum before showing savings.','DIFF',single,quote({discount:300}));
scenario('coupon-boundary','Exactly at $30','Apply pair3 to two $15 cups.','An inclusive minimum accepts the exact boundary. Check the discount as well as the total.','MATCH',pair,pair);
scenario('coupon-offset','Missing coupon, free shipping','Remove both the $3 discount and the $3 shipping charge.','The total stays $30. Check both adjustments independently.','DIFF',pair,quote({items:3000,shipping:0},{},two));
scenario('double-discount','Discount counted twice','Retry the same fixed coupon after a slow response.','Check whether a retry duplicated a $3 saving.','DIFF',pair,quote({items:3000,discount:600},{},two));
scenario('coupon-expiry','Expired offer','Compare two snapshots across an offer window.','Capture both prices inside one window before comparing.','REVIEW',pair,quote({items:3000},{window:'slot2'},two));
scenario('coupon-policy','Different promotions','Replace pair3 with a different offer at the same price.','First establish whether the buyer accepted the other promotion.','REVIEW',pair,quote({items:3000,discount:300},{promotion:'summer'},two));
scenario('coupon-reload','Reload after removal','Reload the single cup after removing the coupon.','The original $18 should survive a fresh render.','MATCH',single,single);

scenario('shipping-waived','Shipping waiver lost','Reload a free ground shipment with a $3 charge.','Check the free-delivery threshold and selected service.','DIFF',quote({shipping:0}),single);
scenario('shipping-service','Service silently changed','Select express but show the ground price.','Equal prices cannot establish the same service.','REVIEW',single,quote({},{delivery:'express'}));
scenario('shipping-missing','Blank shipping row','Remove the shipping amount while rates load.','Wait for a chosen rate. A missing amount is not zero.','REVIEW',single,missing('shipping'));
scenario('shipping-offset','Shipping moved into a fee','Move $1 from shipping to a packing fee.','Check each label before accepting the unchanged total.','DIFF',single,quote({shipping:200,fee:100}));
scenario('shipping-retry','Repeated delivery selection','Select Ground twice after a refresh.','Shipping should still be charged once.','MATCH',single,single);

scenario('tax-rounding','One cent of tax','Round the tax down by one cent.','Compare per-line and order rounding at the same tax basis.','DIFF',taxed,quote({tax:149}));
scenario('tax-included','Tax inside the price','Change the included tax without changing the total.','Check the tax component even when it is already included.','DIFF',quote({tax:120},{taxMode:'inclusive'}),quote({tax:121},{taxMode:'inclusive'}));
scenario('tax-mode','Incompatible tax basis','Switch from excluding to including tax.','Resolve the display basis before comparing totals.','REVIEW',taxed,quote({tax:150},{taxMode:'inclusive'}));
scenario('tax-unbalanced','Total omits tax','Leave $1.50 tax on screen but drop it from the total.','The arithmetic does not reconcile. Take a settled snapshot.','REVIEW',taxed,{...taxed,values:{...taxed.values,total:1800}});
scenario('zero-decimal','Yen without decimals','Price one cup and delivery in whole yen.','Use integer yen throughout the handoff.','MATCH',quote({},{expectedCurrency:'JPY'}),quote({},{expectedCurrency:'JPY'}));

scenario('quantity-stale','Old quantity after update','Keep one cup in the returned basket after choosing two.','Match the SKU and count before comparing prices.','REVIEW',pair,single);
scenario('variant-swap','Same price, different color','Replace a blue cup with a red one.','Preserve the purchased variant in the SKU.','REVIEW',quote({},{},[{sku:'blue',quantity:1}]),quote({},{},[{sku:'red',quantity:1}]));
scenario('quantity-swap','Reversed counts','Swap the quantities of the two SKUs.','The count of three hides two different line quantities.','REVIEW',mix,quote({items:4500},{},[{sku:'cup',quantity:2},{sku:'tin',quantity:1}]));
scenario('line-order','Reordered lines','Reverse the display order of two items.','Basket identity should survive a sort.','MATCH',mix,quote({items:4500},{},[...mixed].reverse()));
scenario('bulk-tier','Quantity price break','Quote two cups at $15 each after a $1 volume adjustment was agreed.','Recheck the extended line price after changing quantity.','DIFF',quote({items:2900},{},two),quote({items:3000},{},two));

scenario('session-buyer','Guest session changed','Compare the guest cart with a member session.','Use a fresh guest context for both observations.','REVIEW',single,quote({},{buyer:'member'}));
scenario('session-market','New market after redirect','Reopen the cart in another selling region.','Confirm the market before diagnosing a price change.','REVIEW',single,quote({},{market:'north'}));
scenario('update-fee','Handling fee on retry','Refresh a single cup and add a second $1 fee.','Inspect retries for duplicate fee registration.','DIFF',quote({fee:100}),quote({fee:200}));
scenario('update-loading','Unsettled total','Read the footer while the total is still missing.','Wait for the amount itself. A clickable checkout button is insufficient.','REVIEW',single,missing('total'));

scenario('agent-currency','Currency substitution','Use the same numbers in a different currency.','Ask the buyer to confirm currency before comparing amounts.','REVIEW',single,quote({},{expectedCurrency:'CAD'}));
scenario('agent-fee','Undisclosed service fee','Add a $1 service fee to the agent quote.','Surface the new charge before asking for confirmation.','DIFF',single,quote({fee:100}));
scenario('agent-offset','Coupon funds a fee','Add a $1 fee with a matching discount.','The agent total hides two changed amounts.','DIFF',single,quote({discount:100,fee:100}));
scenario('agent-repeat','Repeat the agreed quote','Hand the same two cups and savings to the buyer.','Matching fields only. Never infer permission to pay.','MATCH',pair,pair);

export function catalog(){
  return rows.map(({id,title,want})=>({id,title,want}));
}
export function reproduce(id){
  const row=rows.find(r=>r.id===id);
  if(!row) throw Error('Unknown regression case');
  const {expected,observed,...details}=structuredClone(row);
  const actual=compare(expected,observed);
  return {source:'synthetic',...details,expected,observed,actual,
    passed:actual.verdict===row.want};
}
export function report(id){
  const {title,step,want,actual,diagnosis}=reproduce(id);
  const fields=actual.changes?.map(c=>c.field).join(', ')||actual.field||'none';
  return ['## '+title,'Synthetic replay with CartParity 0.11.0. No live store tested.',
    '1. Run `npx cartparity@0.11.0 reproduce '+id+'`.','2. '+step,
    'Expected detector result **'+want+'**. Observed **'+actual.verdict+'**.',
    'Affected fields or review point — '+fields+'.',diagnosis,
    'For an upstream report, replace this simulation with independently verified versions, steps and observations.'].join('\n\n');
}
export function spec(id){
  const {want,actual}=reproduce(id);
  return `import {test,expect} from '@playwright/test';
import {compare} from 'cartparity';
import {readFileSync} from 'node:fs';

test('${id} detects the recorded synthetic condition', async () => {
  const fixture=JSON.parse(readFileSync(new URL('./fixture.json',import.meta.url)));
  const result=compare(fixture.expected,fixture.observed);
  expect(result.verdict).toBe('${want}');
  expect(result.changes?.map(c=>c.field) ?? [result.field]).toEqual(${JSON.stringify(actual.changes?.map(c=>c.field)??[actual.field])});
  expect(compare(fixture.expected,fixture.expected).verdict).toBe('MATCH');
});
`;
}
