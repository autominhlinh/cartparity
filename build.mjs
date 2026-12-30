import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {pair} from './cases.mjs';
const read=f=>readFileSync(new URL(f,import.meta.url),'utf8');
const code=['core.mjs','cases.mjs','app.js'].map(f=>read(f).replace(/^export /gm,'')).join('\n');
const html=read('page.html').replace('/*STYLE*/',()=>read('style.css')).replace('/*CODE*/',()=>code);
const dir=new URL('./docs/',import.meta.url);
mkdirSync(dir,{recursive:true});
writeFileSync(new URL('index.html',dir),html);
pair().forEach((q,i)=>writeFileSync(new URL(i?'agent.json':'store.json',dir),JSON.stringify(q,null,2)+'\n'));

import {challenges} from './challenges.mjs';
const gateCode=['core.mjs','adapters.mjs','safety.mjs','challenges.mjs','lab.js']
 .map(f=>read(f).replace(/^import .*?;|^export \{.*?;$/gm,'').replace(/^export /gm,'')).join('\n');
writeFileSync(new URL('safety.html',dir),read('lab.html').replace('/*SAFETY*/',()=>gateCode));
for(const key of ['before','current'])writeFileSync(new URL(key==='before'?'before.json':'now.json',dir),JSON.stringify(challenges()[0][key],null,2)+'\n');

const shopCode=['core.mjs','adapters.mjs','safety.mjs','shop.mjs','shop.js']
 .map(f=>read(f).replace(/^import .*?;|^export \{.*?;$/gm,'').replace(/^export /gm,'')).join('\n');
const shopHtml=read('shop.html').replace('/*STYLE*/',()=>read('shop.css')).replace('/*SHOP*/',()=>shopCode);
writeFileSync(new URL('storefront.html',dir),shopHtml);

// The handoff exercise is self-contained and works from a local file.
const handoffCode=['core.mjs','handoff.mjs','handoff-demo.mjs']
 .map(f=>read(f).replace(/^import .*?;/gm,'').replace(/^export /gm,'')).join('\n');
writeFileSync(new URL('handoff.html',dir),read('handoff-page.html').replace('/*HANDOFF*/',()=>handoffCode));

// Bundle the same comparator and examples for an offline walkthrough.
import {journeyCases} from './journey-demo.mjs';
const journeyCode=['core.mjs','journey.mjs','journey-demo.mjs','journey-browser.mjs']
 .map(f=>read(f).replace(/^import .*?;/gm,'').replace(/^export /gm,'')).join('\n');
writeFileSync(new URL('journey.html',dir),read('journey-page.html').replace('/*JOURNEY*/',()=>journeyCode));
for(const [index,name] of ['journey','stable'].entries()){
  writeFileSync(new URL(name+'.json',dir),JSON.stringify({steps:journeyCases()[index].steps},null,2)+'\n');
}

const regressionCode=['core.mjs','regressions.mjs']
  .map(f=>read(f).replace(/^import .*?;/gm,'').replace(/^export /gm,'')).join('\n');
writeFileSync(new URL('playground.html',dir),read('playground.html').replace('/*REGRESSION*/',()=>regressionCode));

import {sample} from './kit.mjs';
import {renderReport} from './kit-report.mjs';
const demo=sample('quote');
demo.after=structuredClone(demo.before);
writeFileSync(new URL('kit.html',dir),renderReport(demo,true));
