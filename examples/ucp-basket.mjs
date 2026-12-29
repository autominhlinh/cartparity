// The flower-shop sample provides a merchandise total, not a delivered price.
import {decimal, parseQuote} from 'cartparity';
import {checkHandoff} from 'cartparity/handoff';
import {pathToFileURL} from 'node:url';

const catalog = new Map([['rose',decimal('10.00','USD')],['tulip',decimal('8.00','USD')]]);
const requireField = ok => { if (!ok) throw Error('Missing cart evidence'); };
const exactTotals = (rows, types) => {
  requireField(Array.isArray(rows) && rows.length === types.length);
  const totals = new Map();
  for (const {type,amount} of rows) {
    requireField(types.includes(type) && !totals.has(type) && Number.isSafeInteger(amount));
    totals.set(type,amount);
  }
  return Object.fromEntries(totals);
};

export function inspectFlowers(cart, request, now = Math.floor(Date.now()/1000)) {
  // No independent browser view. No tax, fee or shipping evidence.
  // Keep the full handoff gated even if the merchandise check passes.
  const report = (merchandise,field,handoff = 'REVIEW') => ({
    merchandise, field, handoff, paymentAuthorized:false
  });
  try {
    requireField(cart.ucp.status === 'success' && cart.ucp.version === '2026-04-08');
    requireField(cart.currency === 'USD' && Date.parse(cart.expires_at) > now*1000);
    requireField(cart.messages === undefined || (Array.isArray(cart.messages) && !cart.messages.length));
    const basket = new Map();
    let sum = 0;
    requireField(Array.isArray(cart.line_items) && cart.line_items.length > 0 && cart.line_items.length <= 2);
    for (const row of cart.line_items) {
      const {id,price} = row.item;
      requireField(catalog.has(id) && !basket.has(id));
      requireField(Number.isSafeInteger(row.quantity) && row.quantity > 0 && row.quantity <= 10000);
      requireField(Number.isSafeInteger(price) && price >= 0 && price <= 1e8);
      const line = exactTotals(row.totals,['subtotal','total']);
      requireField(line.subtotal === price*row.quantity && line.total === line.subtotal);
      sum += line.subtotal;
      basket.set(id,{price,quantity:row.quantity});
    }
    const saved = cart.discounts?.applied;
    const discounted = Array.isArray(saved) && saved.length === 1;
    if (discounted) {
      requireField(saved[0].code === 'TEN' && saved[0].provisional === false &&
        saved[0].amount === sum/10 && cart.discounts.codes?.length === 1 && cart.discounts.codes[0] === 'TEN');
    } else requireField(cart.discounts === undefined ||
      (cart.discounts && Object.getPrototypeOf(cart.discounts) === Object.prototype &&
       Object.keys(cart.discounts).length === 0));
    const bill = exactTotals(cart.totals,discounted ? ['subtotal','discount','total'] : ['subtotal','total']);
    requireField(bill.subtotal === sum && bill.total === sum+(bill.discount ?? 0));
    if (discounted) requireField(bill.discount === -saved[0].amount);

    requireField(request.items && Object.getPrototypeOf(request.items) === Object.prototype);
    const expected = Object.entries(request.items);
    requireField(expected.length > 0 && expected.every(([id,q])=>catalog.has(id) &&
      Number.isSafeInteger(q) && q>0 && q<=10000) && typeof request.ten === 'boolean');
    if (expected.length !== basket.size || expected.some(([id])=>!basket.has(id))) return report('DIFF','items');
    if (expected.some(([id,q])=>basket.get(id).quantity !== q)) return report('DIFF','quantity');
    if (expected.some(([id])=>basket.get(id).price !== catalog.get(id))) return report('DIFF','unit');
    if (discounted !== request.ten) return report('DIFF','discount');
    // The fictional agent promises free pickup, no fee and no tax. Only the
    // agent can make that promise. Preserve absent fields on the store side.
    const context = {market:'US',buyer:'guest',delivery:'pickup',promotion:discounted?'ten':'standard',
      window:'flowers',policy:'shared',taxMode:'exclusive',expectedCurrency:'USD'};
    const evidence = {state:'ready',currency:'USD',basis:'estimate',context,capturedAt:now,expiresAt:now+120};
    const lines = expected.map(([sku,quantity])=>({sku,variant:'single',quantity,unit:catalog.get(sku)}));
    const items = lines.reduce((s,line)=>s+line.unit*line.quantity,0);
    const discount = request.ten ? items/10 : 0;
    const agent = {...evidence,lines,values:{items,discount,total:items-discount,shipping:0,tax:0,fee:0}};
    const store = {...evidence,expiresAt:Math.min(now+120,Math.floor(Date.parse(cart.expires_at)/1000)),
      lines:[...basket].map(([sku,row])=>({sku,variant:'single',quantity:row.quantity,unit:row.price})),
      values:{items:bill.subtotal,total:bill.total,discount:-(bill.discount ?? 0)}};
    const gate = checkHandoff({agent,store,view:{state:'unavailable'}},now);
    requireField(gate.stage === 'store' && gate.verdict === 'REVIEW' && gate.fields.includes('quote'));
    return report('MATCH','none',gate.verdict);
  } catch { return report('REVIEW','evidence'); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      size += chunk.length;
      if (size > 65536) throw Error();
      chunks.push(chunk);
    }
    const rows = parseQuote(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks)));
    if (!Array.isArray(rows) || !rows.length || rows.length > 10) throw Error();
    console.log(JSON.stringify(rows.map(({cart,request})=>inspectFlowers(cart,request))));
  } catch {
    console.error('Cannot read the sample batch. Stop for review.');
    process.exitCode = 2;
  }
}
