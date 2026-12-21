# Q1 / Q2 / Q3 Calculation Report

## Result

No business estimate was calculated for a customer project as part of this change: no verified price-list workbook and pricing policy were supplied. The engine returns `BLOCKED` for missing rates/configuration and `NOT AVAILABLE` when there is no estimate revision; it does not fabricate a total.

## Verification performed

Automated unit tests exercise:

- Q1, Q2, and Q3 using independently supplied tier rates.
- Markup-on-cost and target-margin formulas.
- Overhead, contingency, configured direct costs, and tax using integer paise.
- Missing material and labour rates blocking a scenario.
- Invalid room geometry blocking an estimate.
- Room/customer breakdown reconciliation to the estimate total.

These are synthetic test fixtures used to test arithmetic only, not catalogue prices or customer quotations.

## Stored calculation inputs

Each revision records its approved design version(s), price-list version, material SKU/grade/unit/rate and purchase quantity, labour trade/rate/day quantity, pricing policy, and customer-facing breakdown. Internal purchase and pricing data are excluded from customer API responses.

The underlying quantity engine is reused as requested, but its current quantity formulas remain the existing engine's formulas. Detailed sheet-cut optimization, editable tier recipes, and alternative furniture construction takeoffs are not part of this implementation.

