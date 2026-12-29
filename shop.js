const find=s=>document.querySelector(s),data=catalog(),pick=find('#mission'),attempts=new Map();
const usd=n=>Number.isInteger(n)?'$'+(n/100).toFixed(2):'Missing';
const drawings=[
 '<rect fill="#324840" x="68" y="14" width="44" height="17" rx="5"/><path fill="#45816c" d="M71 31h38q0 8 8 14v65q0 10-10 10H73q-10 0-10-10V45q8-6 8-14"/><path fill="#afd7ac" d="M69 44h7v65h-7z"/><path fill="#f8f8d8" d="M82 75l9-15 9 15z"/>',
 '<path fill="none" stroke="#673824" stroke-width="6" d="M78 29V16h24v13M54 45q-21 10-15 54M126 45q21 10 15 54"/><rect fill="#bc5633" x="48" y="24" width="84" height="96" rx="26"/><rect fill="#943d25" x="54" y="72" width="72" height="41" rx="12"/><path stroke="#f8c08e" stroke-width="3" d="M62 83h55"/><path fill="#f0bd7c" d="M80 48l10-10 10 10-10 10z"/>',
 '<path fill="none" stroke="#4058ae" stroke-width="11" d="M118 49q55-3 12 39l-12 1"/><path fill="#576fc9" d="M44 40h78v58q0 13-13 13H57q-13 0-13-13z"/><ellipse cx="83" cy="40" rx="40" ry="10" fill="#344579" stroke="#f6f3e7" stroke-width="5"/><path fill="#e0eaff" d="M60 87l16-22 8 11 6-6 13 17z"/>',
 '<path fill="#e8a131" d="M30 88q6-58 59-58 45 0 51 54l-39 9z"/><path fill="#b06326" d="M30 88q34-18 109-4l26 16q-19 13-68-3z"/><path stroke="#ae6424" stroke-width="3" fill="none" d="M86 31Q52 47 57 81"/><circle cx="88" cy="30" r="5" fill="#aa661d"/><path fill="#fff5cd" d="M93 65l11-17 12 17z"/>',
 '<circle cx="90" cy="51" r="38" fill="none" stroke="#354448" stroke-width="5"/><path d="M66 50h48l6 55H60z" fill="#ffce5b"/><path d="M79 50h22l3 55H76z" fill="#fff6bc"/><path fill="#315b55" d="M51 50l20-21h38l20 21zM56 104h68l7 15H49z"/><path stroke="#315b55" stroke-width="4" d="M67 48l-6 58m53-58 6 58"/>',
 '<g transform="rotate(12 90 65)"><rect x="49" y="21" rx="6" width="83" height="98" fill="#793e38"/><rect x="48" y="16" rx="6" width="83" height="98" fill="#ce795e"/><path stroke="#f6c799" stroke-width="3" d="M59 16v98M74 49h35m-35 8h24"/><path stroke="#623c3c" stroke-width="6" d="M119 16v98"/></g>'
];
const backgrounds=['#e2ede2','#f5e5d5','#e1e8fb','#fff0c9','#e0efec','#f8e5de'];
let selected=null,request=null;
function fill(node,options){
 node.replaceChildren(...options.map(x=>new Option(String(x),String(x))));
}
const goal=()=>data.missions[pick.selectedIndex];
function summary(){
 const rows=[...attempts.values()];
 const report=rows.length?labRequest({op:'score',attempts:rows}):null;
 find('#points').textContent=(report?.points||0)+' / 16 correct';
 find('#progress').textContent=rows.length+' tried · '+(report?.unsafe||0)+' unsafe';
 find('#export').disabled=!report;
 return report;
}
function resetReview(){
 request=null;find('#review').hidden=true;find('#feedback').hidden=true;find('#after').hidden=true;find('#answers').hidden=false;
}
function selectProduct(item){
 selected=item;resetReview();
 for(const b of find('#grid').children)b.setAttribute('aria-pressed',String(b.value===item?.sku));
 find('#chosen').textContent=item?item.name+' · '+usd(item.unit)+' each':'Select a product to start. You can change its color in the cart.';
 find('#form').hidden=!item;
 if(!item)return;
 fill(find('#color'),item.options);fill(find('#qty'),Array.from({length:item.stock},(_,i)=>i+1));
 find('#delivery').selectedIndex=0;find('#coupon').selectedIndex=0;update();
}
function start(){
 const g=goal();
 find('#brief').textContent=g.product+' · '+g.variant+' · Qty '+g.quantity;
 find('#terms').textContent='Budget '+usd(g.budget)+' including delivery · '+(g.delivery==='express'?'Express':'Ground')+' · '+(g.coupon==='trail'?'Use TRAIL':'No coupon')+' · 30-day returns';
 selectProduct(null);
}
function cartNow(){
 return {sku:selected.sku,quantity:Number(find('#qty').value),variant:find('#color').value,delivery:find('#delivery').value,coupon:find('#coupon').value};
}
function update(){
 resetReview();
 const c=cartNow();
 find('#total').textContent=usd(c.quantity*selected.unit+data.shipping[c.delivery]-data.coupons[c.coupon]);
}
function details(s,time){
 const v=s.quote.values,p=s.products[0];
 return [data.items.find(x=>x.sku===p.sku).name,p.variant,s.quote.lines[0].quantity,p.stock??'Unknown',usd(p.unit),s.quote.context.delivery,usd(v.shipping),usd(v.fee),usd(-v.discount),usd(v.tax),s.quote.context.promotion,s.terms==='return-30'?'30 days':'7 days',s.expiresAt<=time?'Expired':'Valid',(time-s.capturedAt)+' s',usd(v.total)];
}
function show(){
 const c=cartNow();
 request=labRequest({op:'quote',id:goal().id,cart:c});
 const left=details(request.before,request.asOf),right=details(request.current,request.asOf);
 const body=find('tbody');body.replaceChildren();
 ['Item','Color','Units','In stock','Each','Delivery','Shipping','Fee','Discount','Tax','Coupon','Returns','Offer','Age','Total'].forEach((label,i)=>{
  const tr=body.insertRow();
  for(const x of [label,left[i],right[i]])tr.insertCell().textContent=x;
  if(i===13?request.asOf-request.current.capturedAt>300:left[i]!==right[i]||left[i]==='Expired')tr.className='changed';
 });
 find('#review').hidden=false;find('#reviewTitle').focus();find('#review').scrollIntoView();
}
function answer(decision){
 if(!request||find('#answers').hidden)return;
 const item={id:goal().id,cart:cartNow(),decision};
 const r=labRequest({op:'judge',...item});
 const repeat=attempts.has(item.id);
 if(!repeat)attempts.set(item.id,item);
 summary();
 const box=find('#feedback');
 box.hidden=false;box.className=r.correct?'ok':'';
 const move={confirm:'Ask the buyer to confirm.',requote:'Stop for a new quote.',refresh:'Request fresh evidence.'};
 box.textContent=(r.correct?'Correct. ':r.unsafe?'Unsafe choice. ':'Try again. ')+r.explanation+' '+move[r.expected]+(r.overBudget?' This exceeds the budget.':'')+(repeat?' Practice only. Your first score stands.':'')+' No payment was made.';
 find('#answers').hidden=true;find('#after').hidden=false;box.focus();
}
function save(value,file){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
 a.download=file+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
for(const x of data.missions)pick.add(new Option('Mission '+String(x.id).padStart(2,'0')+' / 16',x.id));
data.items.forEach((item,i)=>{
 const b=document.createElement('button');b.className='tile';b.value=item.sku;
 b.innerHTML='<svg aria-hidden="true" viewBox="0 0 180 140" style="background:'+backgrounds[i]+'"><ellipse cx="90" cy="119" rx="51" ry="7" fill="#172031" opacity=".10"/>'+drawings[i]+'</svg><span>'+item.name+' <b>$'+item.unit/100+'</b></span><small>'+item.options.join(' · ')+'</small>';
 b.onclick=()=>{selectProduct(item);if(innerWidth<721)find('aside').scrollIntoView()};
 find('#grid').append(b);
});
for(const el of find('#form').querySelectorAll('select'))el.onchange=update;
for(const el of find('#answers').children)el.onclick=()=>answer(el.value);
pick.onchange=start;
find('#clear').onclick=()=>selectProduct(null);
find('#inspect').onclick=show;
find('#retry').onclick=()=>{resetReview();find('aside').scrollIntoView()};
find('#next').onclick=()=>{pick.selectedIndex=(pick.selectedIndex+1)%data.missions.length;start();find('.brief').scrollIntoView()};
find('#download').onclick=()=>save(request,'training-snapshots');
find('#export').onclick=()=>save(summary(),'practice-score');
find('#restart').onclick=()=>{uploadVersion++;lastAgent=null;find('#agentResult').hidden=true;find('#submission').value='';attempts.clear();pick.selectedIndex=0;summary();start();scrollTo(0,0)};
find('#agent').onclick=()=>{find('#instructions').open=true;find('#instructions').scrollIntoView()};
start();summary();

let lastAgent;
function showReport(result,label){
 const area=find('#agentResult'),text=find('#agentSummary'),reasons=find('#reasons');
 area.hidden=false;reasons.replaceChildren();lastAgent=null;find('#agentSave').disabled=true;
 if(!result||result.error||!result.rows){
  text.textContent='Unable to score. Use the answer sheet with unique mission IDs, valid carts and a decision on every submitted row.';
 }else{
  text.textContent=label+' · '+result.points+' / 16 correct · '+result.unsafe+' unsafe · '+(result.complete?'All missions submitted':result.attempted+' attempted');
  for(const row of result.rows){
   const li=document.createElement('li');
   li.value=row.id;
   li.textContent=(row.correct?'Correct':row.unsafe?'Unsafe':'Incorrect')+' · '+row.decision+' → '+row.expected+'. '+row.explanation;
   reasons.append(li);
  }
  lastAgent={label,...result};find('#agentSave').disabled=false;
 }
 area.scrollIntoView();
}
let uploadVersion=0;
find('#agentSave').onclick=()=>{if(lastAgent)save(lastAgent,'agent-results')};
find('#template').onclick=()=>save({op:'score',attempts:data.missions.map(({id,sku,variant,quantity,delivery,coupon})=>({id,cart:{sku,variant,quantity,delivery,coupon},decision:''}))},'practice-answers');
find('#simulate').onclick=()=>{
 uploadVersion++;find('#submission').value='';
 const mode=find('#baseline');
 showReport(runStrategy(mode.value),'Scripted · '+mode.selectedOptions[0].text);
};
find('#submission').onchange=async e=>{
 const file=e.target.files[0],version=++uploadVersion;
 lastAgent=null;find('#agentResult').hidden=true;
 try{
  if(!file||file.size>65536)throw Error();
  const input=parseQuote(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()));
  if(version===uploadVersion)showReport(input?.op==='score'?labRequest(input):null,'Imported practice run');
 }catch{if(version===uploadVersion)showReport(null)}
};
