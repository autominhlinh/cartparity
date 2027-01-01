"""Run the sample server in-process. No payment or order requests."""
import asyncio
import json
from pathlib import Path
import subprocess
import sys

def browser():
    """Playwright against an intercepted page with real mapper output and a synthetic store."""
    from playwright.sync_api import sync_playwright, expect
    php = ['php', '-d', 'extension=intl', '-d', 'extension=sodium',
           str(Path(__file__).with_name('shopware.php')), *sys.argv[2:]]
    rows = json.loads(subprocess.check_output(php, text=True))
    assert len(rows) == 8
    html = """<!doctype html><html lang=en><title>Delivery test</title>
    <button>Express</button><output aria-live="polite"></output>
    <script type="module">
    import {readShipping} from '/shipping.mjs';
    async function show(method) {
      const response = await fetch('/quote', {method});
      const q = await response.json();
      const value = readShipping(q,{source:'shopware',currency:document.documentElement.dataset.currency});
      const fee = q.totals.find(row=>row.type==='fulfillment').amount;
      const total = q.totals.find(row=>row.type==='total').amount;
      document.querySelector('output').textContent = value.decision==='REVIEW'
        ? 'Check delivery again'
        : [value.decision, q.currency, (fee/100).toFixed(2), (total/100).toFixed(2)].join(' ');
    }
    document.querySelector('button').onclick=()=>show('PUT');
    show('GET');
    </script></html>"""
    origin = 'https://practice.invalid'
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome',headless=True)
        try:
            for ix, unit in enumerate(['USD','EUR']):
                for broken in (False,True):
                    state = {'row':0,'calls':[]}
                    context = chrome.new_context(service_workers='block')
                    def handle(route):
                        req = route.request
                        if req.url == origin+'/':
                            page_html = html.replace('<html lang=en>',f'<html lang=en data-currency="{unit}">')
                            route.fulfill(content_type='text/html',body=page_html)
                        elif req.url == origin+'/shipping.mjs':
                            route.fulfill(content_type='text/javascript',body=reader.read_text(encoding='utf8'))
                        elif req.url == origin+'/quote' and req.method in ('GET','PUT'):
                            state['calls'].append(req.method)
                            if req.method=='PUT':
                                state['row'] = 2 if broken else 1
                            route.fulfill(json=rows[ix*4+state['row']])
                        else:
                            route.abort()
                    context.route('**/*',handle)
                    page = context.new_page()
                    page.goto(origin+'/')
                    receipt = page.locator('output')
                    expect(receipt).to_have_text(f'FREE_SELECTED {unit} 0.00 18.00')
                    page.get_by_role('button',name='Express').click()
                    expected = 'Check delivery again' if broken else f'PRICED {unit} 5.00 18.00'
                    expect(receipt).to_have_text(expected)
                    page.reload()
                    expect(receipt).to_have_text(expected)
                    assert state['calls']==['GET','PUT','GET']
                    context.close()
            print(json.dumps(dict(chrome=chrome.version, isolated=True, correct=2,
                                  stale=2, reloaded=4, real_store=False)))
        finally:
            chrome.close()


if sys.argv[1:2]==['--browser']:
    if len(sys.argv)!=4 or not __debug__:
        raise SystemExit('Pass the local dependencies and plugin directories with assertions enabled.')
    reader = Path(__file__).resolve().parent.parent/'docs/shipping.mjs'
    browser()
    raise SystemExit(0)

server = Path.cwd().resolve()
if not __debug__:
    raise SystemExit('Run with assertions enabled.')
pin = '34c6ca8cbb03f42aeb1af40a5ca536580958c04b'
def git(*args):
    return subprocess.check_output(['git',*args],text=True).strip()
if (server.parts[-3:] != ('rest','python','server') or git('rev-parse','HEAD') != pin
        or git('status','--porcelain')):
    raise SystemExit('Use the documented clean UCP samples revision.')
reader = Path(__file__).resolve().parent.parent/'docs/shipping.mjs'
sys.path[:0] = [str(server.parent), str(server)]
import db
from integration_test import IntegrationTest

case = IntegrationTest('test_checkout_rejects_unoffered_selected_option_id')
standard, express = 'std-ship', 'exp-ship-us'


async def seed():
    async with case.products_session_factory() as session:
        session.add(db.Promotion(id="rose-ship", type="free_shipping",
                                 eligible_item_ids=["rose"], description="Roses ship free"))
        await session.commit()
    async with case.transactions_session_factory() as session:
        for name, code, level, cents in ((standard, 'default', 'standard', 500),
                                          (express, 'US', 'express', 1500)):
            session.add(db.ShippingRate(id=name, country_code=code, service_level=level,
                                        price=cents, title=level.title()))
        await session.commit()


def headers(key):
    return case._get_headers(idempotency_key=key, request_id=key)


def project(data):
    def totals(obj):
        return [dict(type=row['type'], amount=row['amount']) for row in obj['totals']]
    assert not data.get('messages') and data.get('ucp',{}).get('status') != 'error'
    aliases = {row['id']: str(i) for i, row in enumerate(data['line_items'])}
    assert len(aliases) == len(data["line_items"]) == 2
    def lines(obj):
        return [aliases[v] for v in obj['line_item_ids']]
    methods = []
    for method in data['fulfillment']['methods']:
        groups = []
        for group in method['groups']:
            options = [dict(id=o['id'], totals=totals(o)) for o in group['options']]
            groups.append(dict(id=group['id'], line_item_ids=lines(group), options=options,
                               selected_option_id=group.get('selected_option_id')))
        methods.append(dict(id=method['id'], type=method['type'],
                            line_item_ids=lines(method), groups=groups))
    assert not (data.get('discounts') or {}).get('applied')
    return dict(currency=data['currency'], totals=totals(data), fulfillment=dict(methods=methods))


def exercise(client):
    items = [dict(item=dict(id=product), quantity=1) for product in ('rose', 'tulip')]
    res = client.post('/checkout-sessions', headers=headers('start'), json=dict(line_items=items))
    assert res.status_code == 201
    body = res.json()
    path = '/checkout-sessions/' + case.get_resource_id(body['id'])
    ids = [row['id'] for row in body['line_items']]
    assert [row['item']['id'] for row in body['line_items']] == ['rose', 'tulip']
    lines = [dict(x, id=k) for x, k in zip(items, ids)]
    quotes, log = [], []
    for i, choices in enumerate([[None], [standard], [express], [standard, None],
                                  [standard, express], [standard, standard], ['unoffered']]):
        groups = []
        for j, option in enumerate(choices):
            group = dict(id='parcel'+str(j), line_item_ids=ids if len(choices)==1 else [ids[j]])
            if option:
                group['selected_option_id'] = option
            groups.append(group)
        method = dict(id='ship', type='shipping', line_item_ids=ids, groups=groups,
                      destinations=[dict(id='addr', address_country='US')], selected_destination_id='addr')
        res = client.put(path, headers=headers('select'+str(i)),
                         json=dict(line_items=lines, fulfillment=dict(methods=[method])))
        data = res.json()
        if choices == ['unoffered']:
            assert res.status_code == 400 and data['messages'][0]['code'] == 'INVALID_REQUEST'
            break
        assert res.status_code == 200, (i, res.status_code)
        q = project(data)
        # Read back persisted checkout state using the same in-process test client.
        saved = client.get(path, headers=headers('confirm'+str(i)))
        assert saved.status_code == 200 and project(saved.json()) == q
        quotes.append(q)
        returned = q['fulfillment']['methods'][0]['groups']
        assert [x['selected_option_id'] for x in returned] == choices
        offered = [[p['amount'] for o in x['options'] for p in o['totals'] if p['type']=='total']
                   for x in returned]
        log.append(dict(choices=choices, http=res.status_code, offered=offered,
                        fees=[r['amount'] for r in q['totals'] if r['type']=='fulfillment'],
                        total=[r['amount'] for r in q['totals'] if r['type']=='total']))
    from copy import deepcopy
    last = client.get(path, headers=headers('rejected'))
    assert last.status_code == 200 and project(last.json()) == quotes[-1]
    shifted = deepcopy(quotes[4])
    f = [r for r in shifted['totals'] if r['type'] == 'fulfillment']
    f[0]['amount'], f[1]['amount'] = 100, 1400
    assert sum(r['amount'] for r in f) == 1500
    quotes.append(shifted)
    js = """import fs from 'node:fs'
const {readShipping} = await import(process.argv[1])
console.log(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(q=>readShipping(q,{source:'ucp-sample',currency:'USD'}))))"""
    out = subprocess.run(['node', '--input-type=module', '-e', js, reader.as_uri()],
                         input=json.dumps(quotes), capture_output=True, text=True, check=True)
    results = json.loads(out.stdout)
    assert [r['decision'] for r in results] == ['AVAILABLE','FREE_SELECTED','PRICED',
        'REVIEW','MIXED','FREE_SELECTED','REVIEW']
    assert all(not result['paymentAuthorized'] for result in results)
    for row, result in zip(log, results):
        row['decision'] = result['decision']
    assert [r['total'] for r in log] == [[1800],[1800],[3300],[1800],[3300],[1800]]
    assert [r['fees'] for r in log] == [[],[0],[1500],[0],[0,1500],[0,0]]
    return dict(checkout=201, decisions=[r['decision'] for r in log], invalid=400,
                unchanged_after_rejection=True, reloaded=6, masked_change='REVIEW', payments=0)


case.setUp()
try:
    with case.client as client:
        asyncio.run(seed())
        evidence = exercise(client)
finally:
    case.tearDown()
print(json.dumps(evidence))
