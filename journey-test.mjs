import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkJourney,createJourney} from './journey.mjs';
import {journeyCases,scoreJourneys,thresholdFixture} from './journey-demo.mjs';

const scores=scoreJourneys();
for(const s of scores)assert.equal(s.actual,s.expected,s.label);
assert.equal(scores.filter(s=>s.endpoint===s.expected).length,2);
const inputs=journeyCases().map(({steps})=>({steps}));
const [trace,stable]=inputs;
assert.equal(checkJourney(trace).first,2);
assert.equal(checkJourney(trace).rows[2].recovered,true);
assert.deepEqual(checkJourney(trace).rows[2].changed,['discount','total','coupons']);
assert.deepEqual(checkJourney(inputs[3]).fields,['coupons']);
assert.deepEqual(checkJourney(inputs[10]).fields,['coupons']);
for(const subtotal of [2999,3000,3001]){
  const pair=thresholdFixture(subtotal);
  assert.equal(checkJourney(pair).verdict,'MATCH');
  assert.equal(pair.steps[0].quote.values.discount,subtotal===2999?0:300);
  pair.steps[1].quote.values.discount=0;
  pair.steps[1].quote.values.total=subtotal+300;
  pair.steps[1].coupons=[];
  assert.equal(checkJourney(pair).verdict,subtotal===2999?'MATCH':'DIFF');
}
const invalid=[
 s=>s[1].step=1,s=>s[1].step=3,s=>s[1].event='accepted',s=>s[0].event='refresh',
 s=>s[1].event='raw-data',s=>s[1].settled=1,s=>s[1].quote.values.tax=1,
 s=>s[1].quote.lines[0].quantity=2,s=>s[1].quote.context.market='new',
 s=>s[1].quote.context.window='slot-2',s=>s[1].quote.context.delivery='air',
 s=>s[1].quote.context.promotion='changed',s=>s[1].coupons[0].id=0,
 s=>s[1].coupons[0].amount=1.5,s=>s[1].coupons[0].amount=301,
 s=>s[1].coupons=[{id:1,amount:200},{id:1,amount:100}],
 s=>s[1].coupons[0].raw='private-example',s=>s[1].quote.raw='private-example',
 s=>s[1].quote=null,s=>delete s[1],s=>s.length=1,s=>s.length=25
];
for(const mutate of invalid){
  const input=structuredClone(stable);
  mutate(input.steps);
  const result=checkJourney(input);
  assert.equal(result.verdict,'REVIEW',String(mutate));
  assert.doesNotMatch(JSON.stringify(result),/private-example|cup-blue/);
}
const permuted=structuredClone(inputs[10]);
for(const s of permuted.steps) s.coupons=[{id:1,amount:125},{id:2,amount:175}];
permuted.steps[2].coupons.reverse();
assert.equal(checkJourney(permuted).verdict,'MATCH');
const masked=checkJourney(inputs[2]);
assert.deepEqual(masked.fields,['shipping','discount','coupons']);
const mixed=structuredClone(trace);
mixed.steps[2].settled=false;
const review=checkJourney(mixed);
assert.equal(review.verdict,'REVIEW');
assert.equal(review.first,2);
assert.equal(review.rows[1].verdict,'DIFF');
assert.equal(review.rows[3].recovered,undefined);
const repeated=thresholdFixture(3000);
repeated.steps[1].quote.values.fee=100;
repeated.steps[1].quote.values.total+=100;
repeated.steps.push({...structuredClone(repeated.steps[1]),step:3});
assert.equal(checkJourney(repeated).rows[2].verdict,'DIFF');
assert.deepEqual(checkJourney(repeated).rows[2].changed,[]);
const recorder=createJourney();
for(const {event,step,...snapshot} of structuredClone(trace.steps)){
  await recorder.capture(null,event,async()=>snapshot);
  snapshot.quote.values.items=1;
}
assert.deepEqual(recorder.result(),checkJourney(trace));
await assert.rejects(recorder.capture(null,'refresh',async()=>{throw Error('private-example')}),/Missing or invalid/);
assert.equal(recorder.result().verdict,'REVIEW');
const run=(file,args,options={})=>spawnSync(process.execPath,[file,...args],{encoding:'utf8',...options});
const folder=mkdtempSync(join(tmpdir(),'cartparity-journey-'));
for(const [path,code] of [['docs/stable.json',0],['docs/journey.json',1],['docs/store.json',2]]){
  const cli=run('cli.mjs',['journey',path]);
  assert.equal(cli.status,code,cli.stderr);
  const output=join(folder,'fields-'+code);
  const action=run('action.mjs',[],{env:{...process.env,GITHUB_WORKSPACE:process.cwd(),
    INPUT_JOURNEY:path,GITHUB_OUTPUT:output}});
  assert.equal(action.status,code,action.stderr);
  assert.match(readFileSync(output,'utf8'),new RegExp('verdict='+JSON.parse(cli.stdout).verdict));
  assert.doesNotMatch(action.stdout+cli.stdout+readFileSync(output,'utf8'),/cup-blue|3000|slot-1/);
}
for(const options of [{INPUT_STORE:'docs/store.json'},{INPUT_HANDOFF:'docs/stable.json'},{INPUT_JOURNEY:'../stable.json'}]){
  assert.equal(run('action.mjs',[],{env:{...process.env,GITHUB_WORKSPACE:process.cwd(),
    INPUT_JOURNEY:'docs/stable.json',...options}}).status,2);
}
const messages=[{id:1,method:'initialize',params:{protocolVersion:'2025-11-25'}},
 {method:'notifications/initialized'},...inputs.map((args,i)=>({id:2+i,method:'tools/call',
 params:{name:'check_checkout_journey',arguments:args}}))];
const reply=run('mcp.mjs',[],{input:messages.map(m=>JSON.stringify({jsonrpc:'2.0',...m})).join('\n')+'\n'});
assert.equal(reply.status,0);
const data=reply.stdout.trim().split('\n').map(s=>JSON.parse(s).result);
assert.equal(data.length,inputs.length+1);
for(const [i,input] of inputs.entries())assert.deepEqual(data[i+1].structuredContent,checkJourney(input));
assert.doesNotMatch(reply.stdout,/cup-blue|slot-1/);
console.log(JSON.stringify({journeys:scores.length,endpointCorrect:2,thresholds:3,invalid:invalid.length,cli:3,action:6,mcp:inputs.length}));

// Optional real-page check. Keep Playwright out of the runtime package.
if(process.argv[2]==='--browser'){
  const {pathToFileURL}=await import('node:url');
  const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?
    pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN});
  try {
    const page=await browser.newPage({offline:true});
    await page.goto(new URL('./docs/journey.html',import.meta.url).href);
    for(const [i,sample] of scores.entries()){
      const run=createJourney();
      await page.selectOption('#example',String(i));
      const readStep=async page=>page.evaluate(()=>{
        const i=Number(document.querySelector('#steps [aria-pressed=true] i').textContent)-1;
        const {event,step,...snapshot}=cases[Number(menu.value)].steps[i];
        const value=document.querySelector('tbody tr:last-child td:last-child').textContent;
        if(snapshot.settled&&value!=='$'+(snapshot.quote.values.total/100).toFixed(2))throw Error('different total');
        return snapshot;
      });
      for(const [j,event] of ['accepted','contact','address','confirm'].entries()){
        await page.locator('#steps button').nth(j).click();
        if((i===5&&j===2)||(i===7&&j===1)){
          await assert.rejects(run.capture(page,event,readStep),/Missing or invalid/);
        }else await run.capture(page,event,readStep);
      }
      assert.equal(run.result().verdict,sample.expected);
      assert.equal(await page.locator('#decision').innerText(),sample.expected);
    }
    console.log('12 offline Playwright journeys');
  } finally {await browser.close()}
}
