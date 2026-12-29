import {compareBlocks,readBlocks,projectBlocks,fromBlocksView} from './blocks.mjs';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const [host,product,cart]=process.argv.slice(2);
assert(/^127\.0\.0\.1:\d+$/.test(host)&&/^\d+$/.test(product)&&/^\d+$/.test(cart));
const origin='http://'+host;
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
try{
 const ctx=await browser.newContext();
 const page=await ctx.newPage();
 await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 page.setDefaultTimeout(60000);
 const api=async(op='',body)=>{
   const url=origin+'/?rest_route=/wc/store/v1/cart'+op;
   const res=body?await ctx.request.post(url,{headers:{Nonce:nonce},data:body,maxRedirects:0}):await ctx.request.get(url,{maxRedirects:0});
   nonce=res.headers().nonce||nonce;
   if(!res.ok())throw Error(op+' '+res.status()+' '+(await res.json()).code);
   return res.json();
 };
 let nonce;
 await api();
 await api('/add-item',{id:Number(product),quantity:2});
 await api('/apply-coupon',{code:'mugtest'});
 await api('/apply-coupon',{code:'second'});
 const snapshot=await api();
 const rates=snapshot.shipping_rates[0].shipping_rates;
 await page.goto(origin+'/?page_id='+cart,{waitUntil:'domcontentloaded'});

 await page.locator('.wc-block-components-quantity-selector__input').first().waitFor();
 const report=[];
 for(const rate of rates){
   if(!rate.selected){
    await api('/select-shipping-rate',{package_id:0,rate_id:rate.rate_id});
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('.wc-block-components-quantity-selector__input').first().waitFor();
   }
   const actual=await api();
   const settings={context:{market:'US-CA',buyer:'guest',delivery:rate.name,promotion:'two',window:'trial',policy:'shared',taxMode:'exclusive',expectedCurrency:'USD'},
    products:[{sku:'cup-blue',alias:'variant-a',name:'Ceramic cup',options:['Colour: Blue']}],
    coupons:['mugtest','second'],fees:['Handling'],service:rate.name,rateId:rate.rate_id,allowClientRate:true};
   const view=await readBlocks(page,settings).catch(async err=>{
     console.error('visible',await page.locator('.wp-block-woocommerce-cart-order-summary-shipping-block').innerText(),
       await page.evaluate(()=>{const data=window.wp?.data?.select('wc/store/cart')?.getCartData?.();return Object.keys(data||{}).filter(k=>/shipping/i.test(k))}));
     throw err;
   });
   const first=fromBlocksView(view,settings);
   const second=projectBlocks(actual,settings);
   assert.equal(first.values.total,rate.name==='Ground'?2790:3340);
   assert.equal((await compareBlocks(page,actual,settings)).verdict,'MATCH');
   assert.deepEqual(first.values,second.values);
   const changed=structuredClone(actual);
   changed.totals.total_items='2401';changed.totals.total_price=String(first.values.total+1);
   assert.equal((await compareBlocks(page,changed,settings)).verdict,'DIFF');
   changed.items[0].variation[0].value='Red';
   assert.equal((await compareBlocks(page,changed,settings)).verdict,'REVIEW');
   const strict=await compareBlocks(page,actual,{...settings,allowClientRate:false});
   if(view.source==='client-rate')assert.equal(strict.verdict,'REVIEW');
   report.push({method:rate.name,source:view.source,total:first.values.total,strict:strict.verdict});
 }
 assert.equal(report.length,2);
 console.log(JSON.stringify({passed:true,report}));
}finally{await browser.close()}
