# Three-Tier Pricing API

All endpoints require authentication. Company-scoped pricing administration is limited to authorized staff; estimate endpoints also enforce project access.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/pricing/tiers` | List Q1 Standard, Q2 Premium, Q3 Luxury |
| `GET` | `/api/pricing/versions` | List company price-list versions and rate counts (pricing editor roles) |
| `GET` | `/api/pricing/materials` | Read catalogue and active-version tier rates (pricing editor roles) |
| `POST` | `/api/pricing/import/preview` | Validate `{ fileName, fileBase64 }`; returns rate rows, errors, and warnings |
| `POST` | `/api/pricing/import/commit` | Create an immutable draft version after validation; optional `effectiveAt` |
| `POST` | `/api/pricing/versions/:id/publish` | Publish a complete draft version (admin roles only) |
| `GET` | `/api/pricing/config` | Read company pricing policy (pricing editor roles) |
| `PUT` | `/api/pricing/config` | Save company pricing policy (admin roles only) |
| `POST` | `/api/projects/:id/estimates/generate` | Generate and persist the next Q1/Q2/Q3 revisions |
| `POST` | `/api/projects/:id/estimates/recalculate` | Generate new immutable revisions using current approved inputs |
| `GET` | `/api/projects/:id/estimates/compare` | Return the latest revision of each tier; customer responses omit internal costs |
| `GET` | `/api/projects/:id/estimates/:estimateId` | Read one project estimate; customer responses omit internal costs |

The importer accepts `.xlsx` and `.csv`; `.xls` is rejected. A full `.xlsx` price list needs `MATERIAL PRICE LIST` and `LABOUR RATE` worksheets. Unknown/inactive material SKUs and unit mismatches prevent commit.

Pricing configuration fields:

```json
{
  "pricingMethod": "MARKUP",
  "markupPct": 20,
  "overheadPct": 5,
  "contingencyPct": 2,
  "taxPct": 18,
  "installationCostPaise": 0,
  "transportCostPaise": 0,
  "otherDirectCostPaise": 0
}
```

Use `TARGET_MARGIN` with `targetMarginPct` instead of `MARKUP`/`markupPct` for target-margin pricing. Percentages are explicit policy values; fixed direct charges are integer paise. Configuration is company-scoped.

An estimate response uses `status: "AVAILABLE"` only when all required inputs are valid. Otherwise it is `BLOCKED`, with nullable totals and missing-item details for staff. Customers receive `NOT AVAILABLE`/generic pending messages rather than internal rates or SKU validation details.

PDF/XLSX estimate exports, quotation selection, and customer tier-selection endpoints are not implemented yet.

