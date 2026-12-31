"""Run a synthetic checkout in Chromium. All browser requests are intercepted."""
import json
import sys
from pathlib import Path
import subprocess

from playwright.sync_api import sync_playwright


HTML = """<!doctype html><html lang="en"><title>Sample cart</title>
<button id="change">Apply offer</button>
<button id="proceed" aria-disabled="true">Continue</button>
<section aria-busy="true">
  <output id="total">$30.00</output>
  <span id="shipping">$0.00</span><span id="discount">$0.00</span>
</section>
<script>
const panel = document.querySelector('section')
const button = document.querySelector('#proceed')
window.historyRows = []
function sample(){
  const value = id => {
    const el = document.getElementById(id)
    if (!el.checkVisibility({visibilityProperty:true,opacityProperty:true}) ||
        !el.getClientRects().length || !/^\\$\\d+\\.\\d\\d$/.test(el.innerText)) return null
    return Number(el.innerText.slice(1).replace('.',''))
  }
  historyRows.push({
    panel:{currency:'USD', total:value('total'), shipping:value('shipping'), discount:value('discount')},
    settled:panel.getAttribute('aria-busy')==='false',
    enabled:!button.disabled && !button.closest('[aria-disabled=true]')
  })
}
new MutationObserver(sample).observe(document.body,{
  subtree:true, childList:true, attributes:true, characterData:true
})
document.querySelector('#change').onclick = async () => {
  const response = await fetch('/update',{method:'POST', body:'offer=pair'})
  const cart = await response.json()
  button.setAttribute('aria-disabled','false')
  // Make the early click window deterministic, independent of motion preferences.
  setTimeout(() => {
    for (const key of ['shipping','discount']) {
      const cents = window.kind==='stale' ? 0 : cart[key]
      document.getElementById(key).textContent = '$'+(cents/100).toFixed(2)
    }
    if (window.kind==='hidden') document.querySelector('#shipping').hidden=true
    if (window.kind!=='busy') panel.setAttribute('aria-busy','false')
    if (window.kind==='aria') button.setAttribute('aria-disabled','true')
    if (window.kind==='disabled') button.disabled=true
    window.finished=true
  },55)
}
</script></html>"""

BASE = 'https://example.invalid/'
FIXTURE = dict(currency='USD', total=3000, shipping=300, discount=300)
EXPECT = dict(correct='MATCH', stale='DIFF', hidden='REVIEW', busy='REVIEW',
              aria='HOLD', disabled='HOLD', wrong='DIFF', unrelated='REVIEW')


def replay(browser, motion, kind):
    context = browser.new_context(service_workers='block', reduced_motion=motion)
    visits = []

    def serve(route):
        req = route.request
        if req.url == BASE:
            return route.fulfill(content_type='text/html', body=HTML)
        if req.url == BASE + 'update' and req.method == 'POST':
            visits.append(req.post_data)
            # The response and the page agree in this fault. The fixture catches it.
            amounts = dict(FIXTURE, shipping=500, discount=500) if kind == 'wrong' else FIXTURE
            return route.fulfill(json=dict(amounts, offer='other' if kind == 'unrelated' else 'pair'))
        return route.abort()

    context.route('**/*', serve)
    page = context.new_page()
    page.set_default_timeout(5000)
    page.goto(BASE)
    page.evaluate('(k) => window.kind=k', kind)
    action = page.locator('#proceed')
    assert not action.is_enabled() and action.get_attribute('disabled') is None
    with page.expect_response(lambda r: r.url == BASE + 'update' and r.request.method == 'POST') as event:
        page.locator('#change').click()
    assert event.value.ok
    update = event.value.json()
    page.wait_for_function('window.finished === true')
    rows = page.evaluate('window.historyRows')
    early = next(row for row in rows if row['enabled'])
    assert early['panel']['total'] == FIXTURE['total'] and early['panel']['shipping'] == 0
    assert not early['settled']
    last = rows[-1]
    assert last['enabled'] == action.is_enabled()
    assert last['panel']['total'] == update['total'] == FIXTURE['total']
    linked = visits == ['offer=pair'] and update['offer'] == 'pair'
    context.close()
    return dict(last, linked=linked, fixture=FIXTURE, update=update)


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome' if '--chrome' in sys.argv else None)
        print(browser.version)
        for motion in ('no-preference', 'reduce'):
            cases = [replay(browser, motion, kind) for kind in EXPECT]
            script = """import {compareUpdate} from './rows.mjs'
                import {readFileSync} from 'node:fs'
                console.log(JSON.stringify(JSON.parse(readFileSync(0,'utf8')).map(compareUpdate)))"""
            process = subprocess.run(['node', '--input-type=module', '-e', script],
                                     cwd=Path(__file__).resolve().parent, input=json.dumps(cases),
                                     text=True, capture_output=True, check=True, timeout=15)
            reports = json.loads(process.stdout)
            assert [r['verdict'] for r in reports] == list(EXPECT.values())
            assert all(r['paymentAuthorized'] is False for r in reports)
            assert reports[6]['fields'] == ['shipping', 'discount']
            print(motion, dict(zip(EXPECT, [r['verdict'] for r in reports])))
        browser.close()


if __name__ == '__main__':
    main()
