# DEZINE STREET — Database Architecture & ER Overview

## 1. Dual-Environment Compatibility
- **Development:** SQLite (`backend/prisma/schema.prisma`)
- **Production:** PostgreSQL (`backend/prisma/schema.postgres.prisma`)

## 2. Core Entity-Relationship Diagram

```mermaid
erDiagram
  User ||--o{ Property : owns
  User ||--o{ Project : customer_projects
  Property ||--o{ Project : houses
  Project ||--o{ Room : contains
  Project ||--o{ DesignVersion : revisions
  Project ||--o{ DesignComponent : components
  DesignComponent ||--o{ DesignMaterialAssignment : uses_material
  Material ||--o{ DesignMaterialAssignment : assigned_to
  Material ||--o{ MaterialFinish : finishes
  Material ||--o{ MaterialRateHistory : rate_snapshots
  Project ||--o{ Estimate : estimates
  Estimate ||--o{ EstimateItem : items
  Project ||--o{ BOMItem : bom_lines
  Project ||--o{ BOQItem : boq_lines
  Project ||--o{ Proposal : quotations
  Proposal ||--o{ WorkOrder : generates
  WorkOrder ||--o{ WorkOrderLineItem : scope_items
  WorkOrder ||--o{ WorkOrderMilestone : milestones
  Project ||--o{ LabourRequirement : labour_plan
  Project ||--o{ LabourAssignment : allocates
  LabourWorker ||--o{ LabourAttendance : logs
  LabourWorker ||--o{ LabourWorkLog : work_logs
  LabourWorker ||--o{ LabourPayment : payouts
  Project ||--o{ CostRevision : cost_snapshots
  Project ||--o{ ExcelExportLog : exports
```

## 3. Extended Enterprise Models
- **`DesignComponent`**: Geometry record (`roomId`, `componentType`, `name`, `lengthFt`, `widthFt`, `heightFt`, `thicknessMm`, `surfaceAreaSqft`, `volumeCuft`, `piecesCount`, `wastagePct`, `materialId`, `finishName`).
- **`MaterialFinish` & `MaterialRateHistory`**: Captures material finishes, PBR texture profiles, and historical rate snapshots so approved quotations remain immutable.
- **`DesignMaterialAssignment`**: Tracks every material applied to a 3D component or room surface (`quantityCalculated`, `unit`, `rateSnapshot`, `totalCost`).
- **`EstimateItem`, `BOMItem`, `BOQItem`**: Structured line-level persistence for Project/Room/Furniture/Category/Supplier/Procurement BOM and multi-rate BOQ (`matRate`, `labRate`, `equipRate`, `transportRate`, `gstPct`, `revision`, `isLocked`).
- **`LabourRequirement`, `LabourWorkLog`, `LabourRateCard`**: Connects BOQ trades to planned headcount/man-days, daily work logs, and actual payroll comparison.
- **`CostRevision` & `ExcelExportLog`**: Tracks central project costing snapshots (Estimated vs Approved vs Actual vs Margin) and 12-sheet XLSX export audit logs.
