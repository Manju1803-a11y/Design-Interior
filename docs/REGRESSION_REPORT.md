# Regression Report

Date: 2026-12-17

## Final execution

All configured backend tests passed:

| Suite group | Result |
| --- | --- |
| AI/security/persistence | PASS |
| End-to-end platform QA | PASS |
| API integration | PASS |
| Excel/PDF/RAG/floor plan | PASS |
| Meta integration | PASS |
| OpenAI tool validation | PASS |
| Analytics/3D save-sync | PASS |
| Quantity engine focused test | PASS |
| RBAC penetration checks | PASS |
| Security/payment/upload checks | PASS |
| Spreadsheet import/export | PASS |
| **Total** | **100 passed, 0 failed** |

## Repaired regressions

- CAD upload validation.
- Floor-plan tenant and target-project access.
- Company-scoped material/vendor/worker catalogues.
- Scoped management reports.
- BOM cost-rate and stock allocation.
- 2D drag undo, room bounds, underlay persistence and revision loading.
- Dashboard request ordering.
- GRN material lookup after company-specific SKU uniqueness.

## Browser

Admin login and dashboard navigation succeeded in the integrated browser.
Automated 3D save/reload and synchronization paths passed. Firefox, Safari,
Edge-device and full mobile Playwright matrices remain unexecuted.
