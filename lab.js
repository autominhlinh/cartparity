const el=s=>document.querySelector(s),all=challenges(),list=el('#cases');
all.forEach((x,i)=>list.add(new Option((i+1)+' / '+all.length+'   '+x.title,i)));
let report,revision=0;
function download(data,name){
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
 a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
const labels={items:'Items',shipping:'Shipping',fee:'Fee',discount:'Discount',tax:'Tax',total:'Total'};
const advice={unit:'Unit price changed.',removed:'Item removed.',added:'Item added.',shortage:'Too few units available.',quantity:'Quantity changed.',variant:'Product option changed.',delivery:'Shipping service changed.',promotion:'Offer changed.',terms:'Purchase terms changed.'};
const issues={stock:'Get an explicit stock count.',availability:'Check availability in the first quote.',time:'Refresh the cart and check the capture order.',window:'Refresh both snapshots and verify their expiry.',estimate:'Get a confirmed price.',currency:'Use the same currency.',context:'Check buyer, market and time window.',delivery:'Confirm one selected shipping service.',input:'Choose two valid local safety files.',pending:'Choose both files and run the check.'};
function paint(result,a,b,source){
 const {verdict,reason,changes=[]}=result;
 const valid=verdict!=='REVIEW';
 const fmt=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:result.currency}).format(n/10**result.minorUnit);
 el('#source').textContent=source;
 
 el('#flag').className=verdict;el('#flag').textContent=verdict;
 el('#headline').textContent=({MATCH:'Ready for buyer review',DIFF:'Pause and check the changes',REVIEW:'More evidence needed'})[verdict];
 el('#advice').textContent=valid?(changes.length?'Get a fresh quote and ask the buyer again.':'Confirm the order with the buyer before proceeding.'):(issues[reason]||'Check all required fields, amounts and product identities.');
 const body=el('tbody');body.replaceChildren();el('ul').replaceChildren();
 el('table').hidden=!valid;el('#empty').textContent=valid?'':'Amounts withheld until both snapshots can be compared.';
 el('#delta').textContent=valid?(result.payableDelta===0?'Total unchanged':(result.payableDelta>0?'+':'')+fmt(result.payableDelta)):'';
 if(valid){
  const left=project(a).quote.values,right=project(b).quote.values;
  for(const k of amounts){
   const tr=body.insertRow(),sign=k==='discount'?-1:1;
   if(left[k]!==right[k])tr.className='diff';
   for(const text of [labels[k],fmt(sign*left[k]||0),fmt(sign*right[k]||0)])tr.insertCell().textContent=text;
  }
 }
 for(const c of changes){
  const item=document.createElement('li');
  const desc=advice[c.field]||labels[c.field]+' changed.';
  item.textContent=(c.line?'Line '+c.line+' · ':'')+desc+(c.field==='quantity'?' '+c.from+' → '+c.to:c.field==='unit'?' '+fmt(c.from)+' → '+fmt(c.to):'');
  el('ul').append(item);
 }
 report={source,...result,explanation:el('#advice').textContent};
 el('#save').disabled=reason==='pending';el('#print').disabled=reason==='pending';
}
function demo(){
 revision++;const x=all[list.selectedIndex];
 paint(preflight(x.before,x.current,clock),x.before,x.current,'Training case · Fixed clock · '+x.title);
}
list.onchange=demo;
el('#next').onclick=()=>{list.selectedIndex=(list.selectedIndex+1)%all.length;demo()};
el('#samples').onclick=()=>{const x=all[list.selectedIndex];download(x.before,'before')};
el('#save').onclick=()=>download(report,'cartparity-check');
el('#print').onclick=()=>window.print();
const reset=reason=>paint({verdict:'REVIEW',exitCode:2,reason,paymentAuthorized:false},null,null,'Local files');
for(const f of ['#before','#current'])el(f).onchange=()=>{revision++;reset('pending')};
el('#run').onclick=async()=>{
 const job=++revision;reset('pending');
 try{
  const [a,b]=await Promise.all(['#before','#current'].map(async k=>{
   const file=el(k).files[0];if(!file||file.size>65536)throw Error();
   return parseQuote(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()));
  }));
  if(job===revision)paint(preflight(a,b),a,b,'Local files · Checked '+new Date().toISOString());
 }catch{if(job===revision)reset('input')}
};
demo();
el('#second').onclick=()=>download(all[list.selectedIndex].current,'now');
