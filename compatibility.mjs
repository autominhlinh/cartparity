import {scales} from './core.mjs';
import {checkHandoff} from './handoff.mjs';

const locales = new Map([
  ['en-US','USD'],['en-GB','GBP'],['fr-FR','EUR'],['de-DE','EUR'],['vi-VN','VND'],['ja-JP','JPY']
]);
const space = s => s.replace(/[\u00a0\u202f]/g,' ');
function need(value) {
  if (!value) throw Error('Incomplete basket evidence');
}

// Accept the exact shape the selected locale prints, including grouping and precision.
// Reformatting also rejects ambiguous commas, stray signs and leading zeros.
export function localAmount(text, locale, currency) {
  try {
    need(typeof text === 'string' && text.length <= 48 && locales.get(locale) === currency);
    const display = new Intl.NumberFormat(locale,{style:'currency',currency});
    const amount = Number(text.replace(/[^0-9]/g,'') || NaN);
    need(Number.isSafeInteger(amount) && amount <= 1e12);
    need(space(text.trim()) === space(display.format(amount / 10**scales[currency])));
    return amount;
  } catch { return null; }
}

const unavailable = () => ({state:'unavailable'});
// Trusted mapping comes from the operator, never from the cart or agent.
// Each observed row must have exactly one meaning, regardless of position.
export function mapBasket(snapshot, policy, capturedAt = Math.floor(Date.now()/1000)) {
  try {
    const {context,expiresAt,locale,products,labels,zeroOmissions} = policy;
    need(Array.isArray(products) && Array.isArray(labels));
    need(new Set(products.map(p=>JSON.stringify([p.sku,p.variant]))).size === products.length);
    const currency = context.expectedCurrency;
    const money = raw => {
      const amount = localAmount(raw,locale,currency);
      need(amount !== null);
      return amount;
    };
    const one = list => { need(list.length === 1); return list[0]; };
    need(Array.isArray(snapshot.lines) && snapshot.lines.length && snapshot.lines.length <= 100);
    const lines = snapshot.lines.map(row => {
      need(row.name && typeof row.name === 'string' && typeof row.option === 'string');
      const {sku,variant} = one(products.filter(p => p.name === row.name && p.option === row.option));
      need(typeof row.quantity === 'string' && /^[1-9]\d{0,4}$/.test(row.quantity));
      const quantity = Number(row.quantity);
      const unit = money(row.unit);
      need(money(row.subtotal) === unit * quantity);
      return {sku,variant,quantity,unit};
    });
    const values = {};
    const breakdown = {fees:[],taxes:[],coupons:[]};
    const groups = {fee:'fees',tax:'taxes',discount:'coupons'};
    need(Array.isArray(snapshot.entries) && snapshot.entries.length <= 304);
    let delivery;
    for (const row of snapshot.entries) {
      need(typeof row.label === 'string' && row.label && typeof row.amount === 'string' && row.amount.trim());
      const rule = one(labels.filter(r => r.text === row.label));
      const {field,code} = rule;
      need(['items','fee','shipping','tax','discount','total'].includes(field));
      const free = field === 'shipping' && typeof rule.free === 'string' && rule.free && rule.free === row.amount;
      const discount = field === 'discount';
      need(discount === /^[−-]/.test(row.amount));
      const amount = free ? 0 : money(discount ? row.amount.slice(1) : row.amount);
      if (field === 'shipping') {
        need(typeof code === 'string' && code.length);
        delivery = code;
      }
      if (Object.hasOwn(groups,field)) {
        breakdown[groups[field]].push({code,amount});
        values[field] = (values[field] ?? 0) + amount;
      } else {
        need(!Object.hasOwn(values,field));
        values[field] = amount;
      }
    }
    for (const field of ['fee','tax','discount']) {
      if (!Object.hasOwn(values,field)) {
        need(Array.isArray(zeroOmissions) && zeroOmissions.includes(field));
        values[field] = 0;
      }
    }
    const point = {state:'ready',basis:'estimate',capturedAt,expiresAt,context:{...context,delivery},
      currency,lines,values,breakdown};
    need(checkHandoff({agent:point,store:point,view:point},capturedAt).verdict === 'MATCH');
    return point;
  } catch { return unavailable(); }
}

// Annotate the visible text in a custom theme, never a hidden copy of the quote.
export async function readMarkedBasket(page, policy) {
  try {
    const root = page.locator('body');
    const capture = () => root.evaluate(body => {
      const visible = el => {
        if (!el.getClientRects().length || getComputedStyle(el).visibility !== 'visible') return false;
        for (let n=el; n; n=n.parentElement) {
          if (getComputedStyle(n).opacity === '0' || n.hidden || n.getAttribute('aria-hidden') === 'true') return false;
        }
        return true;
      };
      const rows = (el,key) => [...el.querySelectorAll('[data-cp="'+key+'"]')];
      const roots = rows(body,'cart');
      if (roots.length !== 1 || !visible(roots[0])) return null;
      const [cart] = roots;
      if (cart.closest('[aria-busy=true]') || cart.querySelector('[aria-busy=true],[role=alert],.is-loading')) return null;
      const read = (node,fields) => {
        if (!visible(node)) return null;
        const result = {};
        for (const key of fields) {
          const hits = rows(node,key);
          if (hits.length !== 1 || !visible(hits[0])) return null;
          const [one] = hits;
          const value = key === 'quantity' && one.tagName === 'INPUT' ? one.value : one.innerText;
          result[key] = value.trim();
        }
        return result;
      };
      return {
        lines:rows(cart,'item').map(el=>read(el,['name','option','quantity','unit','subtotal'])),
        entries:rows(cart,'entry').map(el=>read(el,['label','amount']))
      };
    });
    const a = await capture();
    if (!a) return unavailable();
    await new Promise(resolve=>setTimeout(resolve,180));
    const b = await capture();
    if (JSON.stringify(a) !== JSON.stringify(b)) return unavailable();
    return mapBasket(b,policy);
  } catch { return unavailable(); }
}
