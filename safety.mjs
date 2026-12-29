import {inspect,amounts,scales} from './core.mjs';
import {project} from './adapters.mjs';
export {project} from './adapters.mjs';

const safeInt=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const alias=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,47}$/.test(x)&&!/^(unknown|null|none|pending|undefined|n-a|tbd|unset)$/i.test(x);
function requireCheck(ok,field){if(!ok)throw field}
function shape(x,list){
 const names=list.split(' ');
 requireCheck(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===names.length&&names.every(k=>Object.hasOwn(x,k)),'shape');
}
function checked(raw,time){
 const s=project(raw);
 shape(s,'format capturedAt expiresAt quote products terms');
 requireCheck(s.format==='checkpoint'&&alias(s.terms),'terms');
 requireCheck(safeInt(s.capturedAt,1,time)&&safeInt(s.expiresAt,time+1,s.capturedAt+86400),'window');
 const normalized=inspect(s.quote);
 requireCheck(normalized.ok&&s.quote.format==='quote','quote');
 const {lines,values}=s.quote;
 requireCheck(Array.isArray(s.products)&&s.products.length===lines.length,'products');
 const table=new Map(),variants=new Set();
 let sum=0;
 for(const product of s.products){
  shape(product,'sku variant unit stock');
  const {sku,variant,unit,stock}=product;
  const row=lines.find(x=>x.sku===sku);
  requireCheck(row&&!table.has(sku)&&alias(variant)&&!variants.has(variant),'variant');
  variants.add(variant);
  requireCheck(safeInt(unit,0,1e12)&&Number.isSafeInteger(unit*row.quantity),'price');
  requireCheck(safeInt(stock,0,1e9),'stock');
  sum+=unit*row.quantity;
  table.set(sku,{variant,unit,stock,quantity:row.quantity});
 }
 requireCheck(sum===values.items,'subtotal');
 return {...s,table};
}
const reasons=new Set(['terms','window','quote','products','variant','price','stock','subtotal','shape','estimate','currency','delivery','source','time','context','availability']);
export function preflight(before,current,time=Math.floor(Date.now()/1000)){
 const stop={paymentAuthorized:false};
 let side='before';
 try{
  requireCheck(safeInt(time,1,9999999999),'time');
  const a=checked(before,time);
  side='current';
  const b=checked(current,time);
  side='both';
  requireCheck(a.capturedAt<=b.capturedAt&&time-b.capturedAt<=300,'time');
  const x=a.quote,y=b.quote;
  requireCheck(x.currency===y.currency,'currency');
  for(const key of ['market','buyer','window','policy','taxMode'])requireCheck(x.context[key]===y.context[key],'context');
  const changes=[];
  function changed(field,from,to){
   if(from!==to)changes.push(typeof from==='number'?{field,from,to,delta:to-from}:{field});
  }
  for(const k of amounts)changed(k,x.values[k],y.values[k]);
  for(const key of ['delivery','promotion'])changed(key,x.context[key],y.context[key]);
  changed('terms',a.terms,b.terms);
  let index=0;
  for(const sku of new Set([...a.table.keys(),...b.table.keys()])){
   index++;
   const old=a.table.get(sku),next=b.table.get(sku);
   if(old)requireCheck(old.stock>=old.quantity,'availability');
   if(!old||!next)changes.push({field:old?'removed':'added',line:index});
   else for(const key of ['variant','quantity','unit']){
    if(old[key]===next[key])continue;
    changed(key,old[key],next[key]);
    changes.at(-1).line=index;
   }
   if(next&&next.stock<next.quantity)changes.push({field:'shortage',line:index});
  }
  return {...stop,verdict:changes.length?'DIFF':'MATCH',exitCode:changes.length?1:0,
   action:changes.length?'stop_and_requote':'ask_buyer_to_confirm',
   currency:x.currency,minorUnit:scales[x.currency],payableDelta:y.values.total-x.values.total,changes};
 }catch(e){
  return {...stop,verdict:'REVIEW',exitCode:2,side,reason:reasons.has(e)?e:'source',action:'get_fresh_evidence'};
 }
}
