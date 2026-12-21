# Material Price List Import Template

Use an `.xlsx` workbook with these supported worksheets:

## `MATERIAL PRICE LIST`

Required headers:

```text
SKU, Unit, Standard Rate, Premium Rate, Luxury Rate
```

Optional headers:

```text
Material ID, Grade, Standard Grade, Premium Grade, Luxury Grade, Wastage, GST
```

Rate values are actual purchase rates in rupees per stated unit. Rates must be positive. Wastage and GST, when supplied, must be between 0 and 100. Units must exactly match the existing active catalogue material (case-insensitive). Every SKU must have Q1, Q2, and Q3 rates.

Alternatively, provide separate rows with `SKU, Unit, Tier, Rate` (and optional `Grade, Wastage, GST`). Tier values may be `Q1`/`Standard`, `Q2`/`Premium`, or `Q3`/`Luxury`. Duplicate SKU/tier entries are rejected.

## `LABOUR RATE`

Required headers:

```text
Work Type, Unit, Standard Rate, Premium Rate, Luxury Rate
```

`Labour Category` may be used instead of `Work Type`; separate tier rows with `Tier` and `Rate` are also accepted. Estimate generation currently requires labour rates in `day` or `days` units for each calculated trade.

## File formats and limitations

- `.xlsx` supports the two worksheets above.
- `.csv` supports a material price list only. A complete publishable version also needs tiered labour rates, so use `.xlsx` for normal operation.
- Legacy `.xls` is rejected; convert it to `.xlsx` or `.csv`.
- Material SKUs must already exist and be active in the company catalogue. Importing new material-master records is not implemented.
- `MATERIAL MASTER`, `FURNITURE COMPONENT MAPPING`, `HARDWARE RATE`, and other extra worksheets are not imported. The preview reports these as warnings; add catalogue records/mappings separately and do not assume those tabs were applied.

The preview validates unknown SKUs, duplicate entries, missing rates, invalid rates, and unit mismatches before a draft version can be saved. Publishing is a separate authorized action. Do not populate the template with example or placeholder rates.

