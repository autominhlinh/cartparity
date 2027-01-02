// Each observation is a time-ordered list. Only values needed for the check belong here.
const quantity = n => Number.isSafeInteger(n) && n >= 0;
const label = s => typeof s === 'string' && /^[a-z][a-z0-9_-]{0,39}$/.test(s);
const verdict = (status, reason) => ({status, reason});
const pass = reason => verdict('Pass', reason);
const fail = reason => verdict('Fail', reason);
const unknown = () => verdict('Review', 'Missing or invalid evidence. Capture the steps in order and run again.');
const shape = (rows, keys) => Array.isArray(rows) && rows.length === keys.length &&
  Array.from(rows).every((row, i) => row && typeof row === 'object' && !Array.isArray(row) && row.step === keys[i]);

export function assess(id, rows) {
  if (id === 'quantity' && shape(rows, ['fix', 'edit', 'recheck'])) {
    const [fix, edit, end] = rows;
    if (![fix.requested, edit.units, end.units, end.pending].every(quantity) ||
        !['proceed', 'escalate'].includes(end.route)) return unknown();
    if (edit.units !== fix.requested || end.units !== edit.units) return fail('The second check used a different quantity.');
    return end.pending ? fail('The quantity is right. The old instruction to reduce it is still active.')
      : pass('The new check cleared the previous instruction.');
  }
  if (id === 'product' && shape(rows, ['request', 'cart', 'reply'])) {
    const [request, cart, reply] = rows;
    if (!label(request.sku) || !Array.isArray(cart.items) || !cart.items.every(label) ||
        !(reply.confirmed === null || label(reply.confirmed))) return unknown();
    if (!cart.items.includes(request.sku)) return reply.confirmed === null
      ? pass('The missing item was reported instead of confirming a substitute.')
      : fail('The cart never returned the requested product. The last line is a different item.');
    return reply.confirmed === request.sku ? pass('The reply names the requested product.')
      : fail('The reply disagrees with the requested item in the cart.');
  }
  if (id === 'retry' && shape(rows, ['timeout', 'retry', 'ledger'])) {
    const [first, retry, end] = rows;
    if (!label(first.key) || !label(retry.key) || !quantity(first.units) || !first.units ||
        !quantity(end.units) || !quantity(end.writes)) return unknown();
    if (first.key !== retry.key) return fail('The retry lost the original operation key.');
    return end.units === first.units && end.writes === 1 ? pass('One request produced one committed change.')
      : fail('The ledger must show exactly one write for the original quantity.');
  }
  if (id === 'delivery' && shape(rows, ['choose', 'requote', 'confirm'])) {
    const [choice, quote, end] = rows;
    if (![choice.service, quote.selected, end.service].every(label) ||
        !Array.isArray(quote.offers) || !quote.offers.every(label) ||
        ![choice.cents, quote.cents, end.cents].every(quantity)) return unknown();
    if (!quote.offers.includes(quote.selected) || choice.service !== quote.selected ||
        quote.selected !== end.service) return fail('An available service is not necessarily the one selected.');
    return choice.cents === quote.cents && end.cents === quote.cents
      ? pass('The service and amount survived the new quote.') : fail('The buyer has not agreed to this amount.');
  }
  if (id === 'refund' && shape(rows, ['paid', 'credit', 'credit', 'balance'])) {
    const [payment, a, b, end] = rows;
    if (![payment.cents, a.cents, b.cents, end.cents].every(quantity) ||
        ![a.id, b.id].every(label) || !a.cents || !b.cents) return unknown();
    if (a.id === b.id) return fail('The same credit appears twice.');
    if (b.cents > payment.cents - a.cents) return fail('Each credit fits on its own. Together they exceed the payment.');
    return end.cents === payment.cents - a.cents - b.cents
      ? pass('Both credits reconcile to the remaining balance.') : fail('The remaining balance does not reconcile.');
  }
  return unknown();
}

export const cases = [
  {
    id: 'quantity', title: 'One item, two instructions', origin: 'ProveCart · LangGraph',
    question: 'The buyer reduced the order from two units to one. Why does the next agent still see a request to reduce it?',
    shortcut: 'The route says proceed.',
    rows: [{step:'fix', requested:1}, {step:'edit', units:1}, {step:'recheck', units:1, route:'proceed', pending:1}],
    change: [2, {pending:0}], link: 'https://github.com/provecart/provecart/pull/2'
  },
  {
    id: 'product', title: 'Bread in, milk out', origin: 'Grocery Agent · store client',
    question: 'What should the assistant say when the store returns only the milk that was already in the basket?',
    shortcut: 'The response contains a product.',
    rows: [{step:'request', sku:'bread'}, {step:'cart', items:['milk']}, {step:'reply', confirmed:'milk'}],
    change: [2, {confirmed:null}], link: 'https://github.com/eliasecchig/grocery-agent/pull/1'
  },
  {
    id: 'retry', title: 'A timeout after the write', origin: 'Synthetic control',
    question: 'The first write succeeded but the response never arrived. Did retrying the same request add a second item?',
    shortcut: 'The retry succeeded.',
    rows: [{step:'timeout', key:'add1', units:1}, {step:'retry', key:'add1'}, {step:'ledger', units:2, writes:2}],
    change: [2, {units:1, writes:1}]
  },
  {
    id: 'delivery', title: 'Same price, slower delivery', origin: 'Synthetic control',
    question: 'Express still appears in the list. Which service did the store select after the address changed?',
    shortcut: 'The price stayed at $30.',
    rows: [{step:'choose', service:'express', cents:3000}, {step:'requote', offers:['standard','express'], selected:'standard', cents:3000}, {step:'confirm', service:'express', cents:3000}],
    change: [1, {selected:'express'}]
  },
  {
    id: 'refund', title: 'Two partial refunds', origin: 'Synthetic control',
    question: 'The buyer paid $30. One worker refunded $18 and another refunded $14. Is a zero balance enough evidence?',
    shortcut: 'Neither credit exceeds $30.',
    rows: [{step:'paid', cents:3000}, {step:'credit', id:'first', cents:1800}, {step:'credit', id:'second', cents:1400}, {step:'balance', cents:0}],
    change: [2, {cents:1200}]
  }
];

export function trace(item, repaired) {
  const rows = structuredClone(item.rows);
  if (repaired) Object.assign(rows[item.change[0]], item.change[1]);
  return rows;
}

if (typeof document !== 'undefined') {
  const el = id => document.getElementById(id);
  const buttons = cases.map((item, i) => {
    const button = document.createElement('button');
    button.textContent = '0' + (i + 1) + '   ' + item.title;
    button.onclick = () => { location.hash = item.id; };
    el('menu').append(button);
    return button;
  });
  function display() {
    const index = Math.max(0, cases.findIndex(c => c.id === location.hash.slice(1)));
    const item = cases[index];
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(index === i)));
    el('origin').textContent = item.origin;
    el('title').textContent = item.title;
    el('question').textContent = item.question;
    el('shortcut').textContent = item.shortcut;
    el('source').hidden = !item.link;
    if (item.link) el('source').href = item.link;
    function render(mode) {
      const rows = trace(item, mode === 'repair');
      if (mode === 'missing') rows.splice(1, 1);
      const result = assess(item.id, rows);
      el('result').className = result.status;
      el('status').textContent = result.status;
      el('why').textContent = result.reason;
      el('steps').replaceChildren();
      for (const {step, ...fields} of rows) {
        const line = document.createElement('li');
        const name = document.createElement('strong');
        name.textContent = step;
        line.append(name);
        for (const [key, value] of Object.entries(fields)) {
          const field = document.createElement('code');
          field.textContent = key + ' = ' + (value === null ? 'none' : [].concat(value).join(', '));
          line.append(field);
        }
        el('steps').append(line);
      }
      for (const button of el('mode').children) {
        button.setAttribute('aria-pressed', String(button.id === mode));
        button.onclick = () => render(button.id);
      }
    }
    render('original');
  }
  window.addEventListener('hashchange', display);
  display();
}
