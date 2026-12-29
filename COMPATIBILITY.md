# The same total can buy a different basket

A buyer orders two blue cups and one red cup. The shop opens a cart with the counts reversed. Both estimates say $34. [Try the wrong mix](https://autominhlinh.github.io/cartparity/handoff.html) and inspect the first difference.

## Choose a reader

| Evidence | Reader | Boundary |
| --- | --- | --- |
| WooCommerce UCP cart | `wooHandoff` | Map store IDs locally. Declare only independently verified zero omissions. |
| Woo Blocks or classic cart | `readWooBasket` | English, USD, one shipping rate, one coupon, no tax or fees. Multiple rows need visible unit and line prices. |
| Instrumented theme | `readMarkedBasket` | The merchant maps visible labels and products. Tax, fees, promotions and shipping must have explicit meanings. |
| Already extracted fields | `mapBasket` | Same rules, without reading the browser. Your test owns visibility, stability and expiry. |

Use the [collection checklist](HANDOFF.md) before comparing. A receipt with incomplete coverage should produce REVIEW. An unobserved shipping amount cannot prove free delivery.

## What a detailed receipt means

A line is identified by the pair `sku` and `variant`. Reordering lines is harmless. Duplicate pairs, partial observations and inconsistent arithmetic require review. Use a stable variant alias for a simple product. A pre-discount unit price multiplied by quantity must match the line extension.

All three observations may carry `breakdown` with exactly three arrays. Give every component a stable local alias and an integer amount in minor units. Within one group each alias is unique. Arrays can be empty for a zero amount.

```json
{
  "coupons": [{"code":"welcome","amount":400},{"code":"loyal","amount":200}],
  "fees": [{"code":"packing","amount":200}],
  "taxes": [{"code":"sales","amount":380}]
}
```

The corresponding totals must be 600, 200 and 380. Itemized evidence on only one side requires review. If all three omit breakdowns, only the aggregate values are checked. An exclusive tax adds to the total. Inclusive tax is already in it. Shipping stays a separate mandatory field.

For a Woo UCP projection, replace the single `coupon` setting with `coupons: [{raw:'TEST-A',code:'welcome'},{raw:'TEST-B',code:'loyal'}]`. Use the raw codes only in the local mapper. The mapping is a dictionary of supported offers. The agent's receipt determines the expected selection. The UCP reader reports nonzero tax and fees under the alias `aggregate` because those totals alone cannot identify components. Compare at an agreed level of detail. Never claim a tax allocation from that aggregate.

## Read a custom theme

Keep the display and the test on the same DOM. Mark one visible cart with `data-cp="cart"`. Mark each product row with `item` and each charge row with `entry`. Put the markers on the visible values. Do not include hidden copies. The following fragment shows one product and one charge. A complete page also needs delivery and total rows.

```html
<div data-cp="item">
  <span data-cp="name">Cup</span> <span data-cp="option">Blue</span>
  <span data-cp="quantity">2</span> × <span data-cp="unit">$12.00</span>
  <span data-cp="subtotal">$24.00</span>
</div>
<div data-cp="entry">
  <span data-cp="label">Subtotal</span> <span data-cp="amount">$24.00</span>
</div>
```

```js
import {readMarkedBasket} from 'cartparity/compatibility';
import {checkHandoff} from 'cartparity/handoff';

export async function comparePage(page, agent, store, context, expiresAt) {
  const view = await readMarkedBasket(page, {
    locale:'en-US', context, expiresAt,
    products:[{name:'Cup',option:'Blue',sku:'cup',variant:'blue'}],
    labels:[
      {text:'Subtotal',field:'items'}, {text:'Items',field:'items'},
      {text:'Ground',field:'shipping',code:'ground',free:'Free'},
      {text:'Estimated total',field:'total'}
    ],
    zeroOmissions:['fee','tax','discount']
  });
  return checkHandoff({agent,store,view});
}
```

Here the operator has separately verified a fee-free, untaxed basket without coupons. For a coupon, provide a rule such as `{text:'Welcome',field:'discount',code:'welcome'}` and a visibly negative amount. Fees and taxes take positive amounts and the fields `fee` and `tax`. The [benchmark](compatibility-benchmark.mjs) builds complete pages with all three groups.

Use a single known currency per market. The exact formats are en-US/USD, en-GB/GBP, fr-FR/EUR, de-DE/EUR, vi-VN/VND and ja-JP/JPY. The parser requires the selected runtime's currency symbol, grouping, fraction digits and placement, allowing ordinary spaces in place of nonbreaking ones. It does no currency conversion. Other spellings need a reviewed adapter.

Verify store readiness before sampling. Two identical readings 180 ms apart are a safeguard against transient updates. They cannot establish settlement. Check that every relevant row is marked after any theme change. A reader cannot detect a charge that the theme never renders or marks. Unknown labels, duplicate totals, missing quantities or invalid prices require review. On every result stop before payment.

## Local evidence

In WordPress 7.2 and WooCommerce 11.4.0, a guest cart held two blue cups and one red cup. Both Blocks and classic pages showed $36 minus $5 plus $3 shipping. A clean view and its restored control matched. Reversing the requested quantities produced DIFF at the store. Injecting a busy state or an inconsistent unit price required review. A duplicated visible price also required review. All twelve observations met expectations. The first pilot attempts timed out. The completed run skipped image and font requests.

In a separate disposable copy, adding two lids produced a $42 subtotal. Two fixed coupons reduced it to $35. The store omitted the independently configured zero shipping amount. An unmapped coupon stopped projection. A missing browser view required review. This second test covered the UCP response only.

The [browser comparison](BENCHMARK.md#one-cart-two-browser-checks) uses fictional pages for localized display, fees, tax and stacked discounts. These tests do not establish support for every merchant theme or indicate third-party adoption.
