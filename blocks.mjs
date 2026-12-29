import {compare,decimal,inspect} from './core.mjs';
const need=ok=>{if(!ok)throw Error('Incomplete or unsupported cart')};
const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&
  a.every(x=>typeof x==='string'&&x.length&&b.includes(x))&&new Set(a).size===a.length;
function settings(s){
 need(s.context.taxMode==='exclusive'&&s.context.expectedCurrency==='USD'&&s.context.policy==='shared');
 need(Array.isArray(s.products)&&s.products.length>0&&s.products.length<=100);
 for(const key of ['sku','alias'])need(same(s.products.map(p=>p[key]),s.products.map(p=>p[key])));
 need(Array.isArray(s.coupons)&&same(s.coupons,s.coupons)&&s.coupons.length<=10);
 need(same(s.fees,s.fees)&&s.fees.length<=10&&s.rateId&&s.service);
}
function result(lines,values,context){
 const q={format:'quote',currency:'USD',context,lines,values};
 need(inspect(q).ok);
 return q;
}
export function projectBlocks(cart,s){
 settings(s);
 const t=cart.totals;
 need(cart.errors?.length===0&&cart.has_calculated_shipping===true&&cart.needs_shipping===true&&
      cart.shipping_rates?.length===1&&t.currency_code==='USD'&&t.currency_minor_unit===2);
 const selected=cart.shipping_rates[0].shipping_rates.filter(x=>x.selected===true);
 need(selected.length===1&&selected[0].rate_id===s.rateId&&selected[0].name===s.service);
 need(same(cart.coupons.map(c=>c.code),s.coupons)&&same(cart.fees.map(f=>f.name),s.fees));
 const lines=cart.items.map(row=>{
   const product=s.products.find(p=>p.sku===row.sku);
   need(product&&same(row.variation.map(v=>v.attribute+': '+v.value),product.options));
   return {sku:product.alias,quantity:row.quantity};
 });
 const amount=k=>{
  need(typeof t[k]==='string'&&/^(0|[1-9]\d{0,12})$/.test(t[k]));
  return Number(t[k]);
 };
 return result(lines,{items:amount('total_items'),shipping:amount('total_shipping'),fee:amount('total_fees'),
   discount:amount('total_discount'),tax:amount('total_tax'),total:amount('total_price')},s.context);
}
function usd(text,discount=false){
 need(typeof text==='string');
 if(discount){need(/^[-–−]/.test(text));text=text.slice(1)}
 need(/^\$(?:\d{1,3}(?:,\d{3})*|\d+)\.\d{2}$/.test(text));
 return decimal(text.slice(1).replaceAll(',',''),'USD');
}
export function fromBlocksView(view,s){
 settings(s);
 need(view.service===s.service&&view.rateId===s.rateId&&same(view.coupons,s.coupons));
 need(same(view.fees.map(f=>f.label),s.fees));
 const lines=view.rows.map(row=>{
   const hits=s.products.filter(p=>p.name===row.name&&same(p.options,row.options));
   need(hits.length===1&&/^[1-9]\d*$/.test(row.quantity));
   return {sku:hits[0].alias,quantity:Number(row.quantity)};
 });
 need(s.coupons.length>0||view.discount===null);
 return result(lines,{items:usd(view.items),shipping:usd(view.shipping),tax:usd(view.tax),
   discount:s.coupons.length?usd(view.discount,true):0,
   fee:view.fees.reduce((sum,f)=>sum+usd(f.value),0),total:usd(view.total)},s.context);
}
export async function compareBlocks(page,cart,options){
 try{
   const view=await readBlocks(page,options);
   return {...compare(fromBlocksView(view,options),projectBlocks(cart,options)),shippingSource:view.source};
 }
 catch{return {verdict:'REVIEW',exitCode:2,reason:'blocks',action:'check_cart_and_context'}}
}
export async function readBlocks(page,{allowClientRate=false}={}){
 await page.locator('.wc-block-components-quantity-selector__input').first().waitFor({state:'visible',timeout:15000});
 const raw=await page.locator('.wp-block-woocommerce-cart').evaluate(root=>{
  const all=(n,sel)=>[...n.querySelectorAll(sel)];
  const rows=all(root,'.wc-block-cart-items__row').map(n=>({
    name:n.querySelector('.wc-block-components-product-name')?.innerText.trim(),
    quantity:n.querySelector('.wc-block-components-quantity-selector__input')?.value,
    options:(n.querySelector('.wc-block-components-product-metadata')?.innerText||'').split('\n').map(x=>x.trim()).filter(Boolean)
  }));
  const entries=all(root,'.wc-block-components-totals-item').map(n=>({
   label:n.querySelector('.wc-block-components-totals-item__label')?.innerText.trim(),
   values:all(n,'.wc-block-formatted-money-amount').map(x=>x.innerText.trim())
  }));
  const coupons=all(root,'.wc-block-components-chip__text').map(x=>x.innerText.trim());
  const data=window.wp?.data?.select('wc/store/cart')?.getCartData?.();
  const selected=(data?.shippingRates||[]).flatMap(p=>p.shipping_rates||p.shippingRates||[]).filter(r=>r.selected)
    .map(r=>({id:r.rate_id??r.rateId,name:r.name,price:r.price}));
  return {rows,entries,coupons,selected};
 },undefined,{timeout:8000});
 const line=name=>{
  const hits=raw.entries.filter(e=>e.label===name);
  need(hits.length===1&&hits[0].values.length===1);
  return hits[0].values[0];
 };
 need(raw.selected.length===1);
 const rate=raw.selected[0];
 let shipping,source;
 if(raw.entries.some(e=>e.label==='Shipping')){
   shipping=line('Shipping');source='rendered';
 }else{
   need(allowClientRate===true&&typeof rate.price==='string'&&/^\d{1,12}$/.test(rate.price));
   shipping='$'+(Number(rate.price)/100).toFixed(2);source='client-rate';
 }
 const fees=raw.entries.filter(e=>!['Subtotal','Discount','Taxes','Shipping','Estimated total'].includes(e.label))
   .map(e=>{need(e.values.length===1);return {label:e.label,value:e.values[0]}});
 return {rows:raw.rows,service:rate.name,rateId:rate.id,coupons:raw.coupons,fees,items:line('Subtotal'),
   discount:raw.entries.some(e=>e.label==='Discount')?line('Discount'):null,shipping,source,tax:line('Taxes'),total:line('Estimated total')};
}
