import {readFileSync,lstatSync,writeFileSync,mkdirSync,unlinkSync,rmdirSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createRequire} from 'node:module';
import {platforms, sample, verifyFix} from './kit.mjs';
import {renderReport} from './kit-report.mjs';
import {parseQuote} from './core.mjs';

const json=value=>JSON.stringify(value,null,2)+'\n';
function file(name,limit=65536) {
  const stat=lstatSync(name);
  if(stat.nlink!==1||!stat.isFile()||stat.size>limit) throw Error();
  return new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(name));
}
const exists=(name,dir=false)=>{
  try{const s=lstatSync(name);return dir?s.isDirectory():s.isFile()&&s.nlink===1;}catch{return false;}
};

export function diagnose(){
  const detected=new Set(), runners=new Set(), warnings=[];
  const add=(id,ok)=>{if(ok) detected.add(id);};
  for(const root of ['.','apps/storefront','storefront']){
    if(root!=='.' && (!root.split('/').every((_,i,p)=>exists(p.slice(0,i+1).join('/'),true)))) continue;
    for(const runner of ['vitest','playwright']){
      if(['ts','js','mts','mjs','cts','cjs'].some(ext=>exists(join(root,runner+'.config.'+ext)))) runners.add(runner);
    }
    let p;
    try { p=JSON.parse(file(join(root,'package.json'),262144)); }
    catch(e){if(e.code!=='ENOENT')warnings.push('unreadable_manifest');continue;}
    if(!p||typeof p!=='object'||Array.isArray(p)){warnings.push('invalid_manifest');continue;}
    const deps=['dependencies','devDependencies','peerDependencies'].flatMap(k=>Object.keys(p[k]??{}));
    const has=id=>deps.includes(id);
    add('medusa',deps.some(id=>['@medusajs/js-sdk','@medusajs/medusa','@medusajs/medusa-js'].includes(id)));
    add('saleor',p.name==='saleor-storefront'||has('@saleor/auth-sdk')||has('@saleor/sdk'));
    add('vendure',p.name==='nextjs-starter-vendure'||deps.some(id=>id.startsWith('@vendure/')));
    add('hydrogen',has('@shopify/hydrogen'));
    add('woocommerce',deps.some(id=>id.startsWith('@woocommerce/')));
    if(has('@playwright/test')) runners.add('playwright');
    if(has('vitest')) runners.add('vitest');
  }
  add('woocommerce',exists('woocommerce.php')||
    ['wp-content','wp-content/plugins','wp-content/plugins/woocommerce'].every(d=>exists(d,true))&&
      exists('wp-content/plugins/woocommerce/woocommerce.php'));
  const req=createRequire(resolve('cartparity-check.cjs'));
  const installed=id=>{try{req.resolve(id);return true;}catch{return false;}};
  const targets=[...detected].sort();
  if(targets.length>1)warnings.push('choose_one_platform');
  const dependencies=Object.fromEntries(['cartparity/woo','@playwright/test','playwright-ctrf-json-reporter','vitest'].map(id=>[id,installed(id)]));
  const runtime=Number(process.versions.node.split('.')[0])>=22;
  return {runtime,platforms:targets,runners:[...runners].sort(),dependencies,warnings,
    preview:(targets.length?targets:['quote']).map(t=>'cartparity init '+t+' --dry-run'),
    exitCode:runtime&&!warnings.length&&(targets.length===1||dependencies['cartparity/woo']&&dependencies['@playwright/test'])?0:2};
}

const tips={
  saleor:'Supply the gross amount as a decimal string or integer. Record the actual Stripe Elements amount in minor units. Stop before payment.',
  medusa:'Record calculated_amount for one variant and the calculated_price_number returned by the storefront. Use null if uncertain. Only assert visible false and settled true after confirming an absent price. Never coerce a missing value to zero.',
  vendure:'Record a signed negative amountWithTax in cents and the rendered discount text. This check covers en-US USD. A double sign on the formatted amount is a difference.',
  hydrogen:'Select totalAmount and totalAmountEstimated from cart.cost. Keep the same market, delivery and currency across observations.',
  woocommerce:'Strip the Store API response to the Woo projection in FORMAT.md. Prepare the other two observations independently from the settled buyer view.',
  quote:'Hold the cart, policy and delivery constant. Supply every component in integer minor units.'
};
function starter(platform){
  const example=sample(platform);
  const test=`import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseQuote} from 'cartparity';
import {verifyFix} from 'cartparity/kit';

test('verify the ${platform} regression against the same reference',()=>{
  const input=parseQuote(readFileSync(new URL('./evidence.json',import.meta.url),'utf8'));
  assert.equal(input.platform,'${platform}');
  const result=verifyFix(input);
  assert.equal(result.verdict,'MATCH',JSON.stringify(result));
});
`;
  return {
    'evidence.json':json(example),
    'regression.test.mjs':test,
    'README.md':'# '+platform+' checkout regression\n\nThis starter uses invented values. Run from the parent directory with Node 22+.\n\n'+
      '    cartparity verify-fix cartparity-'+platform+'/evidence.json\n\n'+
      'With cartparity@0.11.0 installed locally, run node --test cartparity-'+platform+'/regression.test.mjs.\n\n'+
      tips[platform]+' Keep expected fixed and replace the two observations in a private copy. Use only approved disposable data. A passing example does not validate a store.\n',
    '.gitignore':'# Generated by CartParity 0.11.0\nevidence.json\n*.html\n*.local.json\n'
  };
}
function manage([op,target,flag,...extra]){
  if(extra.length||!platforms.includes(target)||(flag!==undefined&&flag!=='--dry-run')) throw Error();
  const dir='cartparity-'+target;
  const files=starter(target);
  const names=Object.keys(files);
  const found=lstatSync(dir,{throwIfNoEntry:false});
  if(op==='undo'){
    if(!found?.isDirectory()||readdirSync(dir).length!==names.length||
       names.some(n=>file(join(dir,n))!==files[n])) throw Error();
  }else if(found) throw Error();
  if(flag==='--dry-run'){
    console.log(json({operation:op,directory:dir,files:names,preview:true}));return 0;
  }
  if(op==='undo'){
    for(const n of names) unlinkSync(join(dir,n));
    rmdirSync(dir);
    console.log('Removed the unchanged '+target+' starter.');
  }else{
    mkdirSync(dir,{mode:0o700});
    for(const n of names) writeFileSync(join(dir,n),files[n],{flag:'wx',mode:0o600});
    console.log('Created '+dir+' with synthetic evidence. Try cartparity verify-fix '+dir+'/evidence.json');
  }
  return 0;
}

export function kitCommand(args){
  const [op,name,format,dest,...extra]=args;
  try{
    if(op==='doctor'){
      if(args.length>2||name!==undefined&&name!=='--json') throw Error();
      const info=diagnose();
      if(name) console.log(json(info).trimEnd());
      else{
        console.log('Node '+process.versions.node+' · '+(info.runtime?'OK':'use Node 22 or newer'));
        console.log('Platforms: '+(info.platforms.join(', ')||'no known signals'));
        console.log('Test tools: '+(info.runners.join(', ')||'none detected'));
        for(const [id,found] of Object.entries(info.dependencies)) console.log(id+' · '+(found?'resolvable':'missing'));
        if(info.warnings.length) console.log(info.warnings.join(', '));
        console.log('Preview a starter. Browser and store availability are untested.');
        console.log(info.preview.join('\n'));
      }
      return info.exitCode;
    }
    if(op==='init'||op==='undo')return manage(args);
    if(op!=='verify-fix'||extra.length||!name||!['--ci','--html','--json',undefined].includes(format)||
       (format==='--html')!==(dest!==undefined)) throw Error();
    // Only relative JSON paths. No device names, alternate streams or linked parents.
    const path=name.replaceAll('\\','/').replace(/^\.\//,'').split('/');
    if(!name.endsWith('.json')||path.some(n=>!safeName(n))||
       path.slice(0,-1).some((_,i)=>!exists(path.slice(0,i+1).join('/'),true))) throw Error();
    const input=parseQuote(file(path.join('/')));
    const check=verifyFix(input);
    if(format==='--html'){
      if(!safeName(dest)||!dest.endsWith('.html')) throw Error();
      writeFileSync(dest,renderReport(input),{flag:'wx',mode:0o600});
    }
    if(format==='--ci'){
      const fields=[...new Set([...(check.before?.fields??[]),...(check.after?.fields??[])])];
      console.log(['CartParity',check.verdict,...fields].join(' '));
    }else console.log(json(check).trimEnd());
    return check.exitCode;
  }catch{
    const action=op==='verify-fix'?'Check the relative JSON path, evidence and unused HTML output name.':
      'Check the command and folder. Undo needs an unchanged starter with no extra files.';
    console.error(JSON.stringify({verdict:'REVIEW',exitCode:2,reason:'input_or_output',action}));return 2;
  }
}
function safeName(n) {
  return /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(n) && !n.endsWith('.') &&
    !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(n);
}
