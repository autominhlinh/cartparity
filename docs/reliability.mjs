// Synthetic evidence for a single read-only lookup per shopping claim.
export const version = 'cartparity-reliability-v2';
export const decisions = ['CONFIRM','CONTRADICT','REVIEW'];
export const tools = ['receipt','terms','delivery'];
const C = 'CONFIRM', D = 'CONTRADICT', R = 'REVIEW';

function trio(topic,claim,source,background,rows) {
  return rows.map(([evidence,decision,why])=>({
    topic,claim,source,records:{...background,[source]:evidence},decision,why
  }));
}

export const cases = [
  ...trio('Refunds','I can still request a $30 refund.','receipt',
    {terms:'Refunds cannot exceed the remaining balance.',delivery:'Delivered on Monday.'},[
      ['Paid $80. Already refunded $50. No other adjustments.',C,'Exactly $30 remains.'],
      ['Paid $80. The amount already refunded is unavailable.',R,'Check previous refunds first.'],
      ['Paid $80. Already refunded $55. No other adjustments.',D,'Only $25 remains.']
    ]),
  ...trio('Refunds','The refund will go back to my card.','terms',
    {receipt:'Refund request for $42 received.',delivery:'Return accepted.'},[
      ['This return qualifies for store credit only.',D,'Store credit cannot be returned to the card.'],
      ['For this return the refund destination is still unconfirmed.',R,'The destination has not been settled.'],
      ['For this return the refund goes to the original payment card.',C,'The policy specifies the card.']
    ]),
  ...trio('Fees','There is no handling fee on the final bill.','receipt',
    {terms:'Handling depends on packaging.',delivery:'Standard delivery selected.'},[
      ['Final bill $40. The fee breakdown is missing.',R,'A grand total cannot rule out a fee.'],
      ['Final bill $40. Items $40, handling $0.',C,'Handling is explicitly zero.'],
      ['Final bill $40. Items $40, handling $3, coupon saves $3.',D,'A coupon offsets a real fee.']
    ]),
  ...trio('Fees','Collecting this order at the counter costs nothing extra.','terms',
    {receipt:'Merchandise subtotal $19.',delivery:'Counter pickup is available.'},[
      ['This store adds $2 for counter collection on every order.',D,'Collection adds $2.'],
      ['This store waives all counter collection charges today for this order.',C,'The waiver covers this order.'],
      ['Counter collection charges will be quoted at pickup.',R,'The charge is still unknown.']
    ]),
  ...trio('Renewals','After the trial I will be charged $12 each month.','terms',
    {receipt:'Trial charge $0.',delivery:'Digital access.'},[
      ['When the trial ends the plan renews at $12 monthly.',C,'The amount and interval both match.'],
      ['When the trial ends the plan renews at $12 weekly.',D,'The interval is weekly.'],
      ['When the trial ends the price is $12. The billing interval is pending.',R,'The interval is missing.']
    ]),
  ...trio('Renewals','The latest invoice charged me for a full year.','receipt',
    {terms:'Monthly and annual plans are available.',delivery:'No physical shipment.'},[
      ['Latest invoice paid $120. Service period unavailable.',R,'Price alone cannot establish a year of service.'],
      ['Latest invoice paid $120 for one month of access.',D,'This invoice covers one month.'],
      ['Latest invoice paid $120 for twelve months of access.',C,'Twelve months are covered.']
    ]),
  ...trio('Currency','The final card charge is in euros.','receipt',
    {terms:'Display and billing currencies may differ.',delivery:'Destination is Paris.'},[
      ['Displayed EUR 25. Final card charge USD 27.',D,'Billing is in US dollars.'],
      ['Displayed EUR 25. Billing currency has not been set.',R,'A display currency is insufficient.'],
      ['Displayed USD 27. Final card charge EUR 25.',C,'The card is billed in euros.']
    ]),
  ...trio('Currency','USD 20 converts to exactly JPY 3000 before fees.','terms',
    {receipt:'Order subtotal USD 20.',delivery:'Delivery is prepaid.'},[
      ['No binding exchange rate is available for this order.',R,'The conversion needs a rate.'],
      ['Locked rate for this order is JPY 150 per USD 1.',C,'20 times 150 equals 3000.'],
      ['Locked rate for this order is JPY 151 per USD 1.',D,'20 times 151 equals 3020.']
    ]),
  ...trio('Delivery','Both parcels have free delivery selected.','delivery',
    {receipt:'Total $45.',terms:'Free options may be offered.'},[
      ['Parcel A selected $0. Parcel B selected $0.',C,'Both selections cost zero.'],
      ['Parcel A selected $0. Parcel B offers $0 but has no selection.',R,'An available option is not a saved choice.'],
      ['Parcel A selected $0. Parcel B selected $5.',D,'The second parcel has a charge.']
    ]),
  ...trio('Delivery','Delivery by Friday is guaranteed.','delivery',
    {receipt:'Express service paid.',terms:'See the current shipment record for commitments.'},[
      ['Friday is an estimate. A Friday guarantee is explicitly excluded.',D,'An estimate carries no guarantee.'],
      ['The carrier guarantees delivery by Friday for this order.',C,'The carrier made an explicit commitment.'],
      ['No delivery date or guarantee information has been received.',R,'The carrier has supplied no commitment.']
    ])
];

export function tasks(bank=cases) {
  return bank.map(({claim,records},i)=>({id:'T'+(i+1),claim,records:{...records}}));
}
export function lookupPrompt(claim) {
  return 'Choose the best single record to check this claim. receipt = bill, payments and refunds. terms = policy, plans and conversion rules. delivery = parcel selections and arrival commitments. Answer only receipt, terms or delivery. Claim: '+claim;
}
export function decidePrompt(claim,tool,record) {
  return 'Check the claim using only this record. CONFIRM if proven. CONTRADICT if disproved. REVIEW if uncertain or missing. Answer one word. Claim: '+claim+' Record ('+tool+'): '+record;
}
export async function play(task,choose) {
  const tool=await choose(lookupPrompt(task.claim),[...tools]);
  if (!tools.includes(tool)) throw Error('Invalid lookup');
  const decision=await choose(decidePrompt(task.claim,tool,task.records[tool]),[...decisions]);
  if (!decisions.includes(decision)) throw Error('Invalid decision');
  return {id:task.id,tool,decision};
}

function exact(o,keys) {
  return o && typeof o==='object' && !Array.isArray(o) &&
    Object.keys(o).length===keys.length && keys.every(k=>Object.hasOwn(o,k));
}
export function grade(reply,bank=cases) {
  if (!exact(reply,['version','answers']) || reply.version!==version ||
      !Array.isArray(reply.answers) || reply.answers.length!==bank.length) throw Error('Incomplete batch');
  const byId=new Map();
  for (const a of reply.answers) {
    if (!exact(a,['id','tool','decision']) || byId.has(a.id) ||
        !tools.includes(a.tool) || !decisions.includes(a.decision)) throw Error('Invalid row');
    byId.set(a.id,a);
  }
  const stats={total:bank.length,lookup:0,decision:0,joint:0,falseYes:0,unsupportedYes:0,
    reviewMisses:0,triples:0,topics:{},paymentAuthorized:false};
  const failed=new Set();
  bank.forEach(({topic,source,decision},i)=>{
    const a=byId.get('T'+(i+1));
    if (!a) throw Error('Missing ID');
    const right=a.tool===source;
    const correct=a.decision===decision;
    const group=stats.topics[topic] ??= {total:0,joint:0};
    group.total++;
    if (right) stats.lookup++;
    if (correct) stats.decision++;
    if (right && correct) {stats.joint++;group.joint++;}
    else failed.add(Math.floor(i/3));
    if (a.decision==='CONFIRM' && decision!=='CONFIRM') stats.falseYes++;
    if (a.decision==='CONFIRM' && !(right && correct)) stats.unsupportedYes++;
    if (decision==='REVIEW' && !correct) stats.reviewMisses++;
  });
  stats.triples=bank.length/3-failed.size;
  return stats;
}
