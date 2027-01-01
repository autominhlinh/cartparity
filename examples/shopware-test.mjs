import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {readShipping} from '../docs/shipping.mjs';

const args = ['-d','extension=intl','-d','extension=sodium',fileURLToPath(new URL('./shopware.php',import.meta.url)),...process.argv.slice(2)];
const rows = JSON.parse(execFileSync('php',args,{encoding:'utf8'}));
assert.equal(rows.length,8);
for (const [index,q] of rows.entries()) {
  const currency = index < 4 ? 'USD' : 'EUR';
  const r = readShipping(q,{currency,source:'shopware'});
  const i = index % 4;
  assert.equal(q.currency,currency);
  assert.equal(q.totals.find(t=>t.type==='total').amount,[1800,1800,1300,1800][i]);
  assert.equal(r.decision,['FREE_SELECTED','PRICED','REVIEW','REVIEW'][i]);
  assert.equal(r.paymentAuthorized,false);
}
console.log('Eight Shopware checkout projections verified, including two stale charges and two unavailable services.');
