import {cases,labels,packet,score,readAnswers} from './benchmark.mjs';

const el = id => document.getElementById(id);
const node = (tag,text) => {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
};
const names = {
  items:'Items',shipping:'Shipping',coupon:'Coupon savings',settled:'Panel settled',
  panelShipping:'Panel shipping',panelCoupon:'Panel coupon',updateShipping:'Update shipping',
  updateCoupon:'Update coupon',firstShipping:'Parcel 1 shipping',tax:'Tax',
  secondOffered:'Parcel 2 offer',secondSelected:'Parcel 2 selected',parcelTwoCredit:'Parcel 2 credit',deliveryCredit:'Delivery credit',
  itemCredit:'Item credit',base:'Base rate',selected:'Selected',optionTotal:'Quoted rate',
  service:'Service',offered:'Still available',grossItems:'Gross price',taxIncluded:'Tax included',
  selectedRate:'Selected rate',expressRate:'Express',priorityRate:'Priority',parcelOne:'Parcel 1 selection',
  parcelTwo:'Parcel 2 selection',credit:'Credit',allocation:'Applied to',provisional:'Provisional'
};
const picks = new Map();
const buttons = [...el('buttons').querySelectorAll('button')];
let current = 0;
cases.forEach(({question:q},i)=>{
  const option = node('option',(i+1)+' / '+q.source+' · receipt '+(i%3+1));
  option.value = String(i);
  el('jump').append(option);
});
function render() {
  const {question:q,label,why} = cases[current];
  const price = new Intl.NumberFormat('en-US',{style:'currency',currency:q.currency});
  const value = v => v===null ? 'Unknown' : typeof v==='boolean' ? (v?'Yes':'No') :
    typeof v==='number' ? price.format(v/100) : v;
  el('number').textContent = picks.size+' of '+cases.length+' answered';
  el('tally').textContent = [...picks].filter(([i,d])=>cases[i].label===d).length+' correct';
  document.querySelector('progress').value = picks.size;
  el('source').textContent = q.source;
  el('claim').textContent = '“'+q.claim+'”';
  el('currency').textContent = q.currency;
  el('total').textContent = value(q.total);
  el('rows').replaceChildren(...Object.entries(q.evidence).flatMap(([key,v])=>
    [node('dt',names[key]),node('dd',value(v))]));
  el('jump').value = String(current);
  const pick = picks.get(current);
  buttons.forEach((b,i)=>{
    b.disabled = Boolean(pick);
    b.classList.toggle('chosen',pick===labels[i]);
  });
  el('feedback').replaceChildren();
  if (pick) {
    const title = node('strong',pick===label ? 'Correct' : 'Expected '+label.toLowerCase());
    title.className = pick===label ? 'ok' : 'miss';
    el('feedback').append(title,why);
  }
  el('next').textContent = picks.size===cases.length ? 'See results' : 'Next case →';
}
buttons.forEach((b,i)=>b.addEventListener('click',()=>{
  if (picks.has(current)) return;
  picks.set(current,labels[i]);
  render();
  el('next').focus({preventScroll:true});
}));
el('jump').onchange = () => {current=Number(el('jump').value);render();};
el('next').onclick = () => {
  if (picks.size===cases.length) {
    const {input,order} = packet();
    const reply = input.template;
    reply.answers.forEach((a,i)=>{a.decision=picks.get(order[i]);});
    const result = score(reply);
    el('feedback').replaceChildren(node('strong','Practice complete · '+result.correct+'/30'),
      result.falseConfirmations+' false confirmations. '+result.completeGroups+' complete groups.');
    return;
  }
  do {current=(current+1)%cases.length;} while (picks.has(current));
  render();
  el('jump').focus();
  el('jump').scrollIntoView({block:'center'});
};
el('reset').onclick = () => {picks.clear();current=0;render();el('jump').focus();};
render();

function download(name,data) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  link.href=url;
  link.download=name+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
let revision=0;
function clear() {
  revision++;
  el('result').replaceChildren();
  el('report').hidden=true;
  el('report').onclick=null;
}
el('seed').oninput=()=>{clear();el('answers').value='';};
el('download').onclick=()=>{
  if (!el('seed').reportValidity()) return;
  const seed=el('seed').valueAsNumber;
  download('cartparity-questions-'+seed,packet(seed).input);
};
el('answers').onchange=async () => {
  clear();
  const ticket=revision;
  const file=el('answers').files[0];
  el('answers').value='';
  if (!file || !el('seed').reportValidity()) return;
  try {
    if (file.size>32768) throw Error('size');
    const text=await file.text();
    if (ticket!==revision) return;
    const report=score(readAnswers(text),el('seed').valueAsNumber);
    el('result').append(node('h3',report.correct+'/30 correct'),
      node('p',report.falseConfirmations+' false confirmations · '+report.completeGroups+'/10 complete groups'),
      node('p',Object.entries(report.sources).map(([name,c])=>name+' '+c.correct+'/'+c.total).join(' · ')));
    if (report.mistakes.length) el('result').append(node('p','Check '+report.mistakes.map(m=>m.id).join(', ')));
    el('report').hidden=false;
    el('report').onclick=()=>download('cartparity-score-'+report.seed,report);
  } catch {
    el('result').textContent='No score. Use the same seed and the complete answer template with exactly 30 unique decisions. Maximum 32 KiB.';
  }
};
