import {mkdirSync,writeFileSync,readFileSync,existsSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {Server} from 'node:net';
import {catalog,reproduce,report,spec} from './regressions.mjs';
import {checkWoo} from './woo.mjs';

const versions={'@playwright/test':'1.64.0','@wp-playground/cli':'3.1.73'};
const local=fileURLToPath(import.meta.url);
const workflow=`name: Synthetic cart replay
on: [push, pull_request]
permissions:
  contents: read
jobs:
  replay:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce
        with:
          node-version: 24
          package-manager-cache: false
      - run: npm ci --ignore-scripts
      - run: npm test
`;

function exportTest(id){
  const {expected,observed,title,diagnosis,actual}=reproduce(id);
  const dir='cartparity-'+id;
  mkdirSync(dir,{mode:0o700});
  function write(path,s){writeFileSync(join(dir,path),s,{flag:'wx',mode:0o600})}
  write('package.json',JSON.stringify({private:true,type:'module',scripts:{test:'playwright test regression.spec.mjs'},
    devDependencies:{cartparity:'0.11.0','@playwright/test':versions['@playwright/test']}},null,2)+'\n');
  write('fixture.json',JSON.stringify({expected,observed},null,2)+'\n');
  write('regression.spec.mjs',spec(id));
  write('report.md',report(id)+'\n');
  write('report.html',`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
<title>${title}</title><style>body{max-width:40em;margin:6vh auto;padding:1em;font:1em/1.6 system-ui}pre{white-space:pre-wrap}h1{color:#4237a2}</style>
<main><small>CartParity · Synthetic replay</small><h1>${title}</h1><p>${diagnosis}</p><pre>${JSON.stringify(actual,null,2)}</pre>
<p>This result describes the included fixture only. Stop before checkout.</p></main></html>`);
  write('replay.yml',workflow);
  write('README.md','# '+title+'\n\nRun `npm install --ignore-scripts`, then `npm test`. This Playwright Test spec compares a synthetic pair in Node. It needs no browser. Keep fixture.json fixed for this control. A passing test can mean an intentional difference was detected.\n\nFor CI, use this folder as your project root. Commit package-lock.json and move replay.yml to .github/workflows/replay.yml after review. Keep private reports and test-results out of Git. Run `npx cartparity@0.11.0 playground` separately for the actual WooCommerce test.\n');
  console.log('Created '+dir+'. Read README.md before installing dependencies.');
}

// The pinned Playground version otherwise listens on every interface.
// Run this only in the throwaway CLI subprocess. Reject any new listener shape.
export function localOnly(bind){
  return function(port,callback){
    if(port!==0||typeof callback!=='function')throw Error('Unexpected listener');
    return bind.call(this,0,'127.0.0.1',callback);
  };
}

async function runStore(){
  const req=createRequire(join(process.cwd(),'package.json'));
  for(const [name,version] of Object.entries(versions))
    if(req(name+'/package.json').version!==version)throw Error('Unexpected optional package version');
  Server.prototype.listen=localOnly(Server.prototype.listen);
  const {runCLI}=await import(pathToFileURL(req.resolve('@wp-playground/cli').replace(/index\.cjs$/,'index.js')));
  const {chromium,expect}=req('@playwright/test');
  const blueprint=JSON.parse(readFileSync(new URL('./docs/coupon-blueprint.json',import.meta.url)));
  console.log('Starting the disposable shop. First boot may take several minutes.');
  const w=await runCLI({command:'server',verbosity:'quiet',port:0,wp:'7.2',php:'8.3',workers:1,'define-bool':{DISABLE_WP_CRON:true},blueprint});
  try{
    const {address,port}=w.server.address();
    const origin='http://127.0.0.1:'+port;
    console.log('Checking the loopback address before opening the cart.');
    if(address!=='127.0.0.1'||origin!==w.serverUrl)throw Error('Unexpected origin');
    const browser=await chromium.launch({headless:true,...(existsSync(chromium.executablePath())?{}:{channel:'chrome'})});
    try{
      const view=async (name)=>{
        const ctx=await browser.newContext({serviceWorkers:'block',locale:'en-US'});
        await ctx.route('**/*',r=>{
          const u=new URL(r.request().url());
          return u.origin===origin && ['GET','POST'].includes(r.request().method()) &&
            !['image','font','media'].includes(r.request().resourceType()) &&
            !/^\/(?:checkout|payment|orders)(?:\/|$)/i.test(u.pathname) ? r.continue() : r.abort();
        });
        const page=await ctx.newPage();
        page.setDefaultTimeout(45000);
        await page.goto(origin+'/coupon-lab/',{waitUntil:'domcontentloaded'});
        await page.getByRole('link',{name:'Add one '+name,exact:true}).click();
        return page;
      };
      const cup={product:'Sample cup',sku:'cup',quantity:1,items:1500,shipping:300,
        service:'Ground',fee:0,feeLabel:null,discount:0,coupon:null,tax:0,total:1800};
      async function verify(page,expected,label){
        await expect(page.locator('.wc-block-components-totals-footer-item'))
          .toContainText('$'+(expected.total/100).toFixed(2),{timeout:45000});
        let result;
        // Woo can show the new total before the last busy flag clears.
        // Retry only incomplete observations. A difference is final.
        for(let attempt=0;attempt<4;attempt++){
          result=await checkWoo(page,{origin,expected,environment:'local'});
          if(result.verdict!=='REVIEW')break;
          if(attempt<3)await page.waitForTimeout(600);
        }
        console.log(label,result.verdict,[...result.api,...result.page].join(','));
        if(result.verdict!=='MATCH')throw Error('Unverified cart');
      }
      const page=await view('Sample cup');
      await verify(page,cup,'One cup');
      await page.getByRole('button',{name:'Increase quantity of Sample cup',exact:true}).click();
      await verify(page,{...cup,quantity:2,items:3000,total:3300},'Two cups');
      await page.getByRole('button',{name:'Add coupons'}).click();
      await page.getByLabel('Enter code').fill('pair3');
      await page.getByText('Apply',{exact:true}).click();
      await verify(page,{...cup,quantity:2,items:3000,total:3000,discount:300,coupon:'pair3'},'At minimum');
      await page.getByRole('button',{name:'Reduce quantity of Sample cup',exact:true}).click();
      await expect(page.locator('.wc-block-components-notice-banner__content').filter({hasText:/minimum spend.*pair3/i})).toBeVisible({timeout:45000});
      await expect(page.locator('.wc-block-components-totals-discount')).toHaveCount(0);
      await expect(page.locator('.wc-block-components-totals-footer-item')).toContainText('$18.00',{timeout:45000});
      console.log('Below minimum: notice shown, discount gone');
      await page.goto(origin+'/cart/',{waitUntil:'domcontentloaded'});
      await verify(page,cup,'After reload');
      await page.context().close();
      await verify(await view('Gift tin'),{...cup,product:'Gift tin',sku:'tin',fee:100,feeLabel:'Packing',tax:150,total:2050},'Tax and fee');
    }finally{await browser.close()}
  }finally{await w[Symbol.asyncDispose]()}
}

// Keep plugin code and browser state out of the working directory.
function launch(){
  const dir=mkdtempSync(join(tmpdir(),'cartparity-lab-'));
  try{
    const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>
      /^(path|systemroot|home|userprofile|localappdata|appdata|temp|tmp|tmpdir|lang|programfiles|programfiles\(x86\)|programw6432|windir|xdg_cache_home|playwright_browsers_path)$/i.test(k)));
    writeFileSync(join(dir,'package.json'),JSON.stringify({private:true,dependencies:versions}),{flag:'wx'});
    const npm=['node_modules/npm/bin/npm-cli.js','../lib/node_modules/npm/bin/npm-cli.js']
      .map(rel=>join(dirname(process.execPath),rel)).find(f=>existsSync(f));
    env.npm_config_userconfig=join(dir,'empty.npmrc');
    writeFileSync(env.npm_config_userconfig,'',{flag:'wx'});
    const run=(args,timeout)=>spawnSync(process.execPath,args,{cwd:dir,stdio:['ignore','inherit','inherit'],env,timeout,windowsHide:true});
    if(!npm)throw Error('Use a Node installation with bundled npm');
    console.log('Installing temporary test dependencies from npm. Downloads include WordPress and the official WooCommerce release.');
    if(run([npm,'install','--ignore-scripts','--no-fund','--no-audit','--registry=https://registry.npmjs.org'],180000).status!==0)
      throw Error('Setup failed');
    return run([local,'--run-store'],420000).status===0?0:2;
  }finally{rmSync(dir,{recursive:true,force:true,maxRetries:3})}
}

export function playground(args){
  try{
    if(args.length===1&&args[0]==='playground')return launch();
    if(args.length===1&&args[0]==='cases'){
      console.log(catalog().map(c=>c.id+'  '+c.want+'  '+c.title).join('\n'));return 0;
    }
    if(args[0]==='reproduce'&&args.length===2){
      const r=reproduce(args[1]);console.log(JSON.stringify(r,null,2));return r.actual.exitCode;
    }
    if(args[0]==='export'&&args[1]==='playwright'&&[2,3].includes(args.length)){
      exportTest(args[2]??'coupon-threshold');return 0;
    }
  }catch{
    console.error('Check the case ID, bundled npm and browser. Export requires a new folder.');
    return 2;
  }
  console.error('Use cases, reproduce ID, export playwright [ID] or playground.');return 2;
}
if(process.argv[1]===local&&process.argv[2]==='--run-store'){
  try{await runStore();console.log('WooCommerce checks complete. The local server has stopped.')}
  catch(e){console.error('Playground incomplete. Check Chrome, the pinned downloads and the last checkpoint.');process.exitCode=2}
}
