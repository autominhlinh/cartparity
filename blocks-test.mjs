import assert from 'node:assert/strict';
import {compare} from './core.mjs';
import {projectBlocks,fromBlocksView,compareBlocks} from './blocks.mjs';
const s={context:{market:'US-CA',buyer:'guest',delivery:'ground',promotion:'two',window:'cart',policy:'shared',taxMode:'exclusive',expectedCurrency:'USD'},
 products:[{sku:'cup-blue',alias:'variant-a',name:'Ceramic cup',options:['Colour: Blue']}],
 coupons:['mugtest','second'],fees:['Handling'],service:'Ground',rateId:'flat_rate:1'};
const view={service:'Ground',rateId:'flat_rate:1',coupons:['second','mugtest'],rows:[{name:'Ceramic cup',options:['Colour: Blue'],quantity:'2'}],
 items:'$24.00',discount:'-$3.00',fees:[{label:'Handling',value:'$1.50'}],shipping:'$3.00',tax:'$2.40',total:'$27.90'};
const api={items:[{sku:'cup-blue',variation:[{attribute:'Colour',value:'Blue'}],quantity:2}],errors:[],has_calculated_shipping:true,needs_shipping:true,
 totals:{currency_code:'USD',currency_minor_unit:2,total_items:'2400',total_discount:'300',total_fees:'150',total_shipping:'300',total_tax:'240',total_price:'2790'},
 coupons:[{code:'mugtest'},{code:'second'}],fees:[{name:'Handling'}],shipping_rates:[{shipping_rates:[{selected:true,rate_id:'flat_rate:1',name:'Ground'},{selected:false,rate_id:'flat_rate:2',name:'Express'}]}]};
const actual=fromBlocksView(view,s),expected=projectBlocks(api,s);
assert.equal(compare(actual,expected).verdict,'MATCH');
assert(!JSON.stringify(expected).includes('cup-blue'));
for(const edit of [q=>q.items[0].sku='red',q=>q.items[0].variation[0].value='Red',q=>q.coupons.pop(),q=>q.coupons[1].code='mugtest',
 q=>q.shipping_rates[0].shipping_rates[1].selected=true,q=>q.totals.total_shipping=null,q=>q.totals.total_price='2791',q=>q.errors=['unavailable']]){
 const raw=structuredClone(api);edit(raw);assert.throws(()=>projectBlocks(raw,s));
}
for(const edit of [q=>q.rows[0].options=[],q=>q.total='$27.91',q=>q.discount='$3.00',q=>q.service='Express',q=>q.fees=[],q=>q.coupons=['missing'],q=>q.tax=null]){
 const raw=structuredClone(view);edit(raw);assert.throws(()=>fromBlocksView(raw,s));
}
const drift=structuredClone(view);drift.fees[0].value='$2.50';drift.discount='–$4.00';
assert.equal(compare(actual,fromBlocksView(drift,s)).verdict,'DIFF');
assert.equal((await compareBlocks({},api,s)).verdict,'REVIEW');
console.log(JSON.stringify({match:1,drift:1,rejections:16}));
