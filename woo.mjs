// A narrow contract for a single simple product in an English, tax-exclusive Cart Block.
const keys = ['items','shipping','fee','tax','discount','total'];
const fields = [...keys,'product','quantity','coupon','service','feeLabel'];
const money = n => Number.isSafeInteger(n) && n >= 0 && n <= 1e12;
const addsUp = v => v.items + v.shipping + v.fee + v.tax - v.discount === v.total;
const valid = v => keys.every(k => money(v?.[k]));
const review = () => ({verdict:'REVIEW',exitCode:2,api:[],page:[],reason:'incomplete'});
function contract(s) {
  const named = x => typeof x === 'string' && x.length > 0 && x.length <= 128 && x.trim() === x;
  return valid(s) && addsUp(s) && s.items > 0 && s.discount <= s.items &&
    named(s.product) && named(s.sku) && Number.isSafeInteger(s.quantity) && s.quantity > 0 &&
    (s.discount ? named(s.coupon) : s.coupon === null) &&
    (s.shipping ? named(s.service) : s.service === null) &&
    (s.fee ? named(s.feeLabel) : s.feeLabel === null) &&
    ![s.service,s.feeLabel].some(n => ['Subtotal','Discount','Taxes','Estimated total'].includes(n)) &&
    (!s.service || s.service !== s.feeLabel);
}

// This runs inside the browser. Keep raw responses and shopper text here.
async function observe({origin,expected:e}) {
  if (location.origin !== origin || window.top !== window) return null;
  const visible = node => node?.checkVisibility({opacityProperty:true,visibilityProperty:true}) &&
    node.getClientRects().length > 0 && !node.closest('[hidden]');
  const all = (n,q) => [...n.querySelectorAll(q)].filter(visible);
  const one = (n,q) => { const hits=all(n,q); return hits.length === 1 ? hits[0] : null; };
  const cents = n => typeof n === 'string' && /^(0|[1-9]\d{0,12})$/.test(n) ? Number(n) : null;
  function view() {
    const root=one(document,'.wp-block-woocommerce-cart');
    if (!root || root.closest('[aria-busy=true]') ||
        root.querySelector('[aria-busy=true],.is-loading,.is-calculating,.wc-block-components-spinner') ||
        all(root,'.wc-block-components-notice-banner.is-error').length) return null;
    const row=one(root,'.wc-block-cart-items__row');
    if (!row || all(row,'.wc-block-components-product-metadata').some(n=>n.innerText.trim())) return null;
    const name=one(row,'.wc-block-components-product-name')?.innerText.trim();
    const qty=one(row,'.wc-block-components-quantity-selector__input');
    if (!name || !qty || qty.disabled || !/^[1-9]\d*$/.test(qty.value)) return null;
    // Woo renders the visible code with aria-hidden and a separate screen-reader label.
    const chips=all(root,'.wc-block-components-chip__text');
    if (chips.length>1) return null;
    const labels=new Map([['Subtotal','items'],['Discount','discount'],['Taxes','tax'],['Estimated total','total']]);
    if (e.service) labels.set(e.service,'shipping');
    if (e.feeLabel) labels.set(e.feeLabel,'fee');
    const parts={};
    for (const n of all(root,'.wc-block-components-totals-item')) {
      const label=one(n,'.wc-block-components-totals-item__label')?.innerText.trim();
      const key=labels.get(label);
      let text=one(n,'.wc-block-formatted-money-amount')?.innerText.trim();
      if (!key || Object.hasOwn(parts,key) || !text) return null;
      if (key==='discount') {
        if (!/^[-\u2013\u2212]/.test(text)) return null;
        text=text.slice(1);
      }
      if (!/^\$(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)\.\d{2}$/.test(text)) return null;
      parts[key]=cents(text.slice(1).replace(/[.,]/g,'').replace(/^0+(?=\d)/,''));
      if (parts[key]===null) return null;
    }
    if (!Object.hasOwn(parts,'items') || !Object.hasOwn(parts,'total') ||
        (e.service && !Object.hasOwn(parts,'shipping')) || (e.tax && !Object.hasOwn(parts,'tax')) ||
        (e.feeLabel && !Object.hasOwn(parts,'fee')) ||
        Boolean(chips.length)!==Object.hasOwn(parts,'discount')) return null;
    return {shipping:0,fee:0,tax:0,discount:0,...parts,product:name===e.product,quantity:Number(qty.value)===e.quantity,
      coupon:(chips[0]?.innerText.trim() ?? null)===e.coupon,service:true,feeLabel:true};
  }
  const before=view();
  if (!before) return null;
  const res=await fetch(origin+'/wp-json/wc/store/v1/cart',{
    method:'GET',mode:'same-origin',credentials:'same-origin',redirect:'error',cache:'no-store',
    referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)
  });
  if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return null;
  const c=await res.json(), t=c.totals, item=c.items?.[0];
  if (location.origin!==origin || JSON.stringify(before)!==JSON.stringify(view()) ||
      t.currency_code!=='USD' || t.currency_minor_unit!==2 ||
      !Array.isArray(c.errors) || c.errors.length || !Array.isArray(c.items) || c.items.length!==1 ||
      !item.sku || !item.name || !Number.isSafeInteger(item.quantity) || item.quantity<1 ||
      !Array.isArray(item.variation) || item.variation.length ||
      !Array.isArray(c.coupons) || c.coupons.length>1 || !Array.isArray(c.fees) || c.fees.length>1 ||
      c.needs_shipping!==Boolean(e.service)) return null;
  const discount=cents(t.total_discount),fee=cents(t.total_fees),shipping=cents(t.total_shipping);
  if (Boolean(c.coupons.length)!==Boolean(discount) || Boolean(c.fees.length)!==Boolean(fee) ||
      (c.coupons.length && (!c.coupons[0].code || cents(c.coupons[0].totals.total_discount)!==discount)) ||
      (c.fees.length && !c.fees[0].name)) return null;
  let service=null;
  if (e.service) {
    if (!c.has_calculated_shipping || c.shipping_rates.length!==1) return null;
    const selected=c.shipping_rates[0].shipping_rates.filter(r=>r.selected===true);
    if (selected.length!==1 || !selected[0].name || cents(selected[0].price)!==shipping) return null;
    service=selected[0].name;
  } else if (t.total_shipping!==null && shipping!==0) return null;
  return {page:before,api:{items:cents(t.total_items),discount,fee,tax:cents(t.total_tax),
    shipping:e.service?shipping:0,total:cents(t.total_price),product:item.sku===e.sku && item.name===e.product,
    quantity:item.quantity===e.quantity,coupon:(c.coupons[0]?.code??null)===e.coupon,
    feeLabel:(c.fees[0]?.name??null)===e.feeLabel,service:service===e.service}};
}

export async function checkWoo(page, options) {
  try {
    const {origin,expected,environment}=options;
    const u=new URL(origin);
    if (u.origin!==origin || new URL(page.url()).origin!==origin ||
        !(environment==='local' && ['http:','https:'].includes(u.protocol) &&
          ['127.0.0.1','localhost','[::1]'].includes(u.hostname) ||
          environment==='staging' && u.protocol==='https:' && options.authorized===true) ||
        !contract(expected)) return review();
    const safe=Object.fromEntries([...fields,'sku'].map(k=>[k,expected[k]]));
    const read=()=>page.evaluate(observe,{origin,expected:safe});
    const a=await read();
    if (!a || JSON.stringify(a)!==JSON.stringify(await read()) || new URL(page.url()).origin!==origin) return review();
    const changes={};
    for (const key of ['api','page']) {
      const v=a[key];
      if (!valid(v) || fields.slice(6).some(k=>typeof v[k]!=='boolean')) return review();
      changes[key]=fields.filter(k=>keys.includes(k) ? v[k]!==safe[k] : !v[k]);
      if (!addsUp(v)) changes[key].push('arithmetic');
    }
    const diff=changes.api.length+changes.page.length>0;
    return {verdict:diff?'DIFF':'MATCH',exitCode:diff?1:0,...changes};
  } catch { return review(); }
}

export function wooReport(result) {
  const names=[...fields,'arithmetic'];
  const line=side=>names.filter(f=>Array.isArray(result?.[side]) && result[side].includes(f)).join(', ');
  const api=line('api'),page=line('page');
  const verdict=result?.verdict==='MATCH' && result.exitCode===0 && Array.isArray(result.api) &&
    Array.isArray(result.page) && !result.api.length && !result.page.length ? 'MATCH' :
    result?.verdict==='DIFF' && (api || page) ? 'DIFF' : 'REVIEW';
  const help={MATCH:'Both observations agree with the fixture. Stop before payment.',
    DIFF:'Recheck the named fields against the agreed fixture. Keep the original expectations.',
    REVIEW:'Wait for an idle cart. Check the origin, layout, currency and evidence before retrying.'};
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\'">'+
    '<title>CartParity · '+verdict+'</title><style>body{max-width:40em;margin:10vh auto;padding:1em;font:1.1em/1.6 system-ui;color:#18273c}h1{color:#4833af}dt{font-weight:bold}dd{margin:0 0 1em}</style>'+
    '<main><small>CartParity / WooCommerce</small><h1>'+verdict+'</h1><p>'+help[verdict]+'</p>'+
    (verdict==='REVIEW'?'':'<dl><dt>Store API</dt><dd>'+(api||'Matches')+'</dd><dt>Cart Block</dt><dd>'+(page||'Matches')+'</dd></dl>')+'</main></html>';
}
