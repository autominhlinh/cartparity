import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {compareCart,projectCart,readClassicCart} from './checkout.mjs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const [host,product,cart]=process.argv.slice(2);
assert(/^127\.0\.0\.1:\d+$/.test(host)&&/^\d+$/.test(product)&&/^\d+$/.test(cart));
const origin='http://'+host;
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
const scenarios=[];
try{
 for(const qty of [1,2]){
  const ctx=await browser.newContext({javaScriptEnabled:false});
  const page=await ctx.newPage();
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')&&r.request().resourceType()==='document'?r.continue():r.abort());
  page.setDefaultTimeout(45000);
  await page.goto(origin+'/?add-to-cart='+product+'&quantity='+qty);
  await page.goto(origin+'/?page_id='+cart);
  for(const coupon of qty===2?[false,true]:[false]){
   if(coupon){
     await page.fill('#coupon_code','mugtest');
     await Promise.all([page.waitForNavigation(),page.locator('[name=apply_coupon]').click()]);
   }
   const response=await ctx.request.get(origin+'/?rest_route=/wc/store/v1/cart',{maxRedirects:0});
   assert.equal(response.status(),200);
   const raw=await response.json();
   const settings={context:{market:'US-CA',buyer:'guest',delivery:'ground',promotion:coupon?'promo':'none',
    window:'run-1',policy:'shared',taxMode:'exclusive',expectedCurrency:'USD'},aliases:{'mug-blue':'fixture'},method:'flat_rate',fees:qty-1,coupons:Number(coupon)};
   const store=await readClassicCart(page,settings),agent=projectCart(raw,settings);
   assert.equal(store.values.total,coupon?2460:qty===2?2680:1430);
   const matched=await compareCart(page,raw,settings);
   assert.equal(matched.verdict,'MATCH');
   const changed=structuredClone(raw);
   changed.totals.total_items=String(Number(raw.totals.total_items)+1);
   changed.totals.total_price=String(Number(raw.totals.total_price)+1);
   const different=await compareCart(page,changed,settings);
   assert.equal(different.payableDelta,1);
   const missing=structuredClone(raw);missing.totals.total_shipping=null;
   assert.equal((await compareCart(page,missing,settings)).verdict,'REVIEW');
   const calls=[{id:1,method:'initialize',params:{protocolVersion:'2025-11-25'}},{method:'notifications/initialized'},
    {id:2,method:'tools/call',params:{name:'compare_checkout_quotes',arguments:{store,agent}}}];
   const r=spawnSync(process.execPath,[fileURLToPath(new URL('./mcp.mjs',import.meta.url))],{
     input:calls.map(m=>JSON.stringify({jsonrpc:'2.0',...m})).join('\n')+'\n',encoding:'utf8',timeout:10000});
   assert.equal(JSON.parse(r.stdout.trim().split('\n').at(-1)).result.structuredContent.verdict,'MATCH');
   scenarios.push({qty,coupon,amounts:store.values,storeApi:matched.verdict,mcp:'MATCH',mutations:['DIFF','REVIEW']});
  }
  await ctx.close();
 }
 console.log(JSON.stringify({passed:true,scenarios}));
}finally{await browser.close()}
