# Three-Tier Pricing Architecture

## Status

This change adds a versioned material/labour rate pipeline, paise-based Q1/Q2/Q3 calculations, immutable estimate revisions, admin pricing controls, and a customer comparison tab. It is a working foundation, not the complete master-prompt scope; see [PRICING_BUG_REPORT.md](./PRICING_BUG_REPORT.md).

## Calculation flow

1. Staff imports a price-list workbook. SKU rows must match active materials in the same company and use the catalogue unit. A draft version is created; publishing makes it immutable.
2. Staff configures the pricing method, overhead, contingency, tax, and fixed installation/transport/other direct costs.
3. An authorized estimator generates revisions only after a design version is approved and an effective price list is published.
4. The existing `calculateProjectQuantities` function supplies geometry-derived BOM quantities and labour days. The three-tier service resolves every material and labour quantity against that tier's imported rates. Missing or mismatched rates block the scenario; they are never priced as zero.
5. Purchase rates and totals are calculated in integer paise. Each tier revision stores the design and price-list version references, rate/quantity snapshot, pricing configuration snapshot, cost fields, customer breakdown, and missing-item list.
6. The customer comparison endpoint returns only selling totals, tax, room/item details, and revision metadata. Internal purchase costs and pricing policy are omitted for customer roles.

## Pricing rules

For each BOM row, the existing quantity engine applies its configured material wastage and produces a purchasing quantity. The pricing service multiplies this quantity by the imported tier purchase rate. Labour is planned days multiplied by the imported daily rate. Installation, transport, and other direct amounts are explicitly configured per project.

```text
Direct cost = materials + labour + configured installation + configured transport + other direct costs
Internal cost = direct cost + direct cost × overhead % + direct cost × contingency %

Markup selling price = internal cost × (1 + markup %)
Target-margin selling price = internal cost / (1 - target margin %)
Tax = selling price × configured tax %
Customer total = selling price + tax
```

Percentages and paise values are rounded to the nearest paise. Estimate totals are persisted as integer paise; legacy estimate tables remain unchanged.

## Persistence

Both SQLite and PostgreSQL Prisma schemas add `PriceListVersion`, `PriceListMaterialRate`, `PriceListLabourRate`, and `TierEstimate`. The local SQLite database was updated additively with `prisma db push`; the PostgreSQL schema validates but has not been applied to a production database.

Price-list versions and estimate revisions are append-only through the implemented APIs. A published version cannot be republished or edited; later rates require a new version. Estimates reference the approved design revision and immutable price-list version used at calculation time.

## Existing modules reused

- `quantityEngine.js` for BOM quantities, wastage, and planned labour days.
- Existing `Material` catalogue for SKU/unit validation and supplier-linked metadata.
- Existing `DesignVersion` approval flow and project/company authorization helpers.
- Existing `SystemSetting` and audit-log mechanisms for pricing policy and audit events.
- Existing customer `ProjectWorkspace` for the Q1/Q2/Q3 comparison UI.

