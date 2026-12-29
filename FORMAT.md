# Quote contract v1

Provide two anonymized UTF-8 JSON objects of at most 65,536 bytes each. Use unique keys and integer literals. Unknown fields, duplicate keys, non-integer literals and unsupported shapes require review. For JS objects supplied directly, callers must guarantee lossless parsing. Use `parseQuote` for text.

## Shared quote

```json
{
  "format": "quote",
  "currency": "USD",
  "context": {
    "market": "US-OR",
    "buyer": "guest",
    "delivery": "ground",
    "promotion": "eligible",
    "window": "slot-1",
    "policy": "shared",
    "taxMode": "exclusive",
    "expectedCurrency": "USD"
  },
  "lines": [{"sku": "mug-blue", "quantity": 1}],
  "values": {"items": 1000, "shipping": 300, "fee": 0, "discount": 0, "tax": 0, "total": 1300}
}
```

Use the same temporary identifiers for equivalent variants on both sides. Include 1–100 unique lines and quantities from 1 to 10,000. Line order is irrelevant. A SKU must include all variant choices. Omit private details. Use short anonymous labels of 1–48 ASCII letters, digits, periods, underscores or hyphens starting with a letter or digit. Do not use unknown values or real buyer identifiers.

The caller must bind market to tax region and pricing locale, buyer to price tier, delivery to method, promotion to the same coupon and eligibility state, and window to a shared quote validity interval. Only a shared pricing policy is comparable. Agent-exclusive offers require review. Confirm the requested currency independently. These labels are assertions made by the caller. The tool cannot verify them externally.

### Amounts

Use non-negative integer minor units up to 1,000,000,000,000 per field. Enter major units only in the manual form or the decimal helper. Fractions below the supported scale require review. Round upstream using the merchant's own rules. Never truncate.

| Decimal places | Currency |
| --- | --- |
| 0 | JPY, VND, KRW |
| 2 | USD, EUR, GBP, CAD, AUD, SGD, BRL, INR |
| 3 | KWD, BHD |

For exclusive tax, total equals items plus shipping plus fee minus discount plus tax. For inclusive tax, tax is already included in those lines. It cannot exceed the total. Use the full pre-discount merchandise subtotal. The discount is a positive reduction. Each figure must be explicit, including a confirmed zero. The UI shows a discount as a negative contribution. Agent JSON shows changes in the original magnitude, with delta equal to agent minus store.

### WooCommerce Store API projection

See [store.json](docs/store.json). Start from the [Cart API](https://developer.woocommerce.com/docs/apis/store-api/resources-endpoints/cart/) and retain only the selected totals in the example. Use the actual store scale. Map each variation to a shared anonymous SKU and carry its quantity. Add the independently checked context. Keep amounts as decimal digit strings in minor units. A null shipping amount means shipping has not been calculated. Never replace it with zero.

This projection uses exclusive components and final total tax. Do not add individual tax fields again. Unsupported negative fees, hidden allocations and unresolved discrepancies require review. [Reference implementation at 11.4.1](https://github.com/woocommerce/woocommerce/blob/11.4.1/plugins/woocommerce/src/StoreApi/Schemas/V1/CartSchema.php).

### UCP checkout projection

See [agent.json](docs/agent.json). Target the [2026-08-25 checkout schema](https://github.com/Universal-Commerce-Protocol/ucp/blob/v2026-08-25/source/schemas/shopping/checkout.json) and [total categories](https://github.com/Universal-Commerce-Protocol/ucp/blob/v2026-08-25/source/schemas/common/types/total.json). Supply a stripped ready_for_complete snapshot with currency, mapped item IDs and quantities. Add version, format, context and noDiscount locally. Never send this reduced projection to a merchant.

Provide one subtotal, fulfillment, fee, tax and total. A discount must be strictly negative and noDiscount must be false. If the source explicitly confirms no discount, omit that row and set noDiscount to true. If absence is ambiguous, stop. Never invent a zero to fill missing rows. Multiple discounts, items_discount, custom categories and unverified allocations require review. Validate the original session separately. This subset cannot establish UCP conformance.

## Output

Use compare for a minimized result. REVIEW reports a fixed reason and field when available. MATCH and DIFF include the currency, scale, signed payableDelta and changed amounts. Keep outputs private unless sanitized. The lower-level inspect helper exposes normalized context and basket for local use and must stay out of public logs.

For the supported classic cart subset use [the Playwright adapter](INTEGRATIONS.md). A complete API response must stay inside the test process. Only the stripped projection is suitable as an input for the CLI or the MCP tool.
