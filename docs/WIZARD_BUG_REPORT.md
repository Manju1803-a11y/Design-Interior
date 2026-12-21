# Dynamic Requirement Wizard Bug Report

## Open

- Tablet and mobile Playwright viewport verification remains pending; responsive CSS uses Bootstrap and existing app breakpoints.
- DWG and DXF files are accepted, but browser-side CAD geometry preview is not implemented. A CAD file reference is retained for server document integration.
- Wizard draft editing can reopen server-persisted project requirements, but a dedicated "draft recovery" project selector UI is not yet exposed.
- Address is saved through the Property API immediately; existing propertyId from a previous wizard draft is reused for edits.

## Backend Suite

- Existing suite: 100 tests passed.
- SEC-05 failed because the Razorpay order API returned 503 in this local environment. It requires Razorpay sandbox configuration.
- The suite reported 102 test/suite entries with 2 failed entries.

## Fixed During Implementation

- Address and dynamic JSON fields were added to both SQLite and PostgreSQL Prisma schemas.
- Prisma client regeneration was required after schema synchronization; backend was restarted afterward.
- Removed the wizard Link Existing Property control.
- Replaced it with the Add Address action and address editing flow.

