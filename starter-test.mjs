import {strict as assert} from 'node:assert';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,readdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
const cwd=mkdtempSync(join(tmpdir(),'cart-starter-'));
const cli=fileURLToPath(new URL('./cli.mjs',import.meta.url));
function run(code,...args){
  const p=spawnSync(process.execPath,[cli,...args],{cwd,encoding:'utf8',env:{...process.env,NODE_PATH:''}});
  assert.equal(p.status,code,p.stderr);
  assert(!p.stdout.includes(cwd));
  return p.stdout;
}
try {
  assert.match(run(0,'demo'),/MATCH[\s\S]+DIFF.+step 2[\s\S]+DIFF.+step 3/);
  assert.match(run(2,'doctor'),/missing/);
  run(2,'demo','unexpected');
  run(2,'init','../out');
  assert.deepEqual(readdirSync(cwd),[]);
  for(const target of ['playwright','qit']){
    run(0,'init',target);
    const f=name=>join(cwd,'cartparity-'+target,name);
    const read=name=>readFileSync(f(name),'utf8');
    const spec=read('cart.spec.mjs');
    assert.match(spec,/cartparity\/woo/);
    assert(!/place[_-]order|payment_method|\/checkout|\/orders/.test(spec));
    assert.deepEqual([...spec.matchAll(/request\.post\(endpoint\+'([^']+)'/g)].map(m=>m[1]),
      target==='qit'?['/add-item','/apply-coupon']:[]);
    assert.equal(JSON.parse(read('package.json')).devDependencies.cartparity,run(0,'--version').trim());
    if(target==='qit'){
      const manifest=JSON.parse(read('qit-test.json'));
      assert.equal(manifest.requires.network,false);
      assert.deepEqual(manifest.test.phases.run,['npm test']);
      assert.match(spec,/CARTPARITY_LAB/);
    }
    writeFileSync(f('cart.spec.mjs'),'existing');
    run(2,'init',target);
    assert.equal(read('cart.spec.mjs'),'existing');
  }
  console.log('Starter commands, placeholders and collision checks passed');
} finally {rmSync(cwd,{recursive:true,force:true})}
