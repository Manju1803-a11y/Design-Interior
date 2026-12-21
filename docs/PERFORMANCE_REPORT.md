# Performance Report

Date: 2026-12-17

## Measurements

- Vite transformed 2,232 modules.
- Minified JavaScript: approximately 1.90 MB.
- Gzipped JavaScript: approximately 485 KB.
- Minified CSS: approximately 255 KB.
- Backend suite: approximately 70 seconds for 100 tests.
- API startup and `/health` checks succeeded.

## Findings

| Area | Status | Finding |
| --- | --- | --- |
| Frontend startup bundle | PARTIAL | A chunk exceeds 500 KB; studio/report modules need route-level splitting |
| Dashboard requests | IMPROVED | Stale date-filter responses are rejected |
| 3D lifecycle | PARTIAL | Renderer disposal exists; asset lazy-loading is incomplete |
| Database queries | PARTIAL | Tenant/category/status indexes added; large-tenant benchmarks pending |
| Imports | PARTIAL | Preview/confirm exists; large asynchronous workload benchmarks pending |
| Caching/rate limiting | PARTIAL | In-memory/process-local controls only |

## Required work

1. Dynamic-import studio, analytics, and report modules.
2. Split Three.js and Recharts vendor chunks.
3. Add query-plan assertions and enforce list pagination.
4. Move large PDF/Excel/CAD processing to jobs.
5. Add shared Redis caching and throttling for multiple instances.
6. Run load tests before defining production capacity.
