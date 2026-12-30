import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,readdirSync,rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {reproduce,catalog,spec} from './regressions.mjs';
import {localOnly} from './playground.mjs';
import {compare} from './core.mjs';

const rows=catalog();
assert.equal(new Set(rows.map(c=>c.id)).size,30);
const root=mkdtempSync(join(tmpdir(),'regression-test-'));
const read=p=>readFileSync(join(root,p),'utf8');
const cli=(...args)=>spawnSync(process.execPath,[fileURLToPath(new URL('./cli.mjs',import.meta.url)),...args],
  {cwd:root,encoding:'utf8',timeout:15000});
try{
  for(const {id,want} of rows){
    const result=reproduce(id);
    assert.match(id,/^[a-z-]+$/);
    assert.equal(result.passed,true,id);
    assert.equal(compare(result.expected,result.expected).verdict,'MATCH');
    const out=cli('reproduce',id);
    assert.equal(out.status,{MATCH:0,DIFF:1,REVIEW:2}[want]);
    assert.deepEqual(JSON.parse(out.stdout),result);
    assert.ok(spec(id).includes(id));
  }
  assert.equal(reproduce('coupon-offset').actual.payableDelta,0);
  assert.equal(reproduce('coupon-threshold').actual.payableDelta,-300);
  assert.equal(reproduce('update-loading').actual.verdict,'REVIEW');
  for(const args of [['playground','https://example.invalid'],['reproduce','__proto__'],['export','playwright','../escape']]){
    assert.equal(cli(...args).status,2);
  }
  assert.deepEqual(readdirSync(root),[]);
  const call=()=>cli('export','playwright');
  assert.equal(call().status,0);
  const fixture='cartparity-coupon-threshold/fixture.json';
  const before=read(fixture);
  assert.equal(call().status,2);
  assert.equal(read(fixture),before);
  assert.deepEqual(JSON.parse(before).expected,reproduce('coupon-threshold').expected);
  assert.equal(read('cartparity-coupon-threshold/regression.spec.mjs'),spec('coupon-threshold'));
  assert.match(read('cartparity-coupon-threshold/report.html'),/DIFF/);
  const bind=localOnly((...a)=>a);
  assert.equal(bind(0,()=>{})[1],'127.0.0.1');
  assert.throws(()=>bind(0,'0.0.0.0'));
  assert.throws(()=>bind(80,()=>{}));
  const manifest=JSON.parse(readFileSync(new URL('./manifest.json',import.meta.url)));
  const req=(method,params,id)=>({jsonrpc:'2.0',method,params,id});
  const callTool=(name,args,id)=>req('tools/call',{name,arguments:args},id);
  const cases=rows.map((r,i)=>callTool('reproduce_cart_issue',{id:r.id},i+10));
  const input=[req('initialize',{protocolVersion:'2025-11-25'},1),req('notifications/initialized',{}),
    req('tools/list',{},2),callTool('list_regression_cases',{},3),
    callTool('prepare_test_store',{},4),callTool('export_regression_test',{id:rows[0].id},5),
    callTool('compare_cart_evidence',{store:JSON.parse(before).expected,agent:JSON.parse(before).observed},6),
    callTool('export_regression_test',{id:'../invalid'},7),callTool('prepare_test_store',{url:'SYNTHETIC-REFUSAL-009'},8),...cases];
  const m=spawnSync(process.execPath,[fileURLToPath(new URL('./mcp.mjs',import.meta.url))],{
    cwd:root,encoding:'utf8',timeout:15000,input:input.map(x=>JSON.stringify(x)).join('\n')+'\n'});
  assert.equal(m.status,0);
  const replies=m.stdout.trim().split('\n').map(s=>JSON.parse(s));
  assert.deepEqual(replies[1].result.tools.map(t=>t.name),manifest.tools.map(t=>t.name));
  assert.ok(replies[1].result.tools.every(t=>t.annotations.readOnlyHint));
  assert.deepEqual(replies[2].result.structuredContent.cases,rows);
  assert.equal(replies[3].result.structuredContent.mode,'plan-only');
  assert.equal(replies[4].result.structuredContent.source,spec('coupon-threshold'));
  assert.equal(replies[5].result.structuredContent.verdict,'DIFF');
  for(const i of [6,7])assert.equal(replies[i].error.code,-32602);
  assert.ok(!m.stdout.includes('SYNTHETIC-REFUSAL-009'));
  assert.deepEqual(replies.slice(8).map(r=>r.result.structuredContent),rows.map(c=>reproduce(c.id)));
  assert.deepEqual(readdirSync(root),['cartparity-coupon-threshold']);
  console.log('30 CLI and MCP cases, export, invalid inputs, loopback and read-only controls passed.');
}finally{rmSync(root,{recursive:true,force:true})}
