export const scenarios = [
  ['same','As promised','Both cups are blue. The store and the cart show the same estimate.'],
  ['variant','Wrong color','The link opens two red cups. The amount due stays at $22.'],
  ['empty','Empty cart','The page loaded successfully but the cart did not survive the handoff.'],
  ['fees','Hidden fee','The store adds a $5 fee and increases the discount by $5.'],
  ['pickup','Wrong delivery','The page shows pickup instead of the agreed shipping method.'],
  ['loading','Still loading','There is no settled cart yet. Wait for the page before deciding.'],
  ['market','Destination changed','A new market can change prices. Ask for a fresh quote.'],
  ['basis','Estimate vs. final','The buyer sees a final amount. The earlier quote was only an estimate.'],
  ['expired','Expired quote','Refresh the offer before comparing the totals.'],
  ['missing','Missing tax','The page did not provide the tax amount. Do not assume zero.'],
  ['count','One cup missing','The buyer sees one cup instead of two.'],
  ['coupon','Coupon removed','The store dropped the promotion before the buyer opened the page.']
];

export function sampleHandoff(id, now = Math.floor(Date.now()/1000)) {
  if (!scenarios.some(x => x[0] === id)) throw Error('Unknown exercise');
  const agent = {state:'ready', capturedAt:now-15, expiresAt:now+180, basis:'estimate',
    context:{market:'US-OR',buyer:'guest',delivery:'ground',promotion:'spring',window:'cup-a',
      policy:'shared',taxMode:'exclusive',expectedCurrency:'USD'},
    currency:'USD', lines:[{sku:'cup',variant:'blue',quantity:2,unit:1200}],
    values:{items:2400,shipping:300,fee:0,discount:500,tax:0,total:2200}};
  const store = structuredClone(agent);
  store.capturedAt = now-10;
  if (id === 'fees') Object.assign(store.values,{fee:500,discount:1000});
  if (id === 'coupon') {
    store.context.promotion = 'standard';
    Object.assign(store.values,{discount:0,total:2700});
  }
  const view = structuredClone(store);
  view.capturedAt = now-5;
  if (id === 'variant') view.lines[0].variant = 'red';
  if (id === 'pickup') view.context.delivery = 'pickup';
  if (id === 'market') view.context.market = 'US-WA';
  if (id === 'expired') agent.expiresAt = now-1;
  if (id === 'basis') view.basis = 'final';
  if (id === 'missing') delete view.values.tax;
  if (id === 'count') {
    view.lines[0].quantity = 1;
    Object.assign(view.values,{items:1200,total:1000});
  }
  if (id === 'empty') {
    view.state = 'empty';
    for (const field of ['currency','lines','values']) delete view[field];
  }
  if (id === 'loading') return {agent,store,view:{state:'pending'}};
  return {agent,store,view};
}
