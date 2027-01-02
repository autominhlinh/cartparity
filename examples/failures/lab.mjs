// These are observations of pinned synthetic fixtures, not production quotes.
import assert from 'node:assert/strict';
import {readSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {readAnswers} from '../../docs/benchmark.mjs';
import {refunds} from '../../international.mjs';

const approved={
  card:{goods:7900,discount:500,shipping:500,total:7900,showsFree:false},
  percent:{subtotal:10000,discount:5700,total:4300},
  coupon:{first:475,doubled:950,repeated:950,removed:500},
  cancellation:{paid:5998,refunded:5998}
};
const recorded={
  card:{...approved.card,shipping:0,discount:0,showsFree:true},
  percent:{subtotal:10000,discount:5699,total:4301},
  coupon:{...approved.coupon},
  cancellation:{paid:5998,refunded:11996}
};

export function check(name,row) {
  const review={verdict:'REVIEW',fields:[]};
  if (!Object.hasOwn(approved,name) || !row || typeof row!=='object' || Array.isArray(row)) return review;
  const expected=approved[name],keys=Object.keys(expected);
  if (Object.keys(row).length!==keys.length || !keys.every(k=>Object.hasOwn(row,k) &&
      (k==='showsFree'?typeof row[k]==='boolean':
        Number.isSafeInteger(row[k]) && row[k]>=0 && row[k]<=100000000))) return review;
  const fields=keys.filter(k=>row[k]!==expected[k]);
  return {verdict:fields.length?'DIFF':'MATCH',fields};
}

export function replay() {
  const results={};
  for (const [name,row] of Object.entries(recorded)) {
    results[name]=check(name,row);
    assert.equal(check(name,approved[name]).verdict,'MATCH');
    assert.equal(check(name,{...row,extra:0}).verdict,'REVIEW');
    for (const key of Object.keys(row)) {
      const missing={...row};
      delete missing[key];
      assert.equal(check(name,missing).verdict,'REVIEW');
      assert.equal(check(name,{...row,[key]:null}).verdict,'REVIEW');
      const value=approved[name][key];
      const changed=typeof value==='boolean'?!value:value+1;
      assert.deepEqual(check(name,{...approved[name],[key]:changed}),{verdict:'DIFF',fields:[key]});
    }
  }
  assert.deepEqual(results.card.fields,['discount','shipping','showsFree']);
  assert.equal(recorded.card.total,approved.card.total);
  assert.equal(recorded.percent.subtotal*57/100,approved.percent.discount);
  assert.deepEqual(results.percent.fields,['discount','total']);
  assert.equal(results.coupon.verdict,'MATCH');
  assert.deepEqual(results.cancellation.fields,['refunded']);
  const request={paid:5998,previous:0,requested:5998,currency:'USD',scope:'demo'};
  assert.equal(refunds(request,{...request,requested:recorded.cancellation.refunded}).verdict,'REVIEW');
  assert.equal(check('other',{}).verdict,'REVIEW');
  return results;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const args=process.argv.slice(2);
  if (!args.length) {
    console.log(JSON.stringify(replay()));
  } else {
    let result={verdict:'REVIEW',fields:[]};
    try {
      if (args.length!==1 || !Object.hasOwn(approved,args[0])) throw Error();
      const bytes=Buffer.alloc(2049);
      let used=0;
      while (used<bytes.length) {
        const n=readSync(0,bytes,used,bytes.length-used,null);
        if (!n) break;
        used+=n;
      }
      if (used>2048) throw Error();
      result=check(args[0],readAnswers(new TextDecoder('utf8',{fatal:true}).decode(bytes.subarray(0,used))));
    } catch {
      // Never echo malformed input.
    }
    console.log(JSON.stringify(result));
    process.exitCode=['MATCH','DIFF','REVIEW'].indexOf(result.verdict);
  }
}
