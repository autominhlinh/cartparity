import {compare,decimal,inspect} from './core.mjs';
const unknown=()=>({verdict:'REVIEW',exitCode:2,reason:'capture',action:'check_cart_and_context'});
function requireValue(condition){if(!condition)throw Error('Unsupported or incomplete cart')}
function validate(q){requireValue(inspect(q).ok);return q}
function mapped(raw,aliases){
  requireValue(typeof raw==='string'&&raw!==''&&Object.hasOwn(aliases,raw));
  return aliases[raw];
}
// Synchronous projection only. Never serialize the raw API response.
export function projectCart(cart,settings){
  const {aliases,context}=settings;
  const t=cart.totals;
  requireValue(settings.method==='flat_rate'&&[settings.coupons,settings.fees].every(n=>n===0||n===1));
  requireValue(Array.isArray(cart.items)&&cart.items.length<=100&&cart.needs_shipping===true&&
    cart.has_calculated_shipping===true&&cart.errors?.length===0&&cart.shipping_rates?.length===1);
  const selected=cart.shipping_rates[0].shipping_rates.filter(rate=>rate.selected===true);
  requireValue(selected.length===1&&selected[0].method_id===settings.method);
  requireValue(Array.isArray(cart.coupons)&&Array.isArray(cart.fees)&&
    cart.coupons.length===settings.coupons&&cart.fees.length===settings.fees);
  const items=cart.items.map(x=>{
    requireValue(Array.isArray(x.variation)&&x.variation.length===0);
    return {sku:mapped(x.sku,aliases),quantity:x.quantity};
  });
  const fields=['total_items','total_shipping','total_fees','total_discount','total_tax','total_price','currency_code','currency_minor_unit'];
  return validate({format:'woo',context,items,totals:Object.fromEntries(fields.map(k=>[k,t[k]]))});
}
// This adapter covers the English classic cart, one shipping service and exclusive tax.
export async function readClassicCart(page,settings){
  const {context,aliases}=settings;
  requireValue(context.expectedCurrency==='USD'&&context.taxMode==='exclusive'&&settings.method==='flat_rate'&&[settings.coupons,settings.fees].every(n=>n===0||n===1));
  requireValue(await page.locator('.woocommerce-cart-form').count()===1);
  const raw=await page.locator('.woocommerce-cart-form').evaluate(form=>{
    const table=document.querySelector('.cart_totals');
    if(!table||document.querySelectorAll('.cart_totals').length!==1)throw Error();
    const money=sel=>Array.from(table.querySelectorAll(sel+' .woocommerce-Price-amount'),el=>el.innerText.trim());
    const rows=Array.from(form.querySelectorAll('.cart_item'),el=>({
      sku:el.querySelector('.remove')?.getAttribute('data-product_sku'),
      quantity:el.querySelector('input.qty')?.value
    }));
    const service=table.querySelector('input.shipping_method:checked, input.shipping_method[type=hidden]');
    return {rows,items:money('.cart-subtotal'),shipping:money('.shipping'),fee:money('.fee'),
      discount:money('.cart-discount'),tax:money('.tax-total'),total:money('.order-total'),
      method:service?.value.split(':')[0],couponRows:table.querySelectorAll('.cart-discount').length,
      feeRows:table.querySelectorAll('.fee').length,variants:form.querySelectorAll('.variation').length};
  },undefined,{timeout:5000});
  requireValue(raw.method===settings.method&&!raw.variants&&raw.couponRows===settings.coupons&&raw.feeRows===settings.fees);
  const amount=(list,count=1,discount=false)=>{
    requireValue(list.length===count&&count<=1);
    if(!count)return 0;
    if(discount)requireValue(/^[-−–]/.test(list[0]));
    const text=discount?list[0].slice(1):list[0];
    requireValue(/^\$(?:\d{1,3}(?:,\d{3})*|\d+)\.\d{2}$/.test(text));
    return decimal(text.slice(1).replaceAll(',',''),'USD');
  };
  const lines=raw.rows.map(x=>{
    requireValue(/^[1-9]\d*$/.test(x.quantity));
    return {sku:mapped(x.sku,aliases),quantity:Number(x.quantity)};
  });
  return validate({format:'quote',context,currency:'USD',lines,values:{
    items:amount(raw.items),shipping:amount(raw.shipping),fee:amount(raw.fee,settings.fees),
    discount:amount(raw.discount,settings.coupons,true),tax:amount(raw.tax),total:amount(raw.total)
  }});
}
// Deliberately take the API snapshot from the caller. No URL or credentials enter the tool.
export async function compareCart(page,cart,settings){
  try{return compare(await readClassicCart(page,settings),projectCart(cart,settings))}
  catch{return unknown()}
}
