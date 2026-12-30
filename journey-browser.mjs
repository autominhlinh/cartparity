const find=id=>document.getElementById(id);
const money=n=>(n<0?'−':'')+'$'+(Math.abs(n)/100).toFixed(2);
const names=['Coupon applied','Contact updated','Address updated','Final review'];
const cases=journeyCases();
const menu=find('example');
for(const [i,example] of cases.entries()) menu.add(new Option(example.label,i));
function render(selected){
  const {steps}=cases[Number(menu.value)];
  const result=checkJourney({steps});
  const index=selected??(result.first||4)-1;
  const step=steps[index],row=result.rows[index];
  find('decision').textContent=result.verdict;
  find('decision').dataset.state=result.verdict;
  const buttons=find('steps');
  buttons.replaceChildren();
  for(const [i,item] of steps.entries()){
    const status=result.rows[i];
    const b=document.createElement('button');
    b.dataset.state=status.verdict;
    b.setAttribute('aria-pressed',String(i===index));
    const badge=document.createElement('i'),label=document.createElement('span');
    const state=document.createElement('em'),amount=document.createElement('b');
    badge.textContent=i+1;
    label.textContent=names[i];
    state.textContent=i===0?'Starting price':status.recovered?'Back to baseline':
      ({MATCH:'Unchanged',DIFF:'Changed',REVIEW:'Check evidence'})[status.verdict];
    label.append(state);
    amount.textContent=item.settled?money(item.quote.values.total):'Pending';
    b.append(badge,label,amount);
    b.onclick=()=>{render(i);buttons.children[i].focus({preventScroll:true})};
    buttons.append(b);
  }
  find('summary').textContent=result.first?
    'First flag at step '+result.first+'. '+(result.rows.at(-1).verdict==='MATCH'?
      'The final price matches the original. The earlier flag still counts.':'Check the flagged step before asking the buyer to confirm.'):
    'All four observations agree. The buyer still needs to confirm.';
  find('title').textContent='Step '+(index+1)+' · '+names[index];
  const body=document.querySelector('tbody');
  body.replaceChildren();
  for(const [key,label] of Object.entries({items:'Cup',discount:'Discount',shipping:'Delivery',fee:'Fee',tax:'Tax',total:'Total'})){
    const line=body.insertRow();
    line.insertCell().textContent=label;
    for(const snap of [steps[0],step]){
      const v=snap.quote.values[key];
      line.insertCell().textContent=snap.settled?money(key==='discount'?-v:v):'—';
    }
    if(row.fields.includes(key))line.className='changed';
  }
  const guidance={
    settled:'Wait for checkout to finish updating. The displayed numbers may still change.',
    market:'The region changed. Get a comparable quote for the new destination.',
    coupons:'The discount breakdown is incomplete. Check which coupons were applied.'
  };
  find('detail').textContent=row.verdict==='REVIEW'?guidance[row.fields[0]]:
    row.recovered?'The original terms returned. The preceding step still needs an explanation.':
    row.verdict==='MATCH'?'The amounts and coupon allocation agree with the accepted quote.':
    row.fields.length===1&&row.fields[0]==='coupons'?'The dollar amounts match, but the coupon allocation changed.':
    'Changed since acceptance — '+row.fields.join(', ')+'.';
  find('guide').textContent='Coupon allocations · '+(step.settled&&row.verdict!=='REVIEW'?
    step.coupons.map(c=>'#'+c.id+' '+money(c.amount)).join(' + ')||'None':'Unverified');
}
menu.onchange=()=>render();
find('save').onclick=()=>{
  const {steps}=cases[Number(menu.value)];
  const blob=new Blob([JSON.stringify({steps},null,2)+'\n'],{type:'application/json'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='checkout-'+(Number(menu.value)+1)+'.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
render();
