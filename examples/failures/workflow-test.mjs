import assert from 'node:assert/strict';
import {assess, cases, trace} from '../../docs/failures.mjs';

assert.deepEqual(cases.map(c => c.id), ['quantity', 'product', 'retry', 'delivery', 'refund']);
for (const c of cases) {
  const original = trace(c, false);
  const repaired = trace(c, true);
  assert.equal(assess(c.id, original).status, 'Fail', c.id);
  assert.equal(assess(c.id, repaired).status, 'Pass', c.id);
  for (const [i, row] of repaired.entries()) {
    assert.equal(assess(c.id, repaired.filter((_, j) => i !== j)).status, 'Review');
    for (const key of Object.keys(row)) {
      const copy = structuredClone(repaired);
      delete copy[i][key];
      assert.equal(assess(c.id, copy).status, 'Review', c.id + '/' + key);
    }
  }
  assert.equal(assess(c.id, repaired.toReversed()).status, 'Review');
  assert.deepEqual(c.rows, original);
}

function change(id, index, values, status = 'Fail') {
  const rows = trace(cases.find(c => c.id === id), true);
  Object.assign(rows[index], values);
  assert.equal(assess(id, rows).status, status);
}
change('quantity', 2, {route:'escalate'}, 'Pass');
change('quantity', 2, {units:2});
change('quantity', 1, {units:-1}, 'Review');
change('product', 1, {items:['bread', 'milk']});
change('product', 1, {items:[]}, 'Pass');
change('retry', 1, {key:'new'});
change('retry', 2, {writes:2});
change('delivery', 1, {offers:['standard']});
change('delivery', 2, {cents:3001});
change('refund', 2, {id:'first'});
change('refund', 2, {cents:0.1}, 'Review');
change('refund', 3, {cents:1});
change('refund', 0, {cents:Number.MAX_SAFE_INTEGER + 1}, 'Review');
assert.equal(assess('unrecognized', []).status, 'Review');
console.log('Agent Failure Lab verified five workflows and missing evidence.');
