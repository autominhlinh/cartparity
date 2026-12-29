// An English Cart Block, USD, exclusive tax, two taxable flat rates.
// The test owns the expected values. Never use the response as its own oracle.
import {projectBlocks} from 'cartparity/blocks';
import {decimal} from 'cartparity';

export const offers = {
  Ground: {shipping:300,shippingTax:30,total:2790},
  Express: {shipping:800,shippingTax:80,total:3340}
};
function cents(text) {
  if (typeof text !== 'string' || !/^(0|[1-9]\d{0,10})$/.test(text)) throw Error();
  return Number(text);
}

export function storeCheck(cart, settings) {
  try {
    if (!Object.hasOwn(offers,settings.service)) return 'REVIEW';
    const offer = offers[settings.service];
    const {values,lines} = projectBlocks(cart,settings);
    const rate = cart.shipping_rates[0].shipping_rates.find(r=>r.selected === true);
    const ok = lines.length === 1 && lines[0].quantity === 2 &&
      cents(rate.taxes) === offer.shippingTax && cents(rate.price) === offer.shipping &&
      cents(cart.totals.total_shipping_tax) === offer.shippingTax &&
      values.items === 2400 && values.discount === 300 && values.fee === 150 &&
      values.tax === 210 + offer.shippingTax && values.shipping === offer.shipping &&
      values.total === offer.total;
    return ok ? 'MATCH' : 'DIFF';
  } catch { return 'REVIEW'; }
}

function price(text, expected) {
  if (typeof text !== 'string' || !/^\$\d+\.\d\d$/.test(text)) return 'REVIEW';
  try { return decimal(text.slice(1),'USD') === expected ? 'MATCH' : 'DIFF'; }
  catch { return 'REVIEW'; }
}

export function visibleCheck(panel, service) {
  const unknown = {total:'REVIEW',shipping:'REVIEW'};
  if (!Object.hasOwn(offers,service) || panel?.settled !== true) return unknown;
  const expected = offers[service];
  return {total:price(panel.total,expected.total),shipping:price(panel.shipping,expected.shipping)};
}

// Pass the rate ID configured in the test store, before reading the cart.
export function fixture(service, rateId) {
  return {
    context:{market:'US-CA',buyer:'guest',delivery:service,promotion:'two',window:'trial',
      policy:'shared',taxMode:'exclusive',expectedCurrency:'USD'},
    products:[{sku:'cup-blue',alias:'variant-a',name:'Ceramic cup',options:['Colour: Blue']}],
    coupons:['mugtest','second'],fees:['Handling'],service,rateId
  };
}

// Call after the cart update settles. Read the rendered amounts in one snapshot.
// Do not substitute a client store value for a missing label or amount.
export async function readPanel(page) {
  try {
    const root = page.locator('.wp-block-woocommerce-cart');
    if (await root.count() !== 1) return null;
    return await root.evaluate(cart=>{
      const visible = el=>el?.checkVisibility({opacityProperty:true,visibilityProperty:true}) &&
        el.getClientRects().length > 0 && !el.closest('[hidden]');
      if (!visible(cart) || cart.matches('[aria-busy=true]') ||
          cart.querySelector('[aria-busy=true],.is-loading')) return null;
      const rows = [...cart.querySelectorAll('.wc-block-components-totals-item')].filter(visible);
      const amount = label => {
        const hits = rows.filter(el=>{
          const node = el.querySelector('.wc-block-components-totals-item__label');
          return visible(node) && node.innerText.trim() === label;
        });
        if (hits.length !== 1) return null;
        const prices = [...hits[0].querySelectorAll('.wc-block-formatted-money-amount')].filter(visible);
        return prices.length === 1 ? prices[0].innerText.trim() : null;
      };
      return {settled:true,total:amount('Estimated total'),shipping:amount('Shipping')};
    },undefined,{timeout:5000});
  } catch { return null; }
}

export async function checkShipping(page,cart,settings) {
  const api = storeCheck(cart,settings);
  const {total,shipping} = visibleCheck(await readPanel(page),settings?.service);
  const checks = [api,total,shipping];
  const verdict = checks.includes('DIFF') ? 'DIFF' : checks.includes('REVIEW') ? 'REVIEW' : 'MATCH';
  return {api,total,shipping,verdict};
}
