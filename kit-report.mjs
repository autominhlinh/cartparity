import {reportRows, sample, verifyFix} from './kit.mjs';
import {scales} from './core.mjs';

const labels={items:'Products',fee:'Fees',shipping:'Shipping',discount:'Discount',tax:'Tax',total:'Total',
  price:'Variant price',elements:'Elements amount'};
const tone={MATCH:'good',DIFF:'bad',REVIEW:'review'};
const titles={MATCH:'The retest matches',DIFF:'The difference remains',REVIEW:'Check the evidence'};
const css=`
*{box-sizing:border-box}
:root{--ink:#182043;--purple:#5136bd;--line:#dfdff0;--muted:#545e79;--soft:#efedff;--green:#066447}
body{margin:0;background:#f1f2fa;color:var(--ink);font:16px/1.55 system-ui,sans-serif}
main{max-width:890px;margin:0 auto;padding:30px 26px 68px}
header,nav,.row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
header{margin-bottom:30px;color:var(--muted);font-size:14px}
header b{color:var(--ink);font-size:21px;letter-spacing:-.7px;display:flex;align-items:center;gap:9px}
h1,h2,p{margin:0}
h1{font-size:clamp(30px,5vw,48px);line-height:1.09;letter-spacing:-.045em;max-width:720px}
h2{font-size:24px;letter-spacing:-.6px;line-height:1.23}
p{margin:11px 0;color:var(--muted);max-width:68ch}
nav{justify-content:flex-start;gap:6px;margin:22px 0 16px}
button{border:1px solid #c9cbe2;color:var(--ink);padding:9px 15px;font:600 14px system-ui;border-radius:24px;background:#fff;cursor:pointer}
button[aria-pressed=true]{color:#fff;background:var(--purple);border-color:var(--purple)}
button:hover{border-color:var(--purple)}
:focus-visible{outline:3px solid #04768c;outline-offset:3px}
article{background:white;border:1px solid var(--line);box-shadow:0 12px 28px #24226b0a;border-radius:16px;padding:clamp(15px,4vw,35px);position:relative}
article:after{position:absolute;bottom:-7px;left:3%;width:94%;height:9px;background:linear-gradient(135deg,white 50%,transparent 51%) 0 0/16px 10px,linear-gradient(225deg,white 50%,transparent 51%) 0 0/16px 10px;content:''}
strong{font-weight:700}
.bad{color:#a22c18;background:#ffece5}
.good{color:var(--green);background:#def6ec}
.review{color:#855409;background:#fff4ca}
.tag{border-radius:6px;padding:4px 9px;font:700 13px/1.6 ui-monospace,monospace}
table{width:100%;border-collapse:collapse;margin:20px 0 16px;table-layout:fixed;font-variant-numeric:tabular-nums}
th,td{padding:11px 9px;text-align:right;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
th:first-child{text-align:left;width:28%}
thead th{color:var(--muted);font-weight:500;font-size:14px}
tbody th{font-weight:550}
td.bad,td.good{font-weight:700}
tr.total>*{border-top:2px solid var(--ink);font-weight:750}
.note{font-size:14px;margin:18px 0 0;padding-top:15px;border-top:1px dashed #b9bfd9}
section{margin-top:36px}
pre{background:var(--ink);color:white;border-radius:10px;padding:18px;white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.8 ui-monospace,monospace}
a{color:var(--purple);text-underline-offset:3px}
@media(max-width:540px){main{padding:20px 12px 35px}table{font-size:13px}td,th{padding:10px 3px}thead th{font-size:12px}article{padding:14px}header{margin-bottom:20px}button{padding:9px 11px}h2{font-size:20px}}
@media print{body{background:#fff}main{padding:0}article{box-shadow:none}nav,section,button{display:none}}
`;
function sheet(input) {
  const check=verifyFix(input);
  const rows=reportRows(input);
  const stage=check.before ? 'Before '+check.before.verdict+' → After '+check.after.verdict : 'Incomplete input';
  const body=rows.map(({field,currency,values})=>{
    const format=new Intl.NumberFormat('en-US',{style:'currency',currency,minimumFractionDigits:scales[currency],maximumFractionDigits:scales[currency]});
    const cells=values.map((n,i)=>{
      const style=n===null?'review':n!==values[0]?'bad':i===2&&values[1]!==n?'good':'';
      const text=n==='discountSign'?'Double sign':n==='priceVisibility'?'Hidden':n===null?'Unknown':format.format(n/10**scales[currency]);
      return '<td class="'+style+'">'+text+'</td>';
    });
    return '<tr class="'+field+'"><th scope="row">'+labels[field]+'</th>'+cells.join('')+'</tr>';
  }).join('');
  return '<div class="row"><h2>'+titles[check.verdict]+'</h2><span class="tag '+tone[check.verdict]+'">'+check.verdict+'</span></div>'+
    '<p>'+stage+'</p>'+(body?'<table aria-label="Checkout observations"><thead><tr><th scope="col">Line</th><th scope="col">Expected</th><th scope="col">Before</th><th scope="col">After</th></tr></thead><tbody>'+body+'</tbody></table>':'')+
    '<strong>'+check.action+'</strong><p>'+(check.hint??'Use a supported platform and two observations.')+'</p>'+
    '<p class="note">Discounts are shown as positive savings. Unknown means the value could not be compared. No order or payment was made.</p>';
}

export function renderReport(input, demo=false) {
  const card=sheet(input);
  const head=demo?`<h1>The total stayed at $95.<br>Where did the discount go?</h1>
<p>The shopper lost $5 in savings and got $5 off shipping. Try the three retests below. All amounts are invented.</p>
<nav aria-label="Retest scenario"><button aria-pressed="true">Still wrong</button><button aria-pressed="false">Fixed</button><button aria-pressed="false">Missing tax</button></nav>`:
    '<h1>Checkout regression</h1><p>Private report · Amounts may be sensitive. Keep this file local.</p>';
  let guide='';
  if(demo){
    const fixed=sample('quote'), unknown=sample('quote');
    delete unknown.after.values.tax;
    guide=`<section><h2>Reproduce this in a test project</h2>
<p>Keep the expected values fixed. Record the original failure and the result of the next run. A missing tax line requires a review even when the final total looks right.</p>
<pre>npx cartparity@0.11.0 init quote
npx cartparity@0.11.0 verify-fix cartparity-quote/evidence.json --html retest.html</pre>
<p>The starter demonstrates the fixed result. To reproduce the failing retest, copy the sample’s before values into after. Use a fresh filename for each report.</p>
<a href="https://github.com/autominhlinh/cartparity/blob/v0.11.0/KIT.md">Use your own checkout evidence</a> · <a href="./index.html">Compare two quotes</a></section>
<script>
const reports=${JSON.stringify([card,sheet(fixed),sheet(unknown)])};
const buttons=document.querySelectorAll('nav button');
buttons.forEach((button,i)=>button.addEventListener('click',()=>{
  document.querySelector('article').innerHTML=reports[i];
  buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
}));
</script>`;
  }
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; ${demo?"script-src 'unsafe-inline';":""} base-uri 'none'; form-action 'none'">
<title>Checkout regression · CartParity</title><style>${css}</style>
<main><header><b><svg aria-hidden="true" width="28" height="30" viewBox="0 0 34 36"><path d="M1 6 12 1l9 4 11-4v28l-11 5-9-4-11 4Z" fill="#5741ce"/><path d="m8 14 9-3 8 3m-17 8 9-3 8 3" fill="none" stroke="white" stroke-width="3.3"/></svg>CartParity</b><span>Checkout Regression Kit · 0.11.0</span></header>${head}
<article aria-live="polite">${card}</article>${guide}</main></html>\n`;
}
