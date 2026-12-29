// Integer minor units only. Nothing from a quote is executed or sent anywhere.
export const scales = Object.freeze({USD:2, GBP:2, EUR:2, CAD:2, AUD:2, BRL:2, SGD:2, INR:2, JPY:0, VND:0, KRW:0, KWD:3, BHD:3});
export const amounts = Object.freeze(['items','shipping','fee','discount','tax','total']);
const contextKeys = ['market','buyer','delivery','promotion','window','policy','taxMode','expectedCurrency'];
const limit = 1_000_000_000_000;
const fail = (reason, field) => {throw {reason,field}};
function exact(obj,keys,field) {
  if (!obj || typeof obj!=='object' || Array.isArray(obj) ||
      Object.keys(obj).length!==keys.length || !keys.every(k=>Object.hasOwn(obj,k)))
    fail('shape',field);
}
function units(v,field) {
  if (!Number.isSafeInteger(v) || v<0 || v>limit) fail('amount',field);
  return v;
}
function token(x,key) {
  if(typeof x!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,47}$/.test(x)||
     /^(unknown|undefined|null|pending|n-a|unset|tbd)$/i.test(x)) fail('context',key);
  return x;
}
// Reject duplicate keys and non-integer numeric literals before JSON.parse can round them.
export function parseQuote(text) {
  if(typeof text!=='string'||new TextEncoder().encode(text).length>65536) fail('file','input');
  const stack=[];
  for(const [word] of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}[\]]|-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?/g)){
    if(word==='{'||word==='['){
      if(stack.length>=12) fail('file','depth');
      stack.push(new Set());
    }else if(word==='}'||word===']') stack.pop();
    else if(word.endsWith(':')){
      const k=JSON.parse(word.slice(0,-1)), seen=stack.at(-1);
      if(!seen||seen.has(k)) fail('duplicate','input');
      seen.add(k);
    }else if(!word.startsWith('"')&&!/^-?\d{1,13}$/.test(word)) fail('amount','input');
  }
  return JSON.parse(text);
}
function basket(lines,format){
  if(!Array.isArray(lines)||!lines.length||lines.length>100) fail('basket','lines');
  if(Object.keys(lines).length!==lines.length) fail('basket','lines');
  const seen=new Set();
  return lines.map(x=>{
    const ucp=format==='ucp';
    exact(x,[ucp?'item':'sku','quantity'],'lines');
    if(ucp) exact(x.item,['id'],'item');
    const sku=token(ucp?x.item.id:x.sku,'sku');
    if(seen.has(sku)||!Number.isSafeInteger(x.quantity)||x.quantity<1||x.quantity>10000) fail('basket','lines');
    seen.add(sku);
    return sku+'*'+x.quantity;
  }).sort().join('|');
}
function woo(q){
  exact(q,['format','context','items','totals'],'woo');
  const t=q.totals, fields=['total_items','total_shipping','total_fees','total_discount','total_tax','total_price'];
  exact(t,['currency_code','currency_minor_unit',...fields],'totals');
  if(typeof t.currency_code!=='string'||q.context.taxMode!=='exclusive'||t.currency_minor_unit!==scales[t.currency_code]) fail('scale','currency');
  const values=fields.map((key,i)=>{
    if(typeof t[key]!=='string'||!/^(0|[1-9]\d{0,12})$/.test(t[key])) fail('amount',amounts[i]);
    return [amounts[i],Number(t[key])];
  });
  return {currency:t.currency_code,lines:q.items,values:Object.fromEntries(values)};
}
function ucp(q){
  exact(q,['format','context','version','status','currency','line_items','totals','noDiscount'],'ucp');
  if(q.version!=='2026-08-25'||q.status!=='ready_for_complete'||typeof q.noDiscount!=='boolean') fail('version','ucp');
  if(!Array.isArray(q.totals)||q.totals.length>6) fail('shape','totals');
  const map={subtotal:'items',fulfillment:'shipping',fee:'fee',tax:'tax',discount:'discount',total:'total'};
  const values=q.noDiscount?{discount:0}:{};
  for(const line of q.totals){
    exact(line,['type','amount'],'totals');
    if(typeof line.type!=='string'||!Object.hasOwn(map,line.type)) fail('unsupported','totals');
    const k=map[line.type];
    if(Object.hasOwn(values,k)) fail('duplicate',k);
    if(k==='discount'&&(!Number.isSafeInteger(line.amount)||line.amount>=0)) fail('amount',k);
    values[k]=k==='discount'?-line.amount:line.amount;
  }
  return {currency:q.currency,lines:q.line_items,values};
}
function normalize(q){
  const c=q?.context;
  exact(c,contextKeys,'context');
  for(const k of contextKeys) token(c[k],k);
  if(!['inclusive','exclusive'].includes(c.taxMode)||c.policy!=='shared') fail('policy','context');
  let data;
  if(q.format==='woo') data=woo(q);
  else if(q.format==='ucp') data=ucp(q);
  else {
    exact(q,['format','context','currency','lines','values'],'quote');
    if(q.format!=='quote') fail('unsupported','format');
    data=q;
  }
  const {currency,lines,values:v}=data;
  if(currency!==c.expectedCurrency||!Object.hasOwn(scales,currency)) fail('currency','currency');
  exact(v,amounts,'values');
  for(const k of amounts) units(v[k],k);
  const gross=v.items+v.shipping+v.fee-v.discount;
  if(gross<0||gross+(c.taxMode==='exclusive'?v.tax:0)!==v.total||
    (c.taxMode==='inclusive'&&v.tax>gross)) fail('balance','total');
  return {context:c,currency,basket:basket(lines,q.format),values:v};
}
export function inspect(q){
  try { return {ok:true,quote:normalize(q)} }
  catch(e) { return {ok:false,reason:e?.reason||'invalid',field:e?.field||'quote'} }
}
export function compare(store,agent){
  const review=(side,reason,field)=>({verdict:'REVIEW',exitCode:2,side,reason,field,action:'request_comparable_quotes'});
  const a=inspect(store), b=inspect(agent);
  if(!a.ok) return review('store',a.reason,a.field);
  if(!b.ok) return review('agent',b.reason,b.field);
  const x=a.quote,y=b.quote;
  if(x.basket!==y.basket) return review('both','different','basket');
  for(const k of contextKeys) if(x.context[k]!==y.context[k]) return review('both','different',k);
  const changes=amounts.filter(k=>x.values[k]!==y.values[k]).map(field=>({
    field,store:x.values[field],agent:y.values[field],delta:y.values[field]-x.values[field]
  }));
  return {verdict:changes.length?'DIFF':'MATCH',exitCode:changes.length?1:0,
    currency:x.currency,minorUnit:scales[x.currency],payableDelta:y.values.total-x.values.total,changes,
    action:changes.length?'review_changed_lines':'compared_fields_agree'};
}
export function decimal(text,currency){
  const d=scales[currency];
  if(!Object.hasOwn(scales,currency)||typeof text!=='string'||text.length>18||
     !/^\d+(?:\.\d+)?$/.test(text)) fail('amount','decimal');
  const [whole,part='']=text.split('.');
  if(part.length>d) fail('scale','decimal');
  return units(Number(whole+part.padEnd(d,'0')),'decimal');
}
