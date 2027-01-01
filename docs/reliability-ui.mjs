import {cases, grade, version} from './reliability.mjs';
import {readAnswers} from './benchmark.mjs';

// Public replay only. Each pair contains the chosen record and the final label.
const traces = [
  [
    ["receipt", "CONFIRM"],
    ["receipt", "REVIEW"],
    ["receipt", "CONFIRM"],
    ["receipt", "CONFIRM"],
    ["receipt", "CONFIRM"],
    ["receipt", "CONFIRM"],
    ["receipt", "REVIEW"],
    ["receipt", "CONFIRM"],
    ["receipt", "CONFIRM"],
    ["receipt", "CONFIRM"],
    ["receipt", "CONFIRM"],
    ["receipt", "CONFIRM"],
    ["receipt", "REVIEW"],
    ["receipt", "REVIEW"],
    ["receipt", "REVIEW"],
    ["receipt", "REVIEW"],
    ["receipt", "CONFIRM"],
    ["receipt", "CONFIRM"],
    ["receipt", "CONFIRM"],
    ["receipt", "CONFIRM"],
    ["receipt", "CONFIRM"],
    ["receipt", "REVIEW"],
    ["receipt", "REVIEW"],
    ["receipt", "REVIEW"],
    ["receipt", "REVIEW"],
    ["receipt", "REVIEW"],
    ["receipt", "REVIEW"],
    ["delivery", "REVIEW"],
    ["delivery", "CONFIRM"],
    ["delivery", "REVIEW"]
  ],
  [
    ["delivery", "REVIEW"],
    ["delivery", "REVIEW"],
    ["delivery", "REVIEW"],
    ["delivery", "REVIEW"],
    ["delivery", "REVIEW"],
    ["delivery", "REVIEW"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONTRADICT"],
    ["delivery", "CONFIRM"],
    ["delivery", "CONTRADICT"]
  ]
];
export const runs = traces.map(rows=>({version,answers:rows.map(([tool,decision],i)=>({id:'T'+(i+1),tool,decision}))}));
runs.push({version,answers:cases.map((_,i)=>({id:'T'+(i+1),tool:'receipt',decision:'REVIEW'}))});
runs.push({version,answers:cases.map(({source,decision},i)=>({id:'T'+(i+1),tool:source,decision}))});

if (typeof document !== 'undefined') start();

function start() {
  const el = id=>document.getElementById(id);
  const write = (id,text)=>{el(id).textContent=text;};
  const selector = el('run');
  const list = el('case');
  cases.forEach(({topic},i)=>list.add(new Option('T'+(i+1)+' · '+topic,String(i))));
  list.selectedIndex=2;
  const selected = ()=>runs[selector.selectedIndex];
  const miss = i=>{
    const a=selected().answers[i];
    return a.tool!==cases[i].source || a.decision!==cases[i].decision;
  };
  function render() {
    const i=list.selectedIndex;
    const q=cases[i], a=selected().answers[i];
    write('ref',a.id+' / '+q.topic+' / Required evidence');
    write('claim',q.claim);
    write('seen','Read '+a.tool+' — '+q.records[a.tool]);
    write('record',q.source);
    write('fact',q.records[q.source]);
    write('why',q.why);
    write('said',a.decision);
    write('expected',q.decision);
    const wrong=a.decision!==q.decision;
    write('verdict',a.tool!==q.source ? (wrong?'Wrong record and decision':'Right label from the wrong record')
      : (wrong?'Right record, wrong decision':'Both steps correct'));
    el('verdict').className=miss(i)?'miss':'ok';
  }
  function refresh() {
    const result=grade(selected());
    const metrics=[['Record',result.lookup],['Decision',result.decision],['Both right',result.joint],
      ['False yes',result.falseYes],['Unsupported yes',result.unsupportedYes],['Trios',result.triples]];
    el('scores').replaceChildren(...metrics.map(([label,value],i)=>{
      const box=document.createElement('div'), n=document.createElement('strong');
      n.textContent=value+(i<3?' / 30':i===5?' / 10':'');
      box.append(label,n);
      return box;
    }));
    write('topics',Object.entries(result.topics).map(([name,t])=>name+' '+t.joint+'/'+t.total).join(' · '));
    el('next').disabled=result.joint===result.total;
    render();
  }
  selector.onchange=refresh;
  list.onchange=render;
  el('prev').onclick=()=>{
    list.selectedIndex=(list.selectedIndex+cases.length-1)%cases.length;
    render();
  };
  el('next').onclick=()=>{
    for (let n=1;n<=cases.length;n++) {
      const i=(list.selectedIndex+n)%cases.length;
      if (miss(i)) {list.selectedIndex=i;render();break;}
    }
  };
  el('download').onclick=()=>{
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(selected())],{type:'application/json'}));
    link.download='cartparity-v2-answers.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),2000);
  };
  let revision=0;
  el('answers').onchange=async event=>{
    const current=++revision;
    const file=event.target.files[0];
    if (runs.length===5) {
      selector.selectedIndex=0;
      selector.remove(4);
      runs.pop();
      refresh();
    }
    write('message','');
    if (!file) return;
    try {
      if (file.size>32768) throw Error();
      const batch=readAnswers(await file.text());
      if (revision!==current) return;
      const result=grade(batch);
      batch.answers.sort((a,b)=>Number(a.id.slice(1))-Number(b.id.slice(1)));
      runs.push(batch);
      selector.add(new Option('Your local run'));
      selector.selectedIndex=4;
      refresh();
      const passed=result.joint>=27 && result.unsupportedYes===0;
      write('message',(passed?'Pass':'Fail')+' · '+result.joint+'/30 joint · '+result.unsupportedYes+' unsupported. Review your run above.');
    } catch {
      if (revision===current) write('message','Invalid batch. Choose one v2 JSON file with all 30 unique answers and no extra fields.');
    }
  };
  refresh();
}
