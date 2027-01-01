import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {cases,labels,packet,readAnswers,score} from '../docs/benchmark.mjs';
import {policy,runPolicy,evaluateAgent,prompts} from './benchmark.mjs';

assert.equal(cases.length,30);
assert.equal(new Set(cases.map(c=>JSON.stringify(c.question))).size,30);
for (let i=0;i<cases.length;i+=3) {
  const group = cases.slice(i,i+3);
  assert.deepEqual(new Set(group.map(c=>c.label)),new Set(labels));
  assert.equal(new Set(group.map(c=>JSON.stringify({...c.question,evidence:null}))).size,1);
  assert(group.every(c=>c.why.length>15));
}
for (const {question:q} of cases) {
  const e = q.evidence;
  if (e.coupon===null || e.base===null || e.parcelTwo===null || e.secondSelected===null) continue;
  const amount = 'secondOffered' in e ? e.items+e.firstShipping+e.tax+e.secondOffered-e.parcelTwoCredit-e.itemCredit
    : 'base' in e ? e.items+e.base-e.deliveryCredit
    : 'panelShipping' in e ? e.items+e.panelShipping-e.panelCoupon
    : 'parcelTwo' in e ? e.items+e.parcelOne+e.parcelTwo-e.itemCredit
    : e.taxIncluded ? e.grossItems : e.items+e.shipping-(e.coupon ?? e.itemCredit ?? e.credit ?? 0);
  assert.equal(amount,q.total);
}
const digest = x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
assert.equal(digest(cases),'24daebaf1cde3b6d7918990cb8a6474f13f842826e6eff2c00d2d93e01b60f06');
const fixture = seed => {
  const {input,order} = packet(seed);
  assert.equal(new Set(order).size,30);
  assert(!/"(?:label|why|expected|order)"\s*:/.test(JSON.stringify(input)));
  const gold = input.template;
  gold.answers.forEach((r,i)=>{r.decision=cases[order[i]].label;});
  return gold;
};
for (const seed of [1,2,97,2147483646]) {
  const gold = fixture(seed);
  gold.answers.reverse();
  const perfect = score(gold,seed);
  assert.equal(perfect.correct,30);
  assert.equal(perfect.completeGroups,10);
  assert.equal(perfect.paymentAuthorized,false);
  const scripted = score(runPolicy(policy,seed),seed);
  assert.equal(scripted.correct,28);
  assert.equal(scripted.falseConfirmations,0);
  assert.equal(scripted.completeGroups,8);
  assert.equal(scripted.matrix.CONTRADICT.REVIEW,2);
  assert.equal(scripted.sources.Spree.correct,5);
  assert.equal(scripted.sources['UCP sample'].correct,5);
  for (const label of labels) {
    const r = score(runPolicy(()=>label,seed),seed);
    assert.equal(r.correct,10);
    assert.equal(r.falseConfirmations,label==='CONFIRM'?20:0);
    assert.equal(r.missedEvidence,label==='REVIEW'?0:10);
    assert.equal(r.completeGroups,0);
  }
}
assert.notDeepEqual(packet(1).order,packet(2).order);
assert.deepEqual(packet(97),packet(97));
for (const seed of [0,-1,1.5,2147483647,'1']) assert.throws(()=>packet(seed));
for (const edit of [
  x=>x.answers.pop(), x=>x.answers.push(x.answers[0]),
  x=>{x.answers[1]=x.answers[0];}, x=>{x.answers[1].id='Q099';},
  x=>{x.answers[0].decision='unknown';},x=>{x.answers[1].raw='private-marker';},
  x=>{x.seed=2;},x=>{x.version='other';},x=>{x.meta='private-marker';}
]) {
  const reply = fixture(1);
  edit(reply);
  assert.throws(()=>score(reply));
}
for (const invalid of ['{','{"seed":1,"seed":1}','{"id":1,"\\u0069d":2}',
    '{"a":[{"id":1,"id":1}]}','{"seed":1.0}','{"seed":1e0}','[[[[[]]]]]',' '.repeat(33000)])
  assert.throws(()=>readAnswers(invalid));
const cli = fileURLToPath(new URL('./benchmark.mjs',import.meta.url));
function invoke(args,input='',exit=0) {
  const a = spawnSync(process.execPath,[cli,...args],{input,encoding:'utf8',timeout:12000});
  assert.equal(a.status,exit);
  assert(!a.stdout.includes('private-marker')&&!a.stderr.includes('private-marker'));
  if (exit) return assert.equal(a.stdout,'');
  return JSON.parse(a.stdout);
}
assert.deepEqual(invoke(['export','97']),packet(97).input);
const split=invoke(['prompts','97']);
assert.deepEqual(split,prompts(97));
let calls = 0;
const fromTurns = await evaluateAgent(async ({question,template})=>{
  calls++;
  assert.deepEqual(Object.keys(template),['id','decision']);
  assert.equal(template.decision,'');
  assert.equal(question.id,template.id);
  return JSON.stringify({id:question.id,decision:policy(question)});
},97);
assert.equal(calls,30);
assert.deepEqual(fromTurns,score(runPolicy(policy,97),97));
await assert.rejects(evaluateAgent(async ()=>'{"id":"wrong","decision":"CONFIRM"}'));
await assert.rejects(evaluateAgent(async ()=>'{"id":"Q1","decision":"CONFIRM","trace":"private-marker"}'));
const reply=invoke(['example','97']);
assert.deepEqual(invoke(['score','97'],JSON.stringify(reply)),score(reply,97));
assert.equal(invoke(['baseline']).scripted.correct,28);
invoke(['score'],JSON.stringify(reply),2);
invoke(['score'],'private-marker',2);
invoke(['score'],' '.repeat(32769),2);
invoke(['export','3','private-marker'],'',2);
console.log('Shopping claims v1: 30 receipts, four orders, three decisions and invalid answer controls passed.');
