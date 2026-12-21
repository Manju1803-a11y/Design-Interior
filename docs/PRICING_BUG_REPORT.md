# Three-Tier Pricing Scope and Known Gaps

| Feature | Status | Notes |
|---|---|---|
| Versioned material and labour rates | PASS | Published versions are immutable through implemented routes; rate money is stored in integer paise. |
| `.xlsx` and `.csv` rate import | PARTIAL | Supports the material price-list sheet and optional labour-rate sheet. `.xls` is not supported. |
| SKU, duplicate, unit, missing-rate validation | PASS | Unknown/inactive SKUs and unit mismatches block draft import. |
| Material-master import | NOT IMPLEMENTED | Materials must already exist in the active company catalogue. |
| Furniture recipe / hardware mapping sheets | NOT IMPLEMENTED | Extra worksheets are warned about and ignored; editable recipe management is not available. |
| Geometry-based quantities | PARTIAL | Existing quantity engine is reused. It does not yet implement the requested complete unit conversion library or sheet-cut optimizer. |
| Q1/Q2/Q3 calculations | PARTIAL | Separate imported tier rates and policy are used. Estimates block until an approved design, complete rate coverage, daily labour rates, and policy are available. No verified business price workbook was supplied, so no customer project was quoted. |
| Immutable estimate revisions and snapshots | PASS | Estimate snapshots retain rate/configuration/design input references and revisions. |
| Customer comparison | PARTIAL | Customer workspace displays totals, tax, revisions, and room/item breakdowns without internal costs. PDF download, package selection, modification request, and quotation approval linkage remain outstanding. |
| Admin commercial configuration | PARTIAL | Pricing method, overhead, contingency, tax, and fixed direct costs are configurable and audited. Wastage, recipe, margin governance, supplier rate-card UI, and revision-diff UI remain outstanding. |
| Customer selection to work order/procurement | NOT IMPLEMENTED | Existing proposal/work-order flows are not linked to the new tier estimate revision. |
| Excel/PDF reports for three tiers | NOT IMPLEMENTED | Existing report modules remain unchanged. |
| PostgreSQL deployment migration | NOT TESTED | PostgreSQL schema validates; only local SQLite received the additive schema push. |

## Risks to resolve before production

1. Implement material-master, recipe, hardware, and per-tier specification mapping imports and editable admin CRUD.
2. Replace/extend existing quantity formulas with category-specific verified takeoffs, unit conversions, sheet optimization, and approved design-component linkage.
3. Add a verified business price workbook and independently reconcile Q1/Q2/Q3 outputs before issuing quotations.
4. Add customer quote export, selection/approval, and downstream work-order/procurement linkage.
5. Apply and verify a reviewed PostgreSQL migration in a staging environment.
6. Resolve the unrelated payment verification and password-reset test failures reported in the test report.

