import { expect, test } from '@fixtures/AcceptanceTest';
import { createCompletableCheckout } from '@services/completableCheckout';
import { execFileSync } from 'node:child_process';

type Row = { type: string, amount: number };
function amount(rows: Row[], type: string) {
    const matches = rows.filter(row => row.type === type);
    expect(matches).toHaveLength(1);
    expect(Number.isSafeInteger(matches[0].amount)).toBe(true);
    return matches[0].amount;
}

// The acceptance suite derives currency from the host locale. This store
// requires a EUR price even when the runner defaults to GBP or USD.
test.use({ Currency: { id: 'b7d2554b0ce847cd82f3ac9bd1c0dfca' } });

// Run only in the disposable acceptance stack. Never place an order.
test('a second rate survives a reload and a rejected choice @UcpProtocol', async ({ TestDataService: data, UcpAgent, SalesChannelBaseConfig: base }) => {
    expect(base.currentCurrencyId).toBe(base.defaultCurrencyId);
    const template = await data.AdminApiClient.get('./shipping-method/' + base.defaultShippingMethod);
    expect(template.ok()).toBeTruthy();
    const { availabilityRuleId, deliveryTimeId, taxType } = (await template.json()).data;
    const methods = [0, 5].map(price => {
        const id = crypto.randomUUID().replaceAll('-', '');
        return {
            id, active: true, name: 'Test ' + price, technicalName: 'test_' + id,
            availabilityRuleId, deliveryTimeId, taxType,
            prices: [{ calculation: 1, quantityStart: 0,
                currencyPrice: [{ currencyId: base.currentCurrencyId, gross: price, net: price, linked: false }] }],
        };
    });
    const { agent, buyer, lineItems, checkoutPath, fulfillment } =
        await createCompletableCheckout(data, UcpAgent, {
            shippingMethodId: methods[0].id, shippingMethods: methods,
        });
    async function request(id?: string) {
        const response = id === undefined ? await agent.rest.send('GET', checkoutPath)
            : await agent.rest.send('PUT', checkoutPath, { body: { buyer, line_items: lineItems,
                fulfillment: { methods: [{ ...fulfillment.methods[0], id: 'shipping',
                    groups: [{ id: 'shipping', selected_option_id: id }] }] } } });
        expect(response.status()).toBe(200);
        return response.json();
    }

    function check(q: Awaited<ReturnType<typeof request>>, index: number) {
        expect(q.currency).toBe('EUR');
        const group = q.fulfillment.methods[0].groups[0];
        expect(group.selected_option_id).toBe(methods[index].id);
        for (const [i, method] of methods.entries()) {
            const option = group.options.find((o: {id: string}) => o.id === method.id);
            expect(option).toBeDefined();
            expect(amount(option.totals, 'total')).toBe(i * 500);
        }
        expect(amount(q.totals, 'fulfillment')).toBe(index * 500);
        const total = amount(q.totals, 'total');
        const subtotal = amount(q.totals, 'subtotal');
        // The gross amount already includes tax. Keep the original rows untouched.
        expect(total).toBe(subtotal + index * 500);
        const projection = { currency: q.currency, fulfillment: q.fulfillment, messages: q.messages,
            totals: q.totals.filter((row: Row) => row.type !== 'tax') };
        const decision = execFileSync('node', ['--input-type=module', '-e', `
            import fs from 'node:fs';
            const { readShipping } = await import(process.env.READER);
            const r = readShipping(JSON.parse(fs.readFileSync(0,'utf8')), {source:'shopware',currency:'EUR'});
            console.log(r.decision);
        `], { input: JSON.stringify(projection), encoding: 'utf8' }).trim();
        expect(decision).toBe(index ? 'PRICED' : 'FREE_SELECTED');
        return total;
    }
    const initial = check(await request(), 0);
    expect(check(await request(methods[1].id), 1)).toBe(initial + 500);
    expect(check(await request(), 1)).toBe(initial + 500);
    const rejected = await request('unavailable');
    expect(rejected.messages).toContainEqual(expect.objectContaining({
        type: 'error', severity: 'recoverable', path: '$.fulfillment.methods[0].groups[0].selected_option_id',
    }));
    expect(check(await request(), 1)).toBe(initial + 500);
});
