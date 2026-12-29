import {decimal} from './core.mjs';
import {checkHandoff} from './handoff.mjs';

// Narrow adapter for one shipping rate, one fixed coupon and an untaxed USD cart.
// The caller owns navigation. Read only the visible cart, never cookies or storage.
export async function readWooBasket(page, policy) {
  const unavailable = {state:'unavailable'};
  try {
    const {layout, context, expiresAt, products, service, coupon} = policy;
    if (!['blocks','classic'].includes(layout) || policy.singleRate !== true ||
        policy.noFees !== true || policy.noTax !== true || context.taxMode !== 'exclusive' ||
        context.expectedCurrency !== 'USD' || !coupon || !service || !products?.length) return unavailable;
    const root = page.locator('body');
    const capture = () => root.evaluate((body, kind) => {
      const all = (n, sel) => [...n.querySelectorAll(sel)].filter(el =>
        el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
      const text = (n,sel) => {
        const matches = all(n,sel);
        return matches.length === 1 ? matches[0].innerText.trim() : null;
      };
      const block = kind === 'blocks';
      const area = all(body,block ? '.wp-block-woocommerce-cart' : '.woocommerce');
      if (area.length !== 1) return null;
      const n = area[0];
      if (n.closest('[aria-busy=true], .is-loading') || all(n,'[aria-busy=true], .is-loading, .wc-block-components-spinner, .blockUI, .woocommerce-error, .wc-block-components-notice-banner.is-error').length) return null;
      const rows = all(n,block ? '.wc-block-cart-items__row' : '.woocommerce-cart-form .cart_item');
      if (!rows.length) {
        const empty = all(n,'h2,h3,.cart-empty,.wc-block-components-notice-banner.is-info .wc-block-components-notice-banner__content').some(x => /^Your cart is (?:currently )?empty[.!]?$/i.test(x.innerText.trim()));
        return empty && !all(n,'.cart_totals,.wc-block-components-totals-footer-item').length ? {empty:true} : null;
      }
      const lines = rows.map(r => {
        const q = all(r,block ? 'input.wc-block-components-quantity-selector__input' : 'input.qty');
        const name = text(r,block ? '.wc-block-components-product-name' : '.product-name');
        const options = block ? all(r,'.wc-block-components-product-details__value') : [];
        if (options.length > 1) throw Error();
        const option = options[0]?.innerText.trim() ?? null;
        const price = selector => {
          const fields = all(r,selector);
          if (fields.length > 1) throw Error();
          return fields[0]?.innerText.trim() ?? null;
        };
        const unit = price(block ? '.wc-block-cart-item__prices .wc-block-formatted-money-amount' : '.product-price .woocommerce-Price-amount');
        const subtotal = price(block ? '.wc-block-cart-item__total .wc-block-formatted-money-amount' : '.product-subtotal .woocommerce-Price-amount');
        return {name,option,unit,subtotal,quantity:q.length===1?q[0].value:null};
      });
      const totals = all(n,block ? '.wc-block-components-totals-item' : '.cart_totals tr');
      const entries = totals.map(row => {
        const label = text(row,block ? '.wc-block-components-totals-item__label' : 'th');
        const amount = text(row,block ? '.wc-block-formatted-money-amount' : '.woocommerce-Price-amount');
        const labelDetail = block ? text(row,'.wc-block-components-chip__text') : text(row,'li label');
        return {label, amount, labelDetail, negative:/[−–-]\s*\$/.test(row.innerText)};
      });
      return {lines,entries};
    },layout);
    let prior;
    const end = Date.now()+Math.min(15000,Math.max(500,policy.timeoutMs ?? 5000));
    while (Date.now() < end) {
      const snapshot = await capture();
      if (snapshot && Date.now() < end && JSON.stringify(snapshot) === prior) {
        const base = {capturedAt:Math.floor(Date.now()/1000),expiresAt,basis:'estimate',context};
        if (snapshot.empty) return {...base,state:'empty'};
        const {lines,entries} = snapshot;
        const blocks = layout === 'blocks';
        const pick = name => {
          const hits = entries.filter(e=>e.label===name);
          if (hits.length !== 1) throw Error();
          return hits[0];
        };
        if (entries.length !== 4) return unavailable;
        const money = (e, negative=false) => {
          if (e.negative !== negative || !/^[−–-]?\$\d+\.\d{2}$/.test(e.amount)) throw Error();
          return decimal(e.amount.split('$')[1],'USD');
        };
        const serviceRow = pick(blocks ? service : 'Shipment');
        if (!blocks && serviceRow.labelDetail !== service+': '+serviceRow.amount) return unavailable;
        const discount = pick(blocks ? 'Discount' : 'Coupon: '+coupon);
        if (blocks && discount.labelDetail !== coupon) return unavailable;
        const values = {items:money(pick('Subtotal')),shipping:money(serviceRow),fee:0,tax:0,
          discount:money(discount,true),total:money(pick(blocks?'Estimated total':'Total'))};
        const observed = lines.map(line => {
          const hit = products.filter(p => blocks ? p.name === line.name && (p.option || null) === line.option
            : (p.option ? p.name+' – '+p.option : p.name) === line.name);
          if (hit.length !== 1 || !/^[1-9]\d*$/.test(line.quantity)) throw Error();
          const [{sku,variant}] = hit;
          const quantity = Number(line.quantity);
          let unit;
          if (line.unit === null && line.subtotal === null && lines.length === 1 && !policy.requireUnitPrices) {
            // Compatibility with single-line 0.6 themes without row prices.
            unit = values.items/quantity;
          } else {
            unit = money({amount:line.unit,negative:false});
            if (money({amount:line.subtotal,negative:false}) !== quantity*unit) throw Error();
          }
          return {sku,variant,quantity,unit};
        });
        const point = {...base,state:'ready',lines:observed,values,currency:'USD'};
        const verified = checkHandoff({agent:point,store:point,view:point},base.capturedAt);
        return verified.verdict === 'MATCH' ? point : unavailable;
      }
      prior = snapshot ? JSON.stringify(snapshot) : undefined;
      await new Promise(resolve => setTimeout(resolve,180));
    }
  } catch { return unavailable; }
  return unavailable;
}
