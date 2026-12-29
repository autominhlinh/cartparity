# Contribute a checkout case

Start with [the sample quotes](FORMAT.md). A useful regression has three examples that differ in just one detail.

1. Supply the same basket and prices on both sides. Expect `MATCH`.
2. Add a fee and an equal discount. Expect `DIFF` even though the total is unchanged.
3. Leave out a required amount. Expect `REVIEW`.

For practice store changes, check the first attempt and the exported result. No decision may authorize payment. Use Node.js 22 or newer. Run `node build.mjs` and `npm test`. Include any generated page changes in the same pull request and inspect the diff.

For [public issues](https://github.com/autominhlinh/cartparity/issues/new), follow [the reporting guide](REPORT.md). Invent the basket. Never paste checkout URLs, cookies, personal information, raw store responses or payment details. If the problem could expose data, do not post the details publicly.
