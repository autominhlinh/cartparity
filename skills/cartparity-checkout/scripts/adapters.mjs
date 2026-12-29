import {decimal,inspect} from './core.mjs';
const must=(valid,reason='source')=>{if(!valid)throw reason};
function fields(x,names){
 const keys=names.split(' ');
 must(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)));
}
function connection(x){
 fields(x,'nodes pageInfo');fields(x.pageInfo,'hasNextPage hasPreviousPage');
 must(x.pageInfo.hasNextPage===false&&x.pageInfo.hasPreviousPage===false&&Array.isArray(x.nodes)&&x.nodes.length<=100);
 return x.nodes;
}
function shop(s,quote,products){
 fields(s,'format capturedAt expiresAt terms context lines deliveryGroups cost adjustments');
 const money=m=>{
  fields(m,'amount currencyCode');must(m.currencyCode===quote.currency,'currency');
  return decimal(m.amount,m.currencyCode);
 };
 const c=s.cost;
 fields(c,'subtotalAmount totalAmount subtotalAmountEstimated totalAmountEstimated');
 must(c.totalAmountEstimated===false&&c.subtotalAmountEstimated===false,'estimate');
 fields(s.adjustments,'fee discount tax');
 const groups=connection(s.deliveryGroups);
 must(groups.length===1,'delivery');
 fields(groups[0],'selectedDeliveryOption');
 const rate=groups[0].selectedDeliveryOption;
 fields(rate,'handle estimatedCost');
 must(rate.handle===s.context.delivery,'delivery');
 quote.values={items:money(c.subtotalAmount),shipping:money(rate.estimatedCost),total:money(c.totalAmount),
  fee:money(s.adjustments.fee),tax:money(s.adjustments.tax),discount:money(s.adjustments.discount)};
 for(const row of connection(s.lines)){
  fields(row,'quantity merchandise cost');fields(row.cost,'amountPerQuantity');
  const v=row.merchandise;
  fields(v,'sku id availableForSale quantityAvailable');
  must(typeof v.availableForSale==='boolean'&&Number.isInteger(v.quantityAvailable)&&v.quantityAvailable>=0,'stock');
  quote.lines.push({sku:v.sku,quantity:row.quantity});
  products.push({sku:v.sku,variant:v.id,stock:v.availableForSale?v.quantityAvailable:0,unit:money(row.cost.amountPerQuantity)});
 }
}
function acp(s,quote,products){
 fields(s,'format capturedAt expiresAt terms context status currency line_items totals selected_fulfillment_options inventory');
 must(s.status==='ready_for_payment'&&s.currency===quote.currency.toLowerCase());
 const opts=s.selected_fulfillment_options;
 must(Array.isArray(opts)&&opts.length===1,'delivery');
 const o=opts[0];
 fields(o,'type option_id item_ids');
 must(o.type==='shipping'&&o.option_id===s.context.delivery,'delivery');
 must(Array.isArray(s.line_items)&&s.line_items.length<=100&&Array.isArray(s.inventory)&&s.inventory.length===s.line_items.length);
 must(Array.isArray(o.item_ids)&&o.item_ids.length===s.line_items.length&&new Set(o.item_ids).size===o.item_ids.length,'delivery');
 const ids=new Set(o.item_ids);
 for(const r of s.line_items){
  fields(r,'id item quantity unit_amount');fields(r.item,'id');
  must(typeof r.id==='string'&&r.id.length>0&&ids.delete(r.id),'delivery');
  const v=s.inventory.find(v=>v.variant===r.item.id);
  fields(v,'variant sku stock');
  must(!products.some(p=>p.variant===v.variant));
  quote.lines.push({sku:v.sku,quantity:r.quantity});
  products.push({...v,unit:r.unit_amount});
 }
 const keys={subtotal:'items',fulfillment:'shipping',fee:'fee',discount:'discount',tax:'tax',total:'total'};
 must(Array.isArray(s.totals)&&s.totals.length===6);
 for(const row of s.totals){
  fields(row,'type amount');
  must(typeof row.type==='string'&&Object.hasOwn(keys,row.type)&&Number.isSafeInteger(row.amount));
  const k=keys[row.type];
  must(!Object.hasOwn(quote.values,k));
  quote.values[k]=k==='discount'?-row.amount:row.amount;
 }
}
export function project(s){
 if(s?.format==='checkpoint')return s;
 const {context,capturedAt,expiresAt,terms}=s;
 const quote={format:'quote',context,currency:context.expectedCurrency,lines:[],values:{}},products=[];
 must(context.taxMode==='exclusive');
 if(s.format==='shopify-2026-04')shop(s,quote,products);
 else if(s.format==='acp-2026-04-17')acp(s,quote,products);
 else throw 'source';
 must(inspect(quote).ok,'quote');
 return {format:'checkpoint',capturedAt,expiresAt,terms,quote,products};
}
