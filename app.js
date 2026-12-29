const $=s=>document.querySelector(s);
const names=['Items','Shipping','Service fee','Discount','Tax','Payable'];
const data=examples();
let inputs,result,active=0;
const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
function save(name,obj){
  const link=node('a','');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)+'\n'],{type:'application/json'}));
  link.download=name+'.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
const money=(n,c)=>new Intl.NumberFormat('en-US',{style:'currency',currency:c,minimumFractionDigits:scales[c],maximumFractionDigits:scales[c]}).format(n/10**scales[c]);
function render(a,b,origin){
  inputs=[a,b];result=compare(a,b);
  const r=result, example=origin==='Example',valid=r.verdict!=='REVIEW';
  const pair=inputs.map(q=>inspect(q).quote);
  $('#badge').textContent=origin;
  $('#mug').style.display=example?'':'none';
  $('#basket').textContent=example?'Blue mug × 1':origin==='Manual'?'Entered amounts':'Imported quotes';
  $('#meta').textContent=example?a.currency+' · Guest · '+(active===2?'Two delivery methods':'Ground shipping'):valid?r.currency+' · '+(a.context.taxMode==='inclusive'?'Tax included':'Tax added separately'):'Comparison paused';
  $('#choose').value=example?String(active):'';
  $('#more').value=example&&active>=6?String(active):'';
  document.querySelectorAll('nav button').forEach((btn,i)=>btn.setAttribute('aria-pressed',example&&active===i));
  const body=$('tbody');body.replaceChildren();
  amounts.forEach((k,i)=>{
    const tr=body.insertRow(),sign=k==='discount'?-1:1;
    tr.insertCell().textContent=names[i]+(k==='tax'&&a.context?.taxMode==='inclusive'?' (incl.)':'');
    for(let j=0;j<2;j++){
      const v=pair[j]?.values[k]??(example?inputs[j].values[k]:null);
      tr.insertCell().textContent=v==null?'—':money(v?sign*v:0,pair[j]?.currency??inputs[j].currency);
    }
    const diff=valid?sign*(pair[1].values[k]-pair[0].values[k]):0;
    tr.insertCell().textContent=diff?(diff>0?'+':'−')+money(Math.abs(diff),r.currency):'—';
    if(diff)tr.className=diff>0?'up':'down';
  });
  $('#answer').dataset.v=r.verdict;
  $('.symbol').textContent={MATCH:'✓',REVIEW:'?',DIFF:'!'}[r.verdict];
  let title,why;
  if(!valid){
    title='Check the quotes first';
    const side={agent:'agent',store:'store',both:'two'}[r.side];
    why=r.reason==='different'?'The two quotes differ in '+r.field+'. Use the same conditions before comparing.':
      r.reason==='balance'?'The '+side+' total does not add up. Check discounts and whether tax is included.':
      'Check the '+side+' quote ('+r.field+'). Supply a complete amount and matching context. Unknown values cannot be treated as zero.';
    if(example&&active===2) why='The store uses ground shipping and the agent uses express. Choose the same service first.';
    if(example&&active===3) why='The agent left tax blank. Ask for a tax amount before comparing totals.';
  }else if(r.verdict==='MATCH'){
    title='These quotes match';why='All six amounts agree under the supplied conditions. Check the order before paying.';
  }else{
    title=r.payableDelta?'The agent quotes '+money(Math.abs(r.payableDelta),r.currency)+(r.payableDelta>0?' more':' less'):'Same total, different breakdown';
    const list=r.changes.filter(x=>x.field!=='total').map(x=>names[amounts.indexOf(x.field)]+' '+(x.delta>0?'increased':'decreased')+' by '+money(Math.abs(x.delta),r.currency)+'.');
    why=list.join(' ')+' Check the pricing rules before proceeding.';
  }
  $('#verdict').textContent=title;$('#why').textContent=why;
  $('pre').textContent=JSON.stringify(r,null,2);
}
function sample(i){active=i;render(data[i].store,data[i].agent,'Example')}
$('#choose').add(new Option('Try an example','',false,false));$('#choose').options[0].disabled=true;
$('#more').add(new Option('More scenarios',''));$('#more').options[0].disabled=true;
$('#more').onchange=e=>sample(+e.target.value);
data.forEach(({label},i)=>{
  if(i>=6)$('#more').add(new Option(label,String(i)));
  if(i<6){const b=node('button',label);b.onclick=()=>sample(i);$('nav').append(b)}
  $('#choose').add(new Option(label,String(i)));
});
$('#choose').onchange=e=>sample(+e.target.value);
$('#reset').onclick=()=>sample(0);
$('#report').onclick=()=>save('comparison',result);
const panel=$('#panel'),content=$('#content');
function modal(title){
  content.replaceChildren();$('#heading').textContent=title;$('#error').textContent='';
  panel.showModal();
}
function action(text,fn,primary=false){
  const b=node('button',text);b.onclick=fn;b.className=primary?'primary':'link';content.append(b);
}
function samples(){
  const [store,agent]=pair();
  for(const [k,q] of [['store',store],['agent',agent]]){
    action('Save '+k+'.json',()=>save(k,q));content.append(node('br',''));
  }
}
$('#sample').onclick=()=>{modal('Try a pair of files');content.append(node('p','Save both files. Choose Import JSON and drop each file on its matching side. Look for a fee offset by a discount.'));samples()};
$('#guide').onclick=()=>{
  modal('How to compare quotes');
  for(const text of ['Try Hidden by a discount. Both totals agree, but two lines changed. Open Agent result to see exactly which ones.',
    'For your own comparison, use Enter amounts. Make sure both quotes have the same products, quantities, delivery, tax region, offers and time window.',
    'For JSON, use the stripped examples below. Complete shop exports contain private data and are rejected. Files must be UTF-8 and at most 64 KiB each.',
    'A difference calls for a pricing check. A review means evidence is missing or the conditions differ. A match only covers the supplied lines. No result approves payment.'])content.append(node('p',text));
  content.append(node('p','Testing a WooCommerce store? The integration guide below the comparison shows how to read a classic cart and its Store API snapshot locally.'));
  samples();
};
function close(){panel.close();content.replaceChildren()}
$('#close').onclick=close;
panel.addEventListener('cancel',()=>content.replaceChildren());
$('#edit').onclick=()=>{
  modal('Enter amounts');
  content.innerHTML='<p>Use the printed totals. Enter discounts as positive amounts and zero only when confirmed.</p><div class="line"><label for="currency">Currency</label><select id="currency"></select><select id="tax" aria-label="Tax treatment"><option value="exclusive">Add tax</option><option value="inclusive">Tax included</option></select></div><div class="line"><b>Amount</b><b>Store</b><b>Agent</b></div>';
  Object.keys(scales).forEach(c=>$('#currency').add(new Option(c,c)));
  const previous=result.verdict==='REVIEW'?[null,null]:inputs.map(x=>inspect(x).quote);
  if(previous.every(Boolean)&&previous[0].currency===previous[1].currency){
    $('#currency').value=previous[0].currency;$('#tax').value=previous[0].context.taxMode;
  }
  amounts.forEach((k,i)=>{
    const line=node('div','');line.className='line';line.append(node('span',names[i]));
    for(let j=0;j<2;j++){
      const f=node('input','');f.id=k+j;f.inputMode='decimal';f.autocomplete='off';
      f.setAttribute('aria-label',(j?'Agent ':'Store ')+names[i]);
      const old=previous[j];
      if(old&&old.currency===$('#currency').value)f.value=(old.values[k]/10**scales[old.currency]).toFixed(scales[old.currency]);
      line.append(f);
    }
    content.append(line);
  });
  function clear(){content.querySelectorAll('.line input').forEach(el=>el.value='');$('#same').checked=false}
  $('#currency').onchange=clear;
  $('#tax').onchange=()=>{$('#same').checked=false};
  action('Clear amounts',clear);
  const label=node('label','');label.innerHTML='<input id="same" type="checkbox" style="width:auto"> Same basket, buyer, delivery, market, time and offer rules.';content.append(label);
  action('Compare amounts',()=>{
    if(!$('#same').checked){$('#error').textContent='Confirm matching conditions or request new quotes.';return}
    const c=$('#currency').value;
    let field;
    try{
      const pair=[0,1].map(j=>{
        const q=structuredClone(data[0].store);
        q.currency=q.context.expectedCurrency=c;q.lines[0].sku='manual';
        q.context.taxMode=$('#tax').value;
        for(const k of amounts){field=$('#'+k+j);q.values[k]=decimal(field.value.trim(),c)}
        return q;
      });
      for(const q of pair)if(!inspect(q).ok){
        $('#error').textContent=(q===pair[0]?'Store':'Agent')+' total does not add up. Check tax and discount.';return
      }
      close();render(...pair,'Manual');
    }catch{$('#error').textContent='Use non-negative amounts with up to '+scales[c]+' decimal places.';field.focus()}
  },true);
};
$('#import').onclick=()=>{
  modal('Import two quotes');
  content.append(node('p','Drop one anonymous JSON file per side or choose a file. Use the sample format. Each file can be up to 64 KiB.'));
  const files=[];
  for(const side of ['Store','Agent']){
    const j=files.length;files.push(null);
    const box=node('label',side+' quote'),input=node('input',''),status=node('span','');
    input.type='file';input.accept='.json';box.className='drop';box.append(input,status);content.append(box);
    function set(list){
      files[j]=null;status.textContent='';$('#error').textContent='';
      if(list.length!==1||!list[0].size||list[0].size>65536){status.textContent='Choose one non-empty file up to 64 KiB.';return}
      files[j]=list[0];status.textContent='Ready to check';
    }
    input.onchange=()=>set(input.files);
    box.ondragover=e=>{e.preventDefault();box.classList.add('over')};
    box.ondragleave=()=>box.classList.remove('over');
    box.ondrop=e=>{e.preventDefault();box.classList.remove('over');input.value='';set(e.dataTransfer.files)};
  }
  action('Compare files',async e=>{
    const button=e.currentTarget;
    if(!files.every(Boolean)){$('#error').textContent='Choose both files first.';return}
    button.disabled=true;
    const pending=[...files];
    try{
      const qs=await Promise.all(pending.map(async f=>parseQuote(new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer()))));
      if(!button.isConnected||pending.some((f,j)=>f!==files[j]))return;
      if(!qs.every(x=>x&&typeof x==='object'))throw Error();
      close();render(...qs,'Files');
    }catch{if(button.isConnected)$('#error').textContent='Check both files. Use valid JSON with unique keys and whole minor units.'}
    finally{button.disabled=false}
  },true);
  samples();
};
for(const event of ['dragover','drop'])window.addEventListener(event,e=>e.preventDefault());
sample(0);
