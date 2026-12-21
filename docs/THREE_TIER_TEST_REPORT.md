# Three-Tier Pricing Test Report

## Focused tests

Executed:

```text
node --test tests/three_tier_pricing.test.js tests/price_list_import.test.js
```

Result: **8 passed, 0 failed**.

Coverage includes `.xlsx` and `.csv` parsing, three-column and separate-tier formats, integer-paise conversion, duplicate/missing/negative rate errors, `.xls` rejection, independent tier calculation, markup and target-margin math, tax and paise reconciliation, missing material/labour blocking, and invalid geometry blocking.

Also verified both Prisma schemas validate, the pricing API rejects unauthenticated configuration access (`401`), an authenticated preview rejects an unknown SKU, the customer/frontend endpoint responds (`200`), and the frontend production build completes.

## Full backend suite

Executed `npm test`: **108 passed, 2 failed**. The failures were in pre-existing Razorpay order/payment verification (`503` where the test expects `200`) and password-reset/rate-limit flow (`429` where the test expects `200`). The pricing-focused tests passed. These unrelated failures were not modified as part of this work.

The Vite build succeeded with the existing large-chunk warning. PostgreSQL schema validation passed; a production PostgreSQL migration was not run.

