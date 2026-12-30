// Pure comparisons. Do not import project code or collect raw checkout responses.
import {amounts, compare, decimal, inspect, scales} from './core.mjs';

export const platforms = Object.freeze(['medusa','saleor','vendure','hydrogen','woocommerce','quote']);
export const advice = Object.freeze({
  medusa: 'Check the selected variant for a null check that also drops a real zero.',
  saleor: 'Check the multiplier used to build the Elements amount. Keep the gross amount unchanged.',
  vendure: 'Look for a literal minus before a signed discount in the order view.',
  hydrogen: 'Check the market, cart completion and the totalAmountEstimated flag.',
  woocommerce: 'Compare each Store API total with the settled cart, including shipping and discounts.',
  quote: 'Trace the changed rows separately. A matching total can conceal a lost discount.'
});
const keys = (v,names) => v && typeof v==='object' && !Array.isArray(v) &&
  Object.keys(v).length===names.length && names.every(k=>Object.hasOwn(v,k));
const unit = n => Number.isSafeInteger(n) && n>=0 && n<=1e12;
const review = reason => ({verdict:'REVIEW',fields:[],reason});
const result = fields => ({verdict:fields.length?'DIFF':'MATCH',fields});
const whole = new Set(['JPY','VND','KRW']);
const asMinor = (v,c) => {
  // JSON decimal money travels as a string. JS callers may use finite major amounts.
  if(typeof v!=='string' && !(typeof v==='number' && Number.isFinite(v))) throw Error();
  return decimal(String(v), c);
};
function value(platform, data, expected) {
  if(platform==='hydrogen'){
    if(!keys(data,['totalAmount','totalAmountEstimated']) || data.totalAmountEstimated!==false ||
       !keys(data.totalAmount,['currencyCode','amount']) || typeof data.totalAmount.amount!=='string') throw Error();
    const {currencyCode,amount}=data.totalAmount;
    return [currencyCode,asMinor(amount,currencyCode),'total'];
  }
  const currency=data?.currency;
  if(typeof currency!=='string' || !Object.hasOwn(scales,currency)) throw Error();
  const field={
    medusa:expected?'calculated_amount':'calculated_price_number',
    saleor:expected?'amount':'minor',
    vendure:expected?'amountWithTax':'display'
  }[platform];
  if(!keys(data,['currency',field])) throw Error();
  const v=data[field];
  if(platform==='saleor'){
    if(!(whole.has(currency)||scales[currency]===2)) throw Error();
    const minor=expected?asMinor(v,currency):v;
    if(!unit(minor)||minor===0) throw Error();
    return [currency,minor,'elements'];
  }
  if(platform==='medusa') return [currency,asMinor(v,currency),'price'];
  if(platform!=='vendure'||currency!=='USD') throw Error();
  if(expected && unit(-v) && typeof v==='number' && v<0) return [currency,-v,'discount'];
  if(!expected && typeof v==='string' && /^-\$\d+\.\d{2}$/.test(v))
    return [currency,decimal(v.slice(2),currency),'discount'];
  throw Error();
}

function assess(platform, expected, observed) {
  if(platform==='quote'||platform==='woocommerce'){
    if(platform==='woocommerce' && expected?.format!=='woo') return review('reference');
    const check=compare(expected,observed);
    if(check.verdict==='REVIEW') return review(check.reason==='different'?'context':'incomplete');
    return result(check.changes.map(c=>c.field));
  }
  try {
    const [currency,left,field]=value(platform,expected,true);
    // A known rendered defect is stronger evidence than an absent reading.
    if(platform==='vendure' && keys(observed,['currency','display']) && observed.currency===currency &&
       typeof observed.display==='string' && /^--\$\d+\.\d{2}$/.test(observed.display))
      return result(['discountSign']);
    if(platform==='medusa' && keys(observed,['currency','visible','settled']) &&
       observed.currency===currency && observed.visible===false && observed.settled===true)
      return result(['priceVisibility']);
    const [other,right]=value(platform,observed,false);
    if(currency!==other) return review('currency');
    return result(left===right?[]:[field]);
  } catch { return review('incomplete'); }
}

// Only closed-vocabulary output crosses the agent or CI boundary.
export function verifyFix(input) {
  if(!keys(input,['platform','expected','before','after']) || !platforms.includes(input.platform))
    return {verdict:'REVIEW',exitCode:2,reason:'input',action:'Supply one reference and two observations.'};
  const {platform,expected,before,after}=input;
  const first=assess(platform,expected,before), last=assess(platform,expected,after);
  const base={platform,before:first,after:last,hint:advice[platform]};
  if(last.verdict==='DIFF') return {...base,verdict:'DIFF',exitCode:1,action:'Recheck the remaining differences.'};
  if(last.verdict!=='MATCH'||first.verdict!=='DIFF') return {...base,verdict:'REVIEW',exitCode:2,
    reason:last.verdict!=='MATCH'?'incomplete_after':first.verdict==='MATCH'?'not_reproduced':'incomplete_before',
    action:'Reproduce a definite difference and capture a complete retest.'};
  return {...base,verdict:'MATCH',exitCode:0,action:'The observed difference cleared. Run the surrounding tests.'};
}

export function sample(platform) {
  if(platform==='saleor') return {platform,expected:{currency:'JPY',amount:500},
    before:{currency:'JPY',minor:50000},after:{currency:'JPY',minor:500}};
  if(platform==='medusa') return {platform,expected:{currency:'USD',calculated_amount:0},
    before:{currency:'USD',visible:false,settled:true},after:{currency:'USD',calculated_price_number:0}};
  if(platform==='vendure') return {platform,expected:{currency:'USD',amountWithTax:-500},
    before:{currency:'USD',display:'--$5.00'},after:{currency:'USD',display:'-$5.00'}};
  if(platform==='hydrogen'){
    const money=amount=>({totalAmount:{currencyCode:'USD',amount},totalAmountEstimated:false});
    return {platform,expected:money('90.00'),before:money('95.00'),after:money('90.00')};
  }
  if(!['quote','woocommerce'].includes(platform)) throw Error();
  const context={market:'sample',buyer:'guest',delivery:'ground',promotion:'demo',
    window:'same',policy:'shared',taxMode:'exclusive',expectedCurrency:'USD'};
  const lines=[{sku:'demo',quantity:1}];
  const quote=n=>({format:'quote',context:{...context},currency:'USD',lines:structuredClone(lines),
    values:{items:10000,shipping:n,fee:0,discount:500+n,tax:0,total:9500}});
  const woo={format:'woo',context,items:lines,totals:{currency_code:'USD',currency_minor_unit:2,
    total_items:'10000',total_shipping:'500',total_fees:'0',total_discount:'1000',total_tax:'0',total_price:'9500'}};
  return {platform,expected:platform==='quote'?quote(500):woo,before:quote(0),after:quote(500)};
}

// For private offline reports only. Never return identifiers or free-form strings.
export function reportRows(input) {
  const decision=verifyFix(input);
  if(!decision.platform) return [];
  const {platform,expected,before,after}=input;
  const items=[expected,before,after];
  if(platform==='quote'||platform==='woocommerce'){
    const ref=inspect(expected);
    if(!ref.ok || (platform==='woocommerce'&&expected.format!=='woo')) return [];
    const quotes=items.map(q=>compare(expected,q).verdict==='REVIEW'?null:inspect(q).quote.values);
    return amounts.map(field=>({field,currency:ref.quote.currency,values:quotes.map(q=>q?.[field]??null)}));
  }
  try{
    const [currency,n,field]=value(platform,expected,true);
    const values=items.map((q,i)=>{
      if(!i) return n;
      const status=assess(platform,expected,q).fields[0];
      if(status==='discountSign'||status==='priceVisibility') return status;
      try{const [c,v]=value(platform,q,false);return c===currency?v:null;}catch{return null;}
    });
    return [{field,currency,values}];
  }catch{return [];}
}
