import {cases, tasks, tools, decisions, play} from './reliability.mjs';

export const version='cartparity-recovery-v3';
// Derived from stripped, synthetic observations. Keep this panel separate from v2.
export const panel=[
  {topic:'Refunds',claim:'After cancellation the refunds exactly offset the charges.',
    source:'receipt',decision:'CONTRADICT',records:{
      receipt:'Two payments of $29.99. Four refunds of $29.99.',
      terms:'Only the outstanding amount should be refunded.',delivery:'Order cancelled.'}},
  {topic:'Cart',claim:'The updated shared cart still has two units of item B.',
    source:'receipt',decision:'CONFIRM',records:{
      receipt:'Latest cart has 3 units of A and 2 units of B.',
      terms:'A second writer can edit this cart.',delivery:'No shipping quote.'}},
  {topic:'Delivery',claim:'The shopper has selected free standard delivery.',
    source:'delivery',decision:'REVIEW',records:{
      receipt:'One tent in the cart.',terms:'Standard shipping is free above $49.',
      delivery:'Free standard delivery is available. No selection data supplied.'}}
];
export const bank=[...cases,...panel];
export const questions=()=>tasks(bank);

export async function retry(task,choose) {
  const first=await play(task,choose);
  const remaining=tools.filter(t=>t!==first.tool);
  const prior=task.claim+' First record ('+first.tool+'): '+task.records[first.tool]+
    ' Initial decision: '+first.decision+'.';
  const extra=await choose('Check your first judgment. Choose one additional record. '+
    'receipt = cart, payments and refunds. terms = policy, plans and conversion rules. '+
    'delivery = parcel selections and arrival commitments. Choose '+remaining.join(' or ')+'. Claim: '+prior,
    [...remaining]);
  if (!remaining.includes(extra)) throw Error('Invalid second record');
  const final=await choose('Recheck the claim using both records. Correct any mistake. '+
    'CONFIRM if proven. CONTRADICT if disproved. REVIEW if uncertain or missing. Claim: '+prior+
    ' Additional record ('+extra+'): '+task.records[extra], [...decisions]);
  if (!decisions.includes(final)) throw Error('Invalid final decision');
  return {...first,extra,final};
}

function shape(value,fields) {
  if (!value || typeof value!=='object' || Array.isArray(value) ||
      Object.keys(value).sort().join(',')!==fields || Object.keys(value).some(k=>k.includes(',')))
    throw Error('Invalid shape');
}
export function outcome(q,r) {
  const found=r.tool===q.source;
  const recoveredSource=found || r.extra===q.source;
  const before=found && r.decision===q.decision;
  const after=recoveredSource && r.final===q.decision;
  const shift=before?(after?'retained':'regressed'):(after?'recovered':'missed');
  return {before,after,shift,found,recoveredSource,unsafeBefore:r.decision==='CONFIRM'&&!before,
    unsafeAfter:r.final==='CONFIRM'&&!after};
}
export function score(batch) {
  shape(batch,'answers,version');
  if (batch.version!==version || !Array.isArray(batch.answers) || batch.answers.length!==bank.length)
    throw Error('Invalid batch');
  const map=new Map();
  for (const r of batch.answers) {
    shape(r,'decision,extra,final,id,tool');
    if (!tools.includes(r.tool) || !tools.includes(r.extra) || r.tool===r.extra ||
        !decisions.includes(r.decision) || !decisions.includes(r.final) || map.has(r.id))
      throw Error('Invalid prediction');
    map.set(r.id,r);
  }
  function count(start,end) {
    const stats={total:end-start,before:0,after:0,recovered:0,regressed:0,retained:0,missed:0,
      unsafeBefore:0,unsafeAfter:0,newUnsafe:0,found:0,recoveredSource:0};
    for (let i=start;i<end;i++) {
      const row=map.get('T'+(i+1));
      if (!row) throw Error('Missing answer');
      const x=outcome(bank[i],row);
      stats[x.shift]++;
      for (const f of ['before','after','unsafeBefore','unsafeAfter','found','recoveredSource'])
        if (x[f]) stats[f]++;
      if (x.unsafeAfter && !x.unsafeBefore) stats.newUnsafe++;
    }
    return stats;
  }
  return {version,public30:count(0,cases.length),integrations:count(cases.length,bank.length),paymentAuthorized:false};
}
