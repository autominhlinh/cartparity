// Offline comparison. Pass paths to a trusted Playwright module and Chromium binary,
// or run next to your existing Playwright installation with its managed browser.
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {practice} from './agent-kit.mjs';
import {readMarkedBasket} from './compatibility.mjs';
import {checkHandoff} from './handoff.mjs';

const {chromium} = await import(process.argv[2] ? pathToFileURL(process.argv[2]) : 'playwright');
const locales = [
  ['en-US','USD','Subtotal','Items'],['en-GB','GBP','Subtotal','Goods'],
  ['de-DE','EUR','Zwischensumme','Artikel'],['fr-FR','EUR','Sous-total','Articles'],
  ['vi-VN','VND','Tạm tính','Sản phẩm'],['ja-JP','JPY','小計','商品']
];
const cases = {
  same:'MATCH', theme:'MATCH', reorder:'MATCH', translated:'MATCH',
  swap:'DIFF', coupons:'DIFF', shipping:'DIFF', missing:'REVIEW',
  unknown:'REVIEW', duplicate:'REVIEW', busy:'REVIEW', partial:'REVIEW'
};
function fixture([locale,currency,first,alternate]) {
  const {agent,store} = practice('same');
  for (const p of [agent,store]) p.context.expectedCurrency = p.currency = currency;
  const formatter = new Intl.NumberFormat(locale,{style:'currency',currency});
  const money = n => formatter.format(n/10**formatter.resolvedOptions().maximumFractionDigits);
  const products = [
    {name:'Cup',option:'Blue',sku:'cup',variant:'blue'},
    {name:'Cup',option:'Red',sku:'cup',variant:'red'},
    {name:'Lid',option:'Standard',sku:'lid',variant:'standard'}
  ];
  const labels = [
    {text:first,field:'items'}, {text:'Ground',field:'shipping',code:'free',free:'Free'},
    {text:'Welcome',field:'discount',code:'welcome'}, {text:'Member',field:'discount',code:'loyal'},
    {text:'Packing',field:'fee',code:'packing'}, {text:'Sales tax',field:'tax',code:'sales'},
    {text:'Total',field:'total'}, {text:'Pickup',field:'shipping',code:'pickup',free:'Free'},
    {text:alternate,field:'items'}
  ];
  const policy = {locale,context:agent.context,expiresAt:agent.expiresAt,products,labels};
  const expected = {
    lines:[['Cup','Blue','2',money(1200),money(2400)],['Cup','Red','1',money(1200),money(1200)],
      ['Lid','Standard','2',money(300),money(600)]],
    entries:[[first,money(4200)],['Ground','Free'],['Welcome','-'+money(400)],['Member','-'+money(200)],
      ['Packing',money(200)],['Sales tax',money(380)],['Total',money(4180)]]
  };
  return {agent,store,policy,expected,money,alternate};
}
function pageFor(kind,{expected,money,alternate}) {
  const {lines,entries} = structuredClone(expected);
  if (kind === 'swap') {
    lines[0].splice(2,3,'1',money(1200),money(1200));
    lines[1].splice(2,3,'2',money(1200),money(2400));
  }
  if (kind === 'coupons') entries[2][1] = entries[3][1] = '-'+money(300);
  if (kind === 'reorder') { lines.reverse(); entries.reverse(); }
  if (kind === 'translated') entries[0][0] = alternate;
  if (kind === 'shipping') entries[1][0] = 'Pickup';
  if (kind === 'missing') entries.splice(1,1);
  if (kind === 'unknown') entries[0][0] = 'Changed label';
  if (kind === 'duplicate') entries.push(entries[1]);
  if (kind === 'partial') lines[0].pop();
  const tag = kind === 'theme' ? 'article' : 'div';
  const row = (id,keys,values) => '<'+tag+' data-cp="'+id+'">'+
    values.map((s,i)=>'<span data-cp="'+keys[i]+'">'+s+'</span>').join(' ')+'</'+tag+'>';
  return '<main data-cp="cart" aria-busy="'+(kind==='busy')+'">'+
    lines.map(x=>row('item',['name','option','quantity','unit','subtotal'],x)).join('')+
    entries.map(x=>row('entry',['label','amount'],x)).join('')+'</main>';
}

// A focused Playwright assertion for this shop only. Uses the same markers, price
// formatting and label aliases. Its input is already settled by the test harness.
async function custom(page,{expected,alternate}) {
  const root = page.locator('[data-cp="cart"]');
  if (await root.count() !== 1 || await root.getAttribute('aria-busy') !== 'false') return 'REVIEW';
  const rows = (id,fields) => root.locator('[data-cp="'+id+'"]').evaluateAll(
    (els,names)=>els.map(el=>names.map(k=>{
      const hits = el.querySelectorAll('[data-cp="'+k+'"]');
      return hits.length===1 && hits[0].getClientRects().length ? hits[0].innerText.trim() : null;
    })),fields);
  const lines = await rows('item',['name','option','quantity','unit','subtotal']);
  const entries = await rows('entry',['label','amount']);
  if (lines.length !== expected.lines.length || entries.length !== expected.entries.length ||
      [...lines,...entries].some(row=>row.includes(null))) return 'REVIEW';
  let changed = false;
  for (const row of lines) {
    const found = expected.lines.find(x=>x[0]===row[0] && x[1]===row[1]);
    if (!found) return 'REVIEW';
    if (JSON.stringify(found)!==JSON.stringify(row)) changed = true;
  }
  for (const [label,value] of entries) {
    if (label === 'Pickup') { changed = true; continue; }
    const key = label === alternate ? expected.entries[0][0] : label;
    const found = expected.entries.find(x=>x[0]===key);
    if (!found) return 'REVIEW';
    if (found[1] !== value) changed = true;
  }
  return changed ? 'DIFF' : 'MATCH';
}
async function adapter(page,{agent,store,policy}) {
  const view = await readMarkedBasket(page,policy);
  return checkHandoff({agent,store,view}).verdict;
}
const browser = await chromium.launch({headless:true,executablePath:process.argv[3]});
const scores = {};
try {
  const page = await browser.newPage({serviceWorkers:'block'});
  await page.route('**/*',r=>r.abort());
  const data = {custom:[],adapter:[]};
  for (const market of locales) {
    const f = fixture(market);
    for (const [kind,expected] of Object.entries(cases)) {
      await page.setContent(pageFor(kind,f));
      for (const runner of [custom,adapter]) {
        const start = performance.now();
        const actual = await runner(page,f);
        data[runner.name].push({kind,actual,expected,ms:performance.now()-start});
        if (runner === adapter) assert.equal(actual,expected,market[0]+' '+kind);
      }
    }
  }
  for (const runner of [custom,adapter]) {
    const rows = data[runner.name];
    const times = rows.map(r=>r.ms).sort((a,b)=>a-b);
    scores[runner.name] = {checks:rows.length,correct:rows.filter(r=>r.actual===r.expected).length,
      falseMatches:rows.filter(r=>r.actual==='MATCH'&&r.actual!==r.expected).length,
      medianMs:Math.round((times[35]+times[36])/2*10)/10,
      functionLines:runner.toString().split('\n').length};
  }
  console.log(JSON.stringify({browser:browser.version(),locales:locales.length,cases,scores}));
} finally { await browser.close(); }
