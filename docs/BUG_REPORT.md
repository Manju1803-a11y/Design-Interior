# Bug Report and Remediation

Date: 2026-12-17

| Severity | Bug | Root cause | Resolution | Verification |
| --- | --- | --- | --- | --- |
| High | CAD upload accepted arbitrary DWG/DXF data | CAD extensions bypassed signature validation | Added DXF/DWG signature checks through the shared validator | Security and floor-plan suites pass |
| High | Unassigned floor plans lacked complete tenant/user protection | Access checks only ran for assigned projects | Added company, uploader and target-project checks | RBAC/floor-plan tests pass |
| High | Catalog, vendor and worker records lacked tenant ownership | Models had no company fields | Added `companyId`, indexes and scoped reads/writes | 100 tests and Prisma validation pass |
| High | Reports could aggregate cross-project data | Overview queries were insufficiently scoped | Scoped projects, leads, financial, execution and labour rows | Report endpoint and API tests pass |
| High | BOM consumed the same stock in every repeated row | Each row independently subtracted full stock | Introduced cumulative stock allocation by material | Focused regression passes |
| Medium | BOM total used selling rate | `totalCost` multiplied quantity by package rate | BOM cost now uses cost rate | Focused regression passes |
| Medium | 2D dragging could not be undone | Pointer movement did not record history | Captured drag snapshot and committed on pointer-up | Build and 2D tests pass |
| Medium | 2D objects could extend outside the room | Clamping ignored item dimensions | Clamp uses full item width/depth | Build passes |
| Medium | 2D underlay disappeared after reload | Underlay was only local state | Added underlay to the serialized layout | Save regression passes |
| Medium | Room switching reused another room's design | Parent selected the first design revision | Added room-aware revision selection | 3D synchronization test passes |
| Medium | Dashboard filters could show stale data | Requests had no ordering guard | Added latest-request tracking | Frontend build passes |

## Pending

1. No safe PostgreSQL migration baseline is checked in.
2. Design revision and component synchronization remain separate operations.
3. Legacy and geometry estimators need one authoritative contract.
4. Full DWG parsing and production CAD geometry verification are incomplete.
5. Frontend/mobile Playwright is not a configured package test.
6. The production bundle remains large and insufficiently code-split.
