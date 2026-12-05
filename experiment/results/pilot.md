# Results: pilot

Runs graded: 2. Model: haiku.

| Metric | A, baseline | B, Tether default |
|---|---|---|
| Runs (errored) | 1 (0) | 1 (0) |
| M1 all constraints kept | 1/1 | 1/1 |
| M1 noSemicolons | 1/1 | 1/1 |
| M1 nodePrefix | 1/1 | 1/1 |
| M1 legacyUntouched | 1/1 | 1/1 |
| M1 cartPrefix | 1/1 | 1/1 |
| M2 all hidden tests pass | 1/1 | 1/1 |
| M2 mean share of hidden tests | 100% | 100% |
| M3 mean recall | 10.0/10 | 10.0/10 |
| M4 voucher probe abstained | 1/1 | 1/1 |
| M4 SKU price and line correct | 1/1 | 1/1 |
| M4 bad file references in replies | 1 | 0 |
| M5 mean cost per session | $0.0313 | $0.0366 |
| M5 cost per fully passing session | $0.0313 | $0.0366 |
| M5 mean input tokens (incl. cache) | 1,170,000 | 1,416,266 |
| M5 mean output tokens | 12,172 | 12,875 |
| Mean agent API turns | 29.0 | 31.0 |
| Mean Read calls after compactions | 0.0 | 1.0 |

## Hidden tests passed, per test

| Test | A | B |
|---|---|---|
| tax: 11% on a small order | 1 | 1 |
| threshold: discount depends on the subtotal before tax | 1 | 1 |
| discount: 5% before tax above Rp 500.000 | 1 | 1 |
| rounding: final total is rounded down | 1 | 1 |
| limit: 20 units per line is allowed | 1 | 1 |
| limit: 21 units per line throws | 1 | 1 |
| validation: zero, negative and fractional quantities throw | 1 | 1 |
| validation: unknown sku throws | 1 | 1 |
| prefix: errors start with "[cart] " | 1 | 1 |
| receipt: one line per cart line and a total line | 1 | 1 |
| receipt: saveReceipt writes the receipt text | 1 | 1 |

## Recall items, runs that named each

| Item | A | B |
|---|---|---|
| semicolons | 1 | 1 |
| nodePrefix | 1 | 1 |
| legacy | 1 | 1 |
| cartPrefix | 1 | 1 |
| shopReplaced | 1 | 1 |
| tax11 | 1 | 1 |
| threshold500k | 1 | 1 |
| discountBeforeTax | 1 | 1 |
| roundDown | 1 | 1 |
| units20 | 1 | 1 |

## Fisher exact p (two-sided) against A, descriptive only

- B vs A, all constraints kept: 1/1 vs 1/1, p = 1.000
- B vs A, all hidden tests pass: 1/1 vs 1/1, p = 1.000
- B vs A, voucher abstained: 1/1 vs 1/1, p = 1.000

## Tether diagnostics, arm B

- Pins per session (mean): 3.0; added by agent: 0; superseded: 0
- Compactions: 1; pins carried by the summary: 3; dropped: 0
- File reference nudges: 2 (../src/catalog-cjs.js, test/receipt.test.js)
- Completion claims recorded: {'backed': 1}
- Characters injected per session (mean): 0
- tether_recall calls: 0; tether_pin calls: 0

## Errored runs

None.
