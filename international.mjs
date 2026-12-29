import {examples} from './cases.mjs';
import {scales} from './core.mjs';
// A bounded remaining-balance comparison, in the original transaction currency.
export function refunds(a,b){
 const review={verdict:'REVIEW',exitCode:2,reason:'refund_context'};
 function check(q){
   if(!q||Object.keys(q).sort().join(',')!=='currency,paid,previous,requested,scope')return false;
   return typeof q.currency==='string'&&Object.hasOwn(scales,q.currency)&&
    typeof q.scope==='string'&&/^[A-Za-z0-9-]{1,40}$/.test(q.scope)&&
    [q.paid,q.previous,q.requested].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=1e12)&&
    q.requested>0&&q.requested+q.previous<=q.paid;
 }
 if(!check(a)||!check(b)||['scope','currency','paid','previous'].some(k=>a[k]!==b[k]))return review;
 const delta=b.requested-a.requested;
 return {verdict:delta?'DIFF':'MATCH',exitCode:delta?1:0,delta,currency:a.currency};
}
// Convert an aggregate once with a frozen rate expressed in major units.
export function convert(value,from,to,num,den,rounding){
 if(![from,to].every(k=>typeof k==='string'&&Object.hasOwn(scales,k))||
   ![value,num,den].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=1e12)||!num||!den||
   !['half-up','half-even'].includes(rounding))throw Error('Invalid rate or rounding policy');
 const n=BigInt(value)*BigInt(num)*10n**BigInt(scales[to]);
 const d=BigInt(den)*10n**BigInt(scales[from]);
 const q=n/d, twice=n%d*2n;
 const out=q+BigInt(twice>d||twice===d&&(rounding==='half-up'||q%2n===1n));
 if(out>1000000000000n)throw Error('Out of range');
 return Number(out);
}
export function international(){
 const base=examples()[0].store;
 return Object.keys(scales).flatMap(currency=>{
   const q=structuredClone(base);
   q.context.expectedCurrency=q.currency=currency;
   q.context.market='demo-'+currency;
   const other=(fn)=>{const c=structuredClone(q);fn(c);return c};
   return [
     [q,other(()=>{}),'MATCH'],
     [q,other(x=>{x.values.fee++;x.values.total++}),'DIFF'],
     [q,other(x=>{x.values.fee++;x.values.discount++}),'DIFF'],
     [q,other(x=>{x.context.delivery='express'}),'REVIEW'],
     [q,other(x=>{x.values.total++}),'REVIEW']
   ];
 });
}
