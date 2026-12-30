import {compare,inspect} from './core.mjs';

const events=['accepted','refresh','contact','address','shipping','retry','confirm'];
function exactShape(value,keys){
  return value && typeof value==='object' && !Array.isArray(value) &&
    Object.keys(value).length===keys.length && keys.every(k=>Object.hasOwn(value,k));
}

// Coupons are local integer aliases. Never print their identifiers or amounts.
function evidence(step,index){
  if(!exactShape(step,['step','event','settled','quote','coupons']) ||
     step.step!==index+1 || !events.includes(step.event) ||
     (index===0)!==(step.event==='accepted')) return 'sequence';
  if(step.settled!==true) return 'settled';
  const parsed=inspect(step.quote);
  if(!parsed.ok) return parsed.field;
  const coupons=step.coupons;
  if(!Array.isArray(coupons) || coupons.length>16) return 'coupons';
  const amountsById=new Map();
  let allocated=0;
  for(const entry of coupons){
    if(!exactShape(entry,['id','amount']) || !Number.isSafeInteger(entry.id) ||
       entry.id<1 || entry.id>999 || amountsById.has(entry.id) ||
       !Number.isSafeInteger(entry.amount) || entry.amount<1 || entry.amount>1e12) return 'coupons';
    amountsById.set(entry.id,entry.amount);
    allocated+=entry.amount;
  }
  if(allocated!==parsed.quote.values.discount) return 'coupons';
  return {quote:step.quote,coupons:amountsById};
}

function against(a,b){
  const result=compare(a.quote,b.quote);
  if(result.verdict==='REVIEW') return {verdict:'REVIEW',fields:[result.field]};
  const fields=result.changes.map(c=>c.field);
  if(a.coupons.size!==b.coupons.size ||
     [...a.coupons].some(([id,amount])=>b.coupons.get(id)!==amount)) fields.push('coupons');
  return {verdict:fields.length?'DIFF':'MATCH',fields};
}

function summarize(rows){
  const fields=[...new Set(rows.flatMap(row=>row.fields))];
  const first=rows.find(row=>row.verdict!=='MATCH')?.step ?? null;
  const verdict=rows.some(row=>row.verdict==='REVIEW')?'REVIEW':first?'DIFF':'MATCH';
  const exitCode={MATCH:0,DIFF:1,REVIEW:2}[verdict];
  return {verdict,exitCode,first,fields,rows,
    action:['confirm_with_buyer','review_changes','collect_evidence'][exitCode]};
}

// A settled observation is always checked against the original agreement.
// An invalid observation breaks adjacency, never the agreement.
export function checkJourney(input){
  const invalid=()=>summarize([{step:1,verdict:'REVIEW',fields:['journey']}]);
  try{
    if(!exactShape(input,['steps']) || !Array.isArray(input.steps) ||
       input.steps.length<2 || input.steps.length>24) return invalid();
    const rows=[];
    let baseline,previous;
    for(let index=0;index<input.steps.length;index++){
      const step=index+1;
      const item=evidence(input.steps[index],index);
      if(typeof item==='string'){
        rows.push({step,verdict:'REVIEW',fields:[item]});
        if(!index) break;
        previous=undefined;
        continue;
      }
      if(!index) baseline=item;
      const decision=against(baseline,item);
      const row={step,...decision};
      if(previous && decision.verdict!=='REVIEW'){
        const delta=against(previous,item);
        row.changed=delta.fields;
        row.recovered=decision.verdict==='MATCH' && delta.verdict==='DIFF';
      }
      rows.push(row);
      previous=decision.verdict==='REVIEW'?undefined:item;
    }
    return summarize(rows);
  }catch{return invalid()}
}

// The caller supplies a projection from an instrumented test page, never a URL.
export function createJourney(){
  const steps=[];
  let busy=false;
  return {
    async capture(page,event,project){
      if(busy || steps.length>=24) throw Error('Capture 2 to 24 steps in sequence');
      busy=true;
      const step=steps.length+1;
      try{
        const snapshot=await project(page);
        if(!exactShape(snapshot,['settled','quote','coupons'])) throw Error();
        const frame=structuredClone({step,event,...snapshot});
        if(typeof evidence(frame,step-1)==='string') throw Error();
        steps.push(frame);
      }catch{
        steps.push({step,event,settled:false,quote:null,coupons:[]});
        throw Error('Missing or invalid checkout evidence');
      }finally{busy=false}
    },
    result(){return checkJourney(busy?null:{steps})}
  };
}
