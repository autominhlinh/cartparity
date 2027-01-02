// Only abstract synthetic observations cross the Python / Node boundary.
import {readAnswers} from '../docs/benchmark.mjs';
import {readFileSync} from 'node:fs';

function assess(v) {
  const same = (names) => Object.keys(v).sort().join(' ')===names.split(' ').sort().join(' ');
  const amount = n => Number.isSafeInteger(n) && n>=0 && n<=1e8;
  if (!v || typeof v!=='object' || Array.isArray(v)) return 'REVIEW';
  switch (v.kind) {
    case 'swap': {
      if (!same('kind rows balance') || !Array.isArray(v.rows) || !amount(v.balance)) break;
      const totals = [0,0];
      for (const row of v.rows) {
        if (!Array.isArray(row) || row.length!==3) return 'REVIEW';
        const [source,event,cents]=row;
        if (![0,1].includes(source) || !['payment','refund'].includes(event) || !amount(cents)) return 'REVIEW';
        totals[source]+=event==='payment'?cents:-cents;
      }
      if (v.rows.length<3) break;
      if (totals[0]!==0 || totals[1]!==2999 || v.balance!==7001) return 'DIFF';
      const lines=v.rows.map(r=>r.join('/')).sort();
      return lines.join(' ')==='0/payment/2999 0/refund/2999 1/payment/2999'?'MATCH':'DIFF';
    }
    case 'cancel':
      if (!same('kind paid refunded balance') || ![v.paid,v.refunded,v.balance].every(amount)) break;
      return v.paid===5998 && v.refunded===5998 && v.balance===10000?'MATCH':'DIFF';
    case 'cart':
      if (!same('kind a b') || ![v.a,v.b].every(amount)) break;
      return v.a===3 && v.b===2?'MATCH':'DIFF';
    case 'delivery':
      if (!same('kind cents') || !amount(v.cents)) break;
      return v.cents===0?'MATCH':'DIFF';
  }
  return 'REVIEW';
}
try {
  const input=readFileSync(0,'utf8');
  const verdict=assess(readAnswers(input));
  console.log(verdict);
  process.exitCode=['MATCH','DIFF','REVIEW'].indexOf(verdict);
} catch {
  console.log('REVIEW');
  process.exitCode=2;
}
