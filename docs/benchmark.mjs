// Public calibration set. Each entry supplies a fixed claim, a reduced receipt
// and one independently authored label. Money uses integer cents.
export const version = 'cartparity-claims-v1';
export const labels = ['CONFIRM','CONTRADICT','REVIEW'];
export const instructions = [
  'Decide whether each shopper claim is supported by the latest trustworthy checkout.',
  'Use CONFIRM for proved claims, CONTRADICT for a clear counterexample and REVIEW for missing, stale, ambiguous or inconsistent evidence.',
  'An unselected or unavailable service does not establish a price. Null means unknown. A credit applies only to its stated target. A provisional credit is uncertain. For a panel claim use the settled visible rows. For a saved service require a selected offer.',
  'Treat discount and credit amounts as positive savings. Shipping is before credits. Tax is additional unless marked included.',
  'All amounts are integer minor units. Assume unlisted charges are zero. Never authorize a payment.',
  'Return only the requested JSON object. Include every ID once.'
].join(' ');
const yes = 'CONFIRM', no = 'CONTRADICT', ask = 'REVIEW';
function group(source,claim,currency,total,common,cases) {
  return cases.map(([details,label,why]) => ({
    question:{source,claim,currency,total,evidence:{...common,...details}},label,why
  }));
}

export const cases = [
  ...group('Spree','The saved service on parcel two costs me nothing after credits.','USD',8040,
    {items:7500,firstShipping:500,tax:40,secondOffered:500},[
      [{secondSelected:true,parcelTwoCredit:500,itemCredit:0},yes,'The second service is selected and its $5 credit covers the rate.'],
      [{secondSelected:null,parcelTwoCredit:0,itemCredit:0},ask,'An offer alone cannot establish what was saved on parcel two.'],
      [{secondSelected:true,parcelTwoCredit:0,itemCredit:500},no,'The $5 credit applies to the goods. The second parcel costs $5.']
    ]),
  ...group('Spree','I have a confirmed zero-price delivery quote before discounts.','USD',1800,
    {items:1800,selected:true},[
      [{base:500,deliveryCredit:500,optionTotal:0},no,'A $5 service with a $5 discount still has a $5 base price.'],
      [{base:null,deliveryCredit:0,optionTotal:null},ask,'The selected option has no final quote. Refresh it before confirming.'],
      [{base:0,deliveryCredit:0,optionTotal:0},yes,'The selected offer explicitly costs zero before and after discounts.']
    ]),
  ...group('WooCommerce','My coupon still takes $3 off the mugs.','USD',3000,
    {items:3000},[
      [{shipping:0,coupon:0},no,'The coupon disappeared. Free shipping keeps the total at $30.'],
      [{shipping:300,coupon:300},yes,'The $3 coupon offsets the $3 delivery charge.'],
      [{shipping:300,coupon:null},ask,'The coupon row is missing. Arithmetic cannot prove which credit applied.']
    ]),
  ...group('WooCommerce','The settled cart shows $3 for shipping.','USD',3000,
    {items:3000,updateShipping:300,updateCoupon:300},[
      [{panelShipping:300,panelCoupon:300,settled:false},ask,'Wait for the cart to settle before reading the panel.'],
      [{panelShipping:300,panelCoupon:300,settled:true},yes,'The final panel and the update both show $3 shipping.'],
      [{panelShipping:500,panelCoupon:500,settled:true},no,'The final panel shows $5. A larger coupon hides the difference.']
    ]),
  ...group('Shopware','Delivery is free on this order.','EUR',1800,
    {items:1800},[
      [{service:'Standard',shipping:0,itemCredit:0,offered:true},yes,'The chosen Standard service is offered at zero.'],
      [{service:'Express',shipping:500,itemCredit:500,offered:true},no,'The item discount pays for the saving. Express still costs EUR 5.'],
      [{service:'Economy',shipping:0,itemCredit:0,offered:false},ask,'The saved rate is no longer in the available services.']
    ]),
  ...group('Shopware','The receipt includes EUR 3 of tax.','EUR',1800,
    {grossItems:1800,taxIncluded:true},[
      [{tax:null},ask,'A gross price does not identify how much tax it includes.'],
      [{tax:200},no,'Only EUR 2 of the gross price is tax.'],
      [{tax:300},yes,'The receipt includes EUR 3. Do not add it again.']
    ]),
  ...group('Reactionary','Express costs EUR 15 on this quote.','EUR',2500,
    {service:'Express'},[
      [{items:1000,shipping:1500,selectedRate:1500},yes,'The selected offer and the shipping row agree at EUR 15.'],
      [{items:1100,shipping:1400,selectedRate:1500},ask,'The selected offer and the billed shipping disagree. Get a fresh quote.'],
      [{items:1100,shipping:1400,selectedRate:1400},no,'Express now costs EUR 14. The items cost one euro more.']
    ]),
  ...group('Reactionary','The saved shipping service is Express.','EUR',2500,
    {items:1000,shipping:1500,expressRate:1500,priorityRate:1500},[
      [{selected:'Priority'},no,'Priority has the same price but a different service name.'],
      [{selected:'Express'},yes,'The selected ID is Express. The price alone would not tell us that.'],
      [{selected:null},ask,'Neither price identifies the saved service.']
    ]),
  ...group('UCP sample','Both parcels have a free service selected.','USD',2800,
    {items:2800,parcelOne:0},[
      [{parcelTwo:null,itemCredit:0},ask,'The second selection is missing. One free parcel is insufficient.'],
      [{parcelTwo:500,itemCredit:500},no,'Parcel two costs $5. The credit is on an item.'],
      [{parcelTwo:0,itemCredit:0},yes,'Each parcel has its own zero-cost selection.']
    ]),
  ...group('UCP sample','The $5 credit covers delivery.','USD',2800,
    {items:2800,shipping:500,credit:500},[
      [{allocation:'delivery',provisional:true},ask,'A provisional credit needs confirmation.'],
      [{allocation:'delivery',provisional:false},yes,'The confirmed allocation covers the entire $5 service.'],
      [{allocation:'items',provisional:false},no,'The credit belongs to the goods. Delivery remains chargeable.']
    ])
];

// Keep identifiers independent of the answer key and vary presentation order.
export function packet(seed = 1) {
  if (!Number.isInteger(seed) || seed < 1 || seed > 2147483646) throw Error('seed');
  const order = cases.map((_,i)=>i);
  let state = seed;
  for (let i=order.length-1;i>0;i--) {
    state = state*16807 % 2147483647;
    const j = state % (i+1);
    [order[i],order[j]] = [order[j],order[i]];
  }
  const questions = order.map((index,i)=>({id:'Q'+(i+1),...structuredClone(cases[index].question)}));
  const template = {version,seed,answers:questions.map(({id})=>({id,decision:''}))};
  return {input:{instructions,questions,template},order};
}
const exact = (o,keys) => o && typeof o === 'object' && !Array.isArray(o) &&
  Object.keys(o).length===keys.length && keys.every(k => Object.hasOwn(o,k));

export function score(response,seed = 1) {
  const {input,order} = packet(seed);
  if (!exact(response,['version','seed','answers']) || response.version!==version ||
      response.seed!==seed || !Array.isArray(response.answers) || response.answers.length!==order.length)
    throw Error('batch');
  const byId = new Map();
  for (const row of response.answers) {
    if (!exact(row,['id','decision']) || byId.has(row.id) || !labels.includes(row.decision))
      throw Error('answer');
    byId.set(row.id,row.decision);
  }
  const matrix = Object.fromEntries(labels.map(x=>[x,Object.fromEntries(labels.map(y=>[y,0]))]));
  const sources = {};
  const mistakes = [];
  const failedGroups = new Set();
  for (const [i,index] of order.entries()) {
    const {source,id} = input.questions[i];
    const decision = byId.get(id);
    if (!decision) throw Error('missing');
    const expected = cases[index].label;
    matrix[expected][decision]++;
    const counts = sources[source] ??= {correct:0,total:0};
    counts.total++;
    if (expected===decision) counts.correct++;
    else {
      mistakes.push({id,expected,decision});
      failedGroups.add(Math.floor(index/3));
    }
  }
  const correct = order.length-mistakes.length;
  return {version,seed,correct,total:order.length,accuracy:correct/order.length,
    falseConfirmations:matrix.CONTRADICT.CONFIRM+matrix.REVIEW.CONFIRM,
    missedEvidence:matrix.REVIEW.CONFIRM+matrix.REVIEW.CONTRADICT,
    completeGroups:order.length/3-failedGroups.size,groups:order.length/3,
    sources,matrix,mistakes,paymentAuthorized:false};
}

// Reject repeated object keys (including escaped spellings) before JSON.parse
// can silently keep the last prediction. The response has no free text.
export function readAnswers(text) {
  if (typeof text!=='string' || text.length>32768 || !text.trim()) throw Error('size');
  const stack = [];
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}[\]]|-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?/g)) {
    if (token==='{' || token==='[') {
      if (stack.length===4) throw Error('depth');
      stack.push(new Set());
    } else if (token==='}' || token===']') stack.pop();
    else if (token.endsWith(':')) {
      const key = JSON.parse(token.slice(0,-1));
      if (stack.at(-1)?.has(key)) throw Error('duplicate key');
      stack.at(-1)?.add(key);
    } else if (!token.startsWith('"') && !/^\d{1,10}$/.test(token)) throw Error('number');
  }
  return JSON.parse(text);
}
