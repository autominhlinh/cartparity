import assert from 'node:assert/strict';
import {fixture, checkShipping, storeCheck, visibleCheck} from './woo-shipping.mjs';

function sample() {
  return {
    errors:[],has_calculated_shipping:true,needs_shipping:true,
    shipping_rates:[{shipping_rates:[{name:'Ground',rate_id:'flat_rate:1',
      selected:true,price:'300',taxes:'30'}]}],
    coupons:[{code:'second'},{code:'mugtest'}],fees:[{name:'Handling'}],
    items:[{sku:'cup-blue',quantity:2,variation:[{attribute:'Colour',value:'Blue'}]}],
    totals:{currency_code:'USD',currency_minor_unit:2,total_items:'2400',
      total_shipping:'300',total_shipping_tax:'30',total_tax:'240',
      total_discount:'300',total_fees:'150',total_price:'2790'}
  };
}

const expected = fixture('Ground','flat_rate:1');
export function shippingControls() {
  let count = 0;
  for (const [edit,result] of [
    [()=>{},'MATCH'],
    [c=>c.totals.total_shipping_tax='31','DIFF'],
    [c=>c.shipping_rates[0].shipping_rates[0].taxes='35','DIFF'],
    [c=>c.shipping_rates[0].shipping_rates[0].price='301','DIFF'],
    [c=>c.items[0].quantity=1,'DIFF'],
    [c=>c.shipping_rates[0].shipping_rates[0].selected=false,'REVIEW'],
    [c=>c.shipping_rates[0].shipping_rates[0].rate_id='different','REVIEW'],
    [c=>delete c.totals.total_shipping_tax,'REVIEW'],
    [c=>c.totals.currency_code='CAD','REVIEW'],
    [c=>c.totals.total_price='2790 cents','REVIEW'],
    [c=>c.shipping_rates.push(c.shipping_rates[0]),'REVIEW']
  ]) {
    const cart = sample();
    edit(cart);
    const before = structuredClone(cart);
    assert.equal(storeCheck(cart,expected),result);
    assert.deepEqual(cart,before);
    count++;
  }
  const panel = {settled:true,total:'$27.90',shipping:'$3.00'};
  for (const [patch,total,shipping] of [
    [{},'MATCH','MATCH'],
    [{shipping:null},'MATCH','REVIEW'],
    [{shipping:'$3.01'},'MATCH','DIFF'],
    [{shipping:'Free'},'MATCH','REVIEW'],
    [{total:'$27.91'},'DIFF','MATCH'],
    [{settled:false},'REVIEW','REVIEW']
  ]) {
    assert.deepEqual(visibleCheck({...panel,...patch},'Ground'),{total,shipping});
    count++;
  }
  return count;
}

// Optional Playwright control. Use a fresh, blank page with no account or store.
export async function browserControls(page) {
  assert.equal(page.url(),'about:blank');
  const row = (label,price) => `<div class="wc-block-components-totals-item">
    <span class="wc-block-components-totals-item__label">${label}</span>
    <span class="wc-block-formatted-money-amount">${price}</span></div>`;
  const total = row('Estimated total','$27.90');
  const line = row('Shipping','$3.00');
  let checked = 0;
  for (const [content,shipping] of [
    [line,'MATCH'], [row('Shipping','$3.01'),'DIFF'], ['','REVIEW'],
    [line+line,'REVIEW'], [`<div hidden>${line}</div>`,'REVIEW'],
    [`<div style="opacity:0">${line}</div>`,'REVIEW'], [row('Other','$3.00'),'REVIEW']
  ]) {
    await page.setContent(`<main class="wp-block-woocommerce-cart">${content}${total}</main>`);
    const result = await checkShipping(page,sample(),expected);
    assert.deepEqual(result,{api:'MATCH',total:'MATCH',shipping,verdict:shipping});
    checked++;
  }
  return checked;
}

// Run only on an already seeded disposable local guest cart. The middle
// navigation changes one attribute in the response seen by this page.
// No order, payment, store configuration or persisted template changes.
export async function probeFallback(page,cart,settings) {
  const url = new URL(page.url());
  assert.equal(url.protocol,'http:');
  assert.equal(url.hostname,'127.0.0.1');
  assert.ok(!url.username && !url.password && !url.hash);
  assert.ok(/^\/\?page_id=[1-9]\d*$/.test(url.pathname+url.search));
  assert.equal(storeCheck(cart,settings),'MATCH');
  const oldName = 'data-block-name="woocommerce/cart-order-summary-shipping-form-block"';
  const registered = 'data-block-name="woocommerce/cart-order-summary-shipping-block"';
  let edits = 0;
  const rename = async route => {
    const request = route.request();
    if (!request.isNavigationRequest() || request.frame() !== page.mainFrame() ||
        request.method() !== 'GET') return route.fallback();
    const response = await route.fetch({maxRedirects:0});
    const text = await response.text();
    if (response.status() !== 200 || text.split(oldName).length !== 2 || edits !== 0) {
      return route.fulfill({response});
    }
    edits++;
    return route.fulfill({response,body:text.replace(oldName,registered)});
  };
  const matches = target => target.href === url.href;
  const sample = async () => {
    await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:18000});
    await page.locator('.wc-block-components-quantity-selector__input').first().waitFor({timeout:15000});
    await page.waitForFunction(()=>{
      const selector = window.wp?.data?.select('wc/store/cart');
      return selector?.hasFinishedResolution?.('getCartData',[]) === true &&
        document.querySelector('.wc-block-components-totals-footer-item .wc-block-formatted-money-amount');
    },undefined,{timeout:15000});
    await page.waitForLoadState('networkidle',{timeout:8000});
    return checkShipping(page,cart,settings);
  };
  const original = await sample();
  let renamed, restored;
  await page.route(matches,rename);
  try {
    renamed = await sample();
  } finally {
    await page.unroute(matches,rename);
    restored = await sample();
  }
  assert.equal(edits,1,'Expected one legacy fallback marker on the local cart page');
  return {original,renamed,restored};
}
