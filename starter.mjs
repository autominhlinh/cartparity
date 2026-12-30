import {mkdirSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {journeyCases} from './journey-demo.mjs';
import {checkJourney} from './journey.mjs';

const example=String.raw`import { test, expect } from '@playwright/test';
import { checkWoo, wooReport } from 'cartparity/woo';

const expected = {
  product:'Sample cup', sku:'demo-cup', quantity:1,
  items:3000, discount:300, fee:0, shipping:300, tax:0, total:3000,
  coupon:'cup3', service:'Ground', feeLabel:null
};

test('a missing discount can hide behind free shipping', async ({page}) => {
  const origin='http://127.0.0.1:8091';
  const cart={
    errors:[], items:[{sku:'demo-cup', name:'Sample cup', quantity:1, variation:[]}],
    needs_shipping:true, has_calculated_shipping:true, fees:[],
    coupons:[{code:'cup3', totals:{total_discount:'300'}}],
    shipping_rates:[{shipping_rates:[{name:'Ground',selected:true,price:'300'}]}],
    totals:{currency_code:'USD', currency_minor_unit:2, total_items:'3000',
      total_shipping:'300', total_discount:'300', total_fees:'0', total_tax:'0', total_price:'3000'}
  };
  // Intercept every request. Nothing needs to be listening on the sample port.
  await page.route('**/*', route => {
    const url=route.request().url();
    if (url===origin+'/cart/') return route.fulfill({contentType:'text/html',body:[
      "<main class=\"wp-block-woocommerce-cart\">",
      "<section class=\"wc-block-cart-items__row\">",
      " <span class=\"wc-block-components-product-name\">Sample cup</span>",
      " <input class=\"wc-block-components-quantity-selector__input\" type=\"number\" value=\"1\" aria-label=\"Quantity\">",
      "</section>",
      "<div class=\"wc-block-components-totals-item\"><span class=\"wc-block-components-totals-item__label\">Subtotal</span> <span class=\"wc-block-formatted-money-amount\">$30.00</span></div>",
      "<div class=\"wc-block-components-totals-item\" id=\"coupon\"><span class=\"wc-block-components-totals-item__label\">Discount</span> <span class=\"wc-block-formatted-money-amount\">-$3.00</span> <span class=\"wc-block-components-chip__text\">cup3</span></div>",
      "<div class=\"wc-block-components-totals-item\" id=\"delivery\"><span class=\"wc-block-components-totals-item__label\">Ground</span> <span class=\"wc-block-formatted-money-amount\">$3.00</span></div>",
      "<div class=\"wc-block-components-totals-item\"><span class=\"wc-block-components-totals-item__label\">Estimated total</span> <span class=\"wc-block-formatted-money-amount\">$30.00</span></div>",
      "</main>",
    ].join('\n')});
    if (url===origin+'/wp-json/wc/store/v1/cart') return route.fulfill({json:cart});
    return route.abort();
  });
  await page.goto(origin+'/cart/');
  const capture=()=>checkWoo(page,{origin,environment:'local',expected});
  expect((await capture()).verdict).toBe('MATCH');
  await page.locator('#coupon').evaluate(n=>n.remove());
  await page.locator('#delivery .wc-block-formatted-money-amount').evaluate(n=>n.textContent='$0.00');
  const result=await capture();
  await test.info().attach('cart.html',{body:wooReport(result),contentType:'text/html'});
  expect(result.verdict).toBe('DIFF');
  expect(result.api).toEqual([]);
  expect(result.page).toEqual(['shipping','discount','coupon']);
  await page.locator('#delivery').evaluate(n=>n.hidden=true);
  expect((await capture()).verdict).toBe('REVIEW');
});
`;
const integration=String.raw`import {test,expect} from '@playwright/test';
import {checkWoo,wooReport} from 'cartparity/woo';

// The test owns only this isolated guest cart. Seed the fixture in WOO.md first.
test('the Cart Block honors the sample cup discount',async({page,context})=>{
  const origin=process.env.QIT_SITE_URL;
  if (!origin || !/^http:\/\/(?:localhost|127\.0\.0\.1):[0-9]{1,5}$/.test(origin) ||
      new URL(origin).origin!==origin || process.env.CARTPARITY_LAB!=='disposable')
    throw new Error('Set QIT_SITE_URL to a loopback origin and CARTPARITY_LAB to disposable.');
  await context.route('**/*',r=>{
    const u=new URL(r.request().url());
    if (u.origin!==origin || r.request().method()!=='GET') return r.abort();
    return r.continue();
  });
  // Only use a disposable shop. Do not add addresses or place orders.
  const endpoint=origin+'/wp-json/wc/store/v1/cart';
  const id=Number(process.env.CARTPARITY_PRODUCT_ID);
  if (!Number.isSafeInteger(id) || id<=0) throw new Error('Set CARTPARITY_PRODUCT_ID to the fixture ID.');
  const get=await context.request.get(endpoint,{maxRedirects:0});
  if (!get.ok() || (await get.json()).items?.length!==0) throw new Error('Start from an empty guest cart.');
  const add=await context.request.post(endpoint+'/add-item',{
    maxRedirects:0,headers:{Nonce:get.headers().nonce},data:{id,quantity:1}
  });
  if (!add.ok()) throw new Error('Check the sample product.');
  const apply=await context.request.post(endpoint+'/apply-coupon',{
    maxRedirects:0,headers:{Nonce:add.headers().nonce || get.headers().nonce},data:{code:'test30'}
  });
  if (!apply.ok()) throw new Error('Check the sample coupon.');
  await page.goto(origin+'/cart/',{waitUntil:'domcontentloaded'});
  await page.locator('.wc-block-components-totals-discount').waitFor();
  const expected={product:'Sample cup',sku:'demo-cup',quantity:1,items:3000,shipping:300,
    fee:150,tax:0,discount:300,total:3150,coupon:'test30',service:'Ground',feeLabel:'Handling'};
  let result;
  await expect.poll(async()=>{
    result=await checkWoo(page,{environment:'local',origin,expected});
    return result.verdict;
  },{timeout:25000}).not.toBe('REVIEW');
  await test.info().attach('cart.html',{body:wooReport(result),contentType:'text/html'});
  expect(result.verdict).toBe('MATCH');
});
`;

const format=x=>JSON.stringify(x,null,2)+'\n';
function create(target) {
  if (!['qit','playwright'].includes(target)) throw Error();
  const qit=target==='qit';
  const dir='cartparity-'+target;
  const deps={'cartparity':'0.10.0','@playwright/test':'1.64.0'};
  const reporter=[['list']];
  if (qit) {
    deps['playwright-ctrf-json-reporter']='0.4.0';
    reporter.push(['playwright-ctrf-json-reporter',{outputDir:'results',outputFile:'ctrf.json'}],
      ['blob',{outputDir:'results/blob'}]);
  }
  const files={
    'package.json':format({private:true,type:'module',scripts:{test:'playwright test'},devDependencies:deps}),
    '.gitignore':'node_modules/\nresults/\ntest-results/\nplaywright-report/\n.env*\n',
    'playwright.config.mjs':"import {defineConfig} from '@playwright/test';\nexport default defineConfig("+format({
      testMatch:'cart.spec.mjs',timeout:60000,workers:1,reporter,
      use:{serviceWorkers:'block',trace:'off',screenshot:'off',video:'off'}
    }).trim()+");\n",
    'cart.spec.mjs':qit ? integration : example
  };
  if (qit) files['qit-test.json']=format({
    package:'cartparity/cart-block',package_type:'test',test_type:'e2e',
    requires:{network:false,plugins:['woocommerce']},
    test:{phases:{run:['npm test']},results:{'ctrf-json':'./results/ctrf.json','blob-dir':'./results/blob'}}
  });
  mkdirSync(dir,{mode:0o700});
  for (const [name,text] of Object.entries(files)) writeFileSync(resolve(dir,name),text,{flag:'wx',mode:0o600});
  console.log('Created '+dir+'. Review the files first.\ncd '+dir+
    '\nnpm install --ignore-scripts\nnpx playwright install chromium\n'+
    (qit?'Seed the disposable shop and set the three variables in WOO.md before running npm test.':'npm test'));
  return 0;
}

export function start(args) {
  if (args.length===1 && args[0]==='doctor') {
    const req=createRequire(resolve('cartparity-check.cjs'));
    const has=id=>{try {req.resolve(id);return true} catch {return false}};
    const runtime=Number(process.versions.node.split('.')[0])>=22;
    console.log('Node '+process.versions.node+' · '+(runtime?'OK':'use Node 22 or newer'));
    for (const id of ['cartparity/woo','@playwright/test','playwright-ctrf-json-reporter'])
      console.log(id+' · '+(has(id)?'resolvable':'missing')+(id.includes('ctrf')?' (QIT only)':''));
    console.log('Offline demo needs only Node. Browser and shop availability are untested.');
    return runtime && has('cartparity/woo') && has('@playwright/test') ? 0 : 2;
  }
  if (args.length===1 && args[0]==='demo') {
    const [lost,stable,hidden]=journeyCases();
    const outcomes=[stable,lost,hidden].map(({label,steps,expected})=>{
      const d=checkJourney({steps});
      console.log(d.verdict+'  '+label+(d.first?' at step '+d.first+' ('+d.fields.join(', ')+')':''));
      return d.verdict===expected;
    });
    console.log('Synthetic self-test. Two differences are intentional. Try cartparity init playwright.');
    return outcomes.every(Boolean)?0:1;
  }
  if (args[0]==='init' && args.length===2) {
    try {return create(args[1])} catch {
      console.error('Could not create a new starter. Check the folder and permissions. Existing files are never replaced.');
      return 2;
    }
  }
  console.error('Use demo, doctor, init playwright or init qit.');
  return 2;
}
