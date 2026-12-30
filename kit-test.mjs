import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, readdirSync, mkdirSync, writeFileSync, rmSync, linkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {platforms,sample,verifyFix} from './kit.mjs';
import {renderReport} from './kit-report.mjs';

const cwd=mkdtempSync(join(tmpdir(),'kit-check-'));
const cli=fileURLToPath(new URL('./cli.mjs',import.meta.url));
const sentinel='synthetic-private-sentinel';
let calls=0;
function cliRun(code,...args){
  const r=spawnSync(process.execPath,[cli,...args],{cwd,encoding:'utf8',timeout:12000});
  assert.equal(r.status,code,r.stderr+r.stdout);
  for(const hidden of [sentinel,cwd])assert.ok(!(r.stdout+r.stderr).includes(hidden));
  calls++;
  return r.stdout;
}
const save=(p,value)=>writeFileSync(join(cwd,p),JSON.stringify(value));
const check=(doc,expected)=>assert.equal(verifyFix(doc).verdict,expected);
try{
  for(const target of platforms){
    const doc=sample(target);
    check(doc,'MATCH');
    check({...doc,after:doc.before},'DIFF');
    check({...doc,before:doc.after},'REVIEW');
    check({...doc,after:null},'REVIEW');
    check({...doc,extra:1},'REVIEW');
    check({...doc,before:{}},'REVIEW');
    check({...doc,expected:{}},'REVIEW');
    assert.ok(!renderReport(doc).includes('<script'));
    const dir='cartparity-'+target, name=dir+'/evidence.json';
    cliRun(0,'init',target,'--dry-run');
    assert.deepEqual(readdirSync(cwd),[]);
    cliRun(0,'init',target);
    cliRun(2,'init',target);
    assert.deepEqual(JSON.parse(cliRun(0,'verify-fix',name)),verifyFix(doc));
    cliRun(0,'undo',target,'--dry-run');
    assert.equal(readdirSync(join(cwd,dir)).length,4);
    cliRun(0,'undo',target);
  }
  const q=sample('quote');
  q.after.context.market='other';
  check(q,'REVIEW');
  const v=sample('vendure');
  for(const display of ['--$5.00','-$5.01','-$4.99','garbage']){
    const d=verifyFix({...v,after:{currency:'USD',display}});
    assert.equal(d.exitCode,display==='garbage'?2:1);
  }
  const m=sample('medusa');
  check({...m,before:{currency:'USD',calculated_price_number:null}},'REVIEW');
  check({...m,before:{...m.before,settled:false}},'REVIEW');
  check({...m,after:{...m.after,calculated_price_number:'0.001'}},'REVIEW');
  const h=sample('hydrogen');
  check({...h,after:{...h.after,totalAmountEstimated:true}},'REVIEW');
  const s=sample('saleor');
  for(const currency of ['KRW','JPY','VND','USD','EUR','KWD','XYZ']){
    const minor=['EUR','USD'].includes(currency)?50000:500;
    const d={platform:'saleor',expected:{currency,amount:500},before:{currency,minor:10},after:{currency,minor}};
    check(d,['KWD','XYZ'].includes(currency)?'REVIEW':'MATCH');
  }
  check({...s,after:{currency:'VND',minor:500}},'REVIEW');
  const input=sample('quote');
  for(const item of [input.expected,input.before,input.after])item.lines[0].sku=sentinel;
  save('check.json',input);
  assert.equal(cliRun(0,'verify-fix','check.json','--ci').trim(),'CartParity MATCH shipping discount');
  cliRun(0,'verify-fix','check.json','--html','result.html');
  const html=()=>readFileSync(join(cwd,'result.html'),'utf8');
  assert.ok(html().includes('$95.00')&&!html().includes(sentinel));
  cliRun(2,'verify-fix','check.json','--html','result.html');
  cliRun(2,'verify-fix','check.json','--html','../result.html');
  input.after=structuredClone(input.before);
  save('check.json',input);
  cliRun(1,'verify-fix','check.json','--ci');
  delete input.after.values.tax;
  save('check.json',input);
  cliRun(2,'verify-fix','check.json');
  linkSync(join(cwd,'check.json'),join(cwd,'linked.json'));
  cliRun(2,'verify-fix','linked.json','--html','denied.html');
  assert.ok(!readdirSync(cwd).includes('denied.html'));
  for(const arg of ['../secret.json','/x.json','./.env','x:stream.json','NUL.json'])cliRun(2,'verify-fix',arg);
  const track=['saleor','medusa','vendure','hydrogen','woocommerce'];
  const deps=['@saleor/auth-sdk','@medusajs/js-sdk','@vendure/core','@shopify/hydrogen','@woocommerce/woocommerce-rest-api'];
  for(const [i,id] of deps.entries()){
    save('package.json',{name:sentinel,dependencies:{[id]:'1'},scripts:{pretest:'throw'},devDependencies:{vitest:'4'}});
    const info=JSON.parse(cliRun(0,'doctor','--json'));
    assert.deepEqual(info.platforms,[track[i]]);
    assert.ok(info.runners.includes('vitest'));
  }
  mkdirSync(join(cwd,'apps/storefront'),{recursive:true});
  save('apps/storefront/package.json',{name:'saleor-storefront'});
  assert.ok(JSON.parse(cliRun(2,'doctor','--json')).warnings.includes('choose_one_platform'));
  cliRun(0,'init','saleor');
  save('cartparity-saleor/evidence.json',{keep:true});
  cliRun(2,'undo','saleor');
  assert.equal(readdirSync(join(cwd,'cartparity-saleor')).length,4);
  cliRun(0,'init','quote');
  save('cartparity-quote/mine.json',{keep:true});
  cliRun(2,'undo','quote');
  assert.equal(readdirSync(join(cwd,'cartparity-quote')).length,5);
  const request=(id,method,params)=>JSON.stringify({jsonrpc:'2.0',id,method,params});
  const data=[request(1,'initialize',{protocolVersion:'2025-11-25'}),request(undefined,'notifications/initialized',{}),
    ...[v,{...v,after:v.before},{...v,after:{}},{...v,other:sentinel}].map((args,i)=>
      request(i+2,'tools/call',{name:'verify_checkout_fix',arguments:args}))];
  const proc=spawnSync(process.execPath,[fileURLToPath(new URL('./mcp.mjs',import.meta.url))],
    {input:data.join('\n')+'\n',encoding:'utf8',timeout:12000});
  assert.equal(proc.status,0);
  assert.ok(!proc.stdout.includes(sentinel));
  const replies=proc.stdout.trim().split('\n').map(line=>JSON.parse(line));
  assert.deepEqual(replies.slice(1,4).map(r=>r.result.structuredContent.verdict),['MATCH','DIFF','REVIEW']);
  assert.equal(replies.at(-1).error.code,-32602);
  console.log('Six platforms, '+calls+' CLI checks, report privacy, refusal controls and four MCP calls passed.');
}finally{rmSync(cwd,{recursive:true,force:true})}
