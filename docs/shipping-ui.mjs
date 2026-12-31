import {describeShipping, shippingCases} from './shipping.mjs';

const cases = shippingCases();
const el = id => document.getElementById(id);
const picker = el('cases');
for (const [key, item] of Object.entries(cases)) picker.add(new Option(item.title, key));
const money = n => n.toLocaleString('en-US', {style:'currency', currency:'USD', maximumFractionDigits:2});
const usd = n => n == null ? 'Unquoted' : money(n / 100);
const names = {
  PRICED:'Express still costs $5', COVERED:'The credit covers delivery',
  NO_PRICE:'No delivery price yet', AVAILABLE:'Free delivery is one option',
  FREE_SELECTED:'Free delivery selected', MIXED:'Only one ships free',
  INCOMPLETE:'One decision left'
};
const next = {
  express:['Apply the $5 to shipping','credit'], credit:['Apply the $5 to the order','express'],
  cart:['Show delivery options','offer'], offer:['Choose Standard','standard'],
  standard:['Try Express with $5 off','express'], tax:['See the cart before tax','cart'],
  split:['Clear the second selection','partial'], partial:['Choose Standard for both','both'],
  both:['Upgrade one package to Express','split']
};
function draw() {
  const key = picker.value;
  const {quote} = cases[key];
  const answer = describeShipping(quote);
  const totals = Object.fromEntries(quote.totals.map(t => [t.type,t.amount]));
  el('decision').textContent = names[answer.decision] ?? 'Check the quote';
  el('reason').textContent = answer.reason;
  el('switch').textContent = next[key][0];
  el('proof').replaceChildren();
  for (const [i,p] of answer.packages.entries()) {
    const line = document.createElement('li');
    const group = quote.fulfillment.methods[0].groups[i];
    const service = group.options.find(o => o.id === group.selected_option_id);
    line.textContent = 'Package ' + (i+1) + ' · ' + (service ? service.title + ' ' + usd(p.selectedCents) : 'No selection') +
      (p.freeOffered && p.selectedCents !== 0 ? ' · Standard available at $0' : '');
    el('proof').append(line);
  }
  const bill = el('bill');
  bill.replaceChildren();
  for (const [title,value] of [['Bouquet',totals.subtotal],['Shipping',totals.fulfillment],
    ['Tax',totals.tax],[key === 'credit' ? 'Delivery credit' : 'Order discount',totals.discount],['Total',totals.total]]) {
    if (title !== 'Shipping' && value == null) continue;
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = title;
    dd.textContent = usd(value);
    bill.append(dt,dd);
  }
  el('detail').textContent = totals.discount ? (key === 'credit' ? 'Credit allocated to shipping' : 'Discount allocated to flowers') :
    totals.fulfillment == null ? 'Delivery cost still open' : 'Selected rates shown above';
  el('data').textContent = JSON.stringify({key,quote,answer},null,2);
}
el('switch').onclick = () => { picker.value = next[picker.value][1]; draw(); };
picker.onchange = draw;
el('save').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([el('data').textContent], {type:'application/json'}));
  a.download = 'shipping-' + picker.value + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
picker.value = 'express';
draw();
