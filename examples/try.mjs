import {flowerControls} from './ucp-test.mjs';
import {shippingControls} from './woo-shipping-test.mjs';

console.log(`WooCommerce | ${shippingControls()} controls passed. A missing Shipping row keeps the check in REVIEW.`);
console.log(`UCP flowers | ${flowerControls()} controls passed. A matching basket still needs a delivery quote.`);
console.log('Synthetic controls only. See examples/README.md to run the external integrations.');
