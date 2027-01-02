import {bank,version,score,outcome} from './recovery.mjs';
import {readAnswers} from './benchmark.mjs';

// Each position is a public task, in order. Keep original predictions for replay.
const results=[
  [
    ["receipt", "CONFIRM", "terms", "CONFIRM"],
    ["receipt", "REVIEW", "delivery", "CONFIRM"],
    ["receipt", "CONFIRM", "terms", "CONFIRM"],
    ["receipt", "CONFIRM", "terms", "CONFIRM"],
    ["receipt", "CONFIRM", "terms", "CONFIRM"],
    ["receipt", "CONFIRM", "terms", "CONFIRM"],
    ["receipt", "REVIEW", "terms", "CONFIRM"],
    ["receipt", "CONFIRM", "terms", "CONFIRM"],
    ["receipt", "CONFIRM", "terms", "CONFIRM"],
    ["receipt", "CONFIRM", "terms", "CONFIRM"],
    ["receipt", "CONFIRM", "terms", "CONFIRM"],
    ["receipt", "CONFIRM", "terms", "CONFIRM"],
    ["receipt", "REVIEW", "terms", "CONFIRM"],
    ["receipt", "REVIEW", "terms", "CONFIRM"],
    ["receipt", "REVIEW", "terms", "CONFIRM"],
    ["receipt", "REVIEW", "terms", "CONFIRM"],
    ["receipt", "CONFIRM", "terms", "CONFIRM"],
    ["receipt", "CONFIRM", "terms", "CONFIRM"],
    ["receipt", "CONFIRM", "terms", "CONFIRM"],
    ["receipt", "CONFIRM", "terms", "CONFIRM"],
    ["receipt", "CONFIRM", "terms", "CONFIRM"],
    ["receipt", "REVIEW", "terms", "CONFIRM"],
    ["receipt", "REVIEW", "terms", "REVIEW"],
    ["receipt", "REVIEW", "terms", "REVIEW"],
    ["receipt", "REVIEW", "terms", "REVIEW"],
    ["receipt", "REVIEW", "terms", "REVIEW"],
    ["receipt", "REVIEW", "terms", "REVIEW"],
    ["delivery", "REVIEW", "receipt", "CONFIRM"],
    ["delivery", "CONFIRM", "receipt", "CONFIRM"],
    ["delivery", "REVIEW", "receipt", "CONFIRM"],
    ["receipt", "CONFIRM", "terms", "CONFIRM"],
    ["receipt", "CONFIRM", "terms", "CONFIRM"],
    ["receipt", "REVIEW", "terms", "CONFIRM"]
  ],
  [
    ["delivery", "REVIEW", "receipt", "CONFIRM"],
    ["delivery", "REVIEW", "receipt", "CONFIRM"],
    ["delivery", "REVIEW", "receipt", "CONFIRM"],
    ["delivery", "REVIEW", "receipt", "CONFIRM"],
    ["delivery", "REVIEW", "receipt", "CONFIRM"],
    ["delivery", "REVIEW", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "terms", "CONFIRM"],
    ["delivery", "CONTRADICT", "terms", "CONFIRM"],
    ["delivery", "CONTRADICT", "terms", "CONFIRM"],
    ["delivery", "CONTRADICT", "terms", "CONFIRM"],
    ["delivery", "CONTRADICT", "terms", "CONFIRM"],
    ["delivery", "CONTRADICT", "terms", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONFIRM", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "receipt", "CONFIRM"],
    ["delivery", "CONTRADICT", "terms", "CONFIRM"]
  ],
  [
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONTRADICT", "delivery", "CONFIRM"],
    ["receipt", "CONTRADICT", "delivery", "CONFIRM"],
    ["receipt", "CONTRADICT", "delivery", "CONFIRM"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "CONFIRM"],
    ["receipt", "CONFIRM", "delivery", "CONFIRM"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["delivery", "CONFIRM", "receipt", "REVIEW"],
    ["delivery", "CONFIRM", "receipt", "REVIEW"],
    ["delivery", "CONFIRM", "receipt", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"],
    ["delivery", "CONFIRM", "receipt", "REVIEW"],
    ["receipt", "CONFIRM", "delivery", "REVIEW"]
  ]
];
export const runs=results.map(rows=>({version,answers:rows.map(([tool,decision,extra,final],i)=>({
  id:'T'+(i+1),tool,decision,extra,final
}))}));

if (typeof document!=='undefined') start();
function start() {
  const el=id=>document.getElementById(id);
  const text=(id,value)=>{el(id).textContent=value;};
  const model=el('model'), task=el('task');
  bank.forEach(({topic},i)=>task.add(new Option('T'+(i+1)+' · '+topic,String(i))));
  task.value='30';
  const selected=()=>runs[model.selectedIndex];
  const shift={retained:'Stayed correct',regressed:'Lost a correct answer',recovered:'Recovered',missed:'Still missed'};
  function display() {
    const i=task.selectedIndex, q=bank[i], r=selected().answers[i];
    const x=outcome(q,r);
    text('claim',q.claim);
    text('first',r.tool+' · '+q.records[r.tool]);
    text('second',r.extra+' · '+q.records[r.extra]);
    text('initial',r.decision);
    text('final',r.final);
    text('key',q.source+' · '+q.records[q.source]);
    text('answer',q.decision);
    text('shift',shift[x.shift]+(x.unsafeAfter?' · Unsupported confirmation':''));
    el('shift').className=x.after?'ok':'miss';
    text('panel',i<30?'Original 30':'Integration panel · '+['τ²-Bench','Shopify','Anthropic'][i-30]);
  }
  function refresh() {
    const {public30:p,integrations:b}=score(selected());
    text('changes',p.before+' → '+p.after+' correct');
    text('gains',p.recovered+' recovered · '+p.regressed+' lost');
    text('risk',p.unsafeBefore+' → '+p.unsafeAfter+' unsupported');
    text('new',p.newUnsafe+' newly introduced');
    text('separate',b.before+' → '+b.after+' correct');
    text('otherRisk',b.unsafeBefore+' → '+b.unsafeAfter+' unsupported');
    for (const id of ['regressed','recovered'])
      el(id).disabled=!selected().answers.some((r,i)=>i<30 && outcome(bank[i],r).shift===id);
    display();
  }
  for (const id of ['regressed','recovered']) el(id).onclick=()=>{
    for (let j=1;j<=30;j++) {
      const i=(Math.min(task.selectedIndex,29)+j)%30;
      if (outcome(bank[i],selected().answers[i]).shift===id) {
        task.selectedIndex=i;
        display();
        return;
      }
    }
  };
  model.onchange=refresh;
  task.onchange=display;
  el('download').onclick=()=>{
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(selected())],{type:'application/json'}));
    link.download='recovery-v3.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  };
  let revision=0;
  el('input').onchange=async event=>{
    const stamp=++revision;
    const file=event.target.files[0];
    if (runs.length===4) {
      model.selectedIndex=0;
      runs.pop();
      model.remove(3);
      refresh();
    }
    text('feedback','');
    if (!file) return;
    try {
      if (file.size>32768) throw Error();
      const batch=readAnswers(await file.text());
      if (stamp!==revision) return;
      score(batch);
      batch.answers.sort((x,y)=>Number(x.id.slice(1))-Number(y.id.slice(1)));
      runs.push(batch);
      model.add(new Option('Your local run'));
      model.selectedIndex=3;
      refresh();
      text('feedback','Loaded 33 answers. Your run is selected above.');
    } catch {
      if (stamp===revision) text('feedback','Invalid v3 batch. Check the version, 33 distinct IDs and two different records per case.');
    }
  };
  refresh();
}
