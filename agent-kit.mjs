import {sampleHandoff} from './handoff-demo.mjs';
import {checkHandoff} from './handoff.mjs';
import {pathToFileURL} from 'node:url';

export function practice(kind = 'same', now = Math.floor(Date.now()/1000)) {
  const {agent} = sampleHandoff('same',now);
  agent.lines.push({sku:'cup',variant:'red',quantity:1,unit:1200},
    {sku:'lid',variant:'standard',quantity:2,unit:300});
  agent.context.delivery = 'free';
  agent.values = {items:4200, shipping:0, fee:200, discount:600, tax:380, total:4180};
  agent.breakdown = {
    coupons:[{code:'welcome',amount:400},{code:'loyal',amount:200}],
    fees:[{code:'packing',amount:200}], taxes:[{code:'sales',amount:380}]
  };
  const store = structuredClone(agent);
  store.capturedAt = now-5;
  const view = structuredClone(store);
  view.capturedAt = now;
  view.lines.reverse();
  switch (kind) {
    case 'same': break;
    case 'swap':
      view.lines[1].quantity++;
      view.lines[2].quantity--;
      break;
    case 'credit':
      store.breakdown.coupons[0].amount -= 100;
      store.breakdown.coupons[1].amount += 100;
      break;
    case 'partial': delete view.breakdown; break;
    default: throw Error('Choose same, swap, credit or partial.');
  }
  return {agent,store,view};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const command = process.argv[2];
  if (command === 'verify') {
    for (const [kind,expected] of Object.entries({
      same:'MATCH view',swap:'DIFF view quantity',credit:'DIFF store coupons',partial:'REVIEW view breakdown'
    })) {
      const r = checkHandoff(practice(kind));
      const actual = [r.verdict,r.stage,...r.fields].join(' ');
      console.log(kind,actual,r.action);
      if (expected !== actual || r.paymentAuthorized !== false) process.exitCode = 1;
    }
  } else if (['same','swap','credit','partial'].includes(command)) {
    console.log(JSON.stringify(practice(command),null,2));
  } else {
    console.error('node agent-kit.mjs verify|same|swap|credit|partial');
    process.exitCode = 2;
  }
}
