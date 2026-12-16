import ExcelJS from 'exceljs';
import { round2 } from './quantityEngine.js';

const NAVY = 'FF5A3E2B'; // Walnut Brown
const IVORY = 'FFFAF8F5';
const EMERALD_TINT = 'FFEAF0E3'; // Soft Sage Tint
const EMERALD = 'FF87A96B'; // Sage Green
const WHITE = 'FFFFFFFF';
const INR_FMT = '₹#,##0.00';

function styleHeaderBanner(sheet, title, subtitle, colCount) {
  sheet.mergeCells(1, 1, 1, colCount);
  sheet.mergeCells(2, 1, 2, colCount);
  const r1 = sheet.getRow(1);
  r1.getCell(1).value = `DEZINE STREET STUDIO LLP — ${title}`;
  r1.getCell(1).font = { name: 'Calibri', size: 14, bold: true, color: { argb: WHITE } };
  r1.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  r1.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  r1.height = 28;

  const r2 = sheet.getRow(2);
  r2.getCell(1).value = `${subtitle} · AI Interior Design & ERP Platform`;
  r2.getCell(1).font = { name: 'Calibri', size: 10, italic: true, color: { argb: NAVY } };
  r2.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: IVORY } };
  r2.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  r2.height = 20;

  sheet.views = [{ state: 'frozen', ySplit: 4 }];
  sheet.headerFooter = {
    oddFooter: '&LDEZINE STREET STUDIO LLP · Confidential Project Workbook&RPage &P of &N'
  };
}

function styleTableHeader(row, colCount) {
  row.height = 22;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: NAVY } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EMERALD_TINT } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = {
      top: { style: 'thin', color: { argb: NAVY } },
      bottom: { style: 'medium', color: { argb: NAVY } }
    };
  }
}

function autoSizeColumns(sheet, minW = 12, maxW = 42) {
  sheet.columns.forEach((col) => {
    let maxLen = minW;
    col.eachCell({ includeEmpty: false }, (cell) => {
      const val = cell.value ? String(cell.value.formula ? '' : cell.value) : '';
      maxLen = Math.max(maxLen, Math.min(maxW, val.length + 3));
    });
    col.width = maxLen;
  });
}

export async function buildProjectExcelWorkbook({
  project,
  rooms = [],
  components = [],
  materials = [],
  bomRows = [],
  boqRows = [],
  labourRequirements = [],
  workers = [],
  labourPayments = [],
  costing,
  quotation,
  company = {}
}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DEZINE STREET STUDIO LLP';
  wb.created = new Date();
  wb.title = `${project.projectNumber} - ${project.name}`;

  const projectInfo = `${project.projectNumber} | ${project.name} | Client: ${project.customer?.name || 'Client'}`;
  const est = costing.estimated;

  // ── SHEET 1: Project Summary ───────────────────────────────────────────────
  const s1 = wb.addWorksheet('Project Summary');
  styleHeaderBanner(s1, 'PROJECT SUMMARY', projectInfo, 4);
  s1.addRow([]);
  styleTableHeader(s1.addRow(['Attribute', 'Project Details', 'Commercial Metric', 'Value']), 4);

  const summaryRows = [
    ['Company Name', company.companyName || 'DEZINE STREET STUDIO LLP', 'Approved Budget', round2(project.budget)],
    ['GSTIN', company.gstin || '29AAACI3601F1Z5', 'Estimated Taxable Value', { formula: `'Cost Estimation'!C14` }],
    ['Project Number', project.projectNumber, `Total GST (${est.gstPct || 18}%)`, { formula: `'Tax and Additional Charges'!C8` }],
    ['Project Name', project.name, 'Grand Project Value', { formula: `'Tax and Additional Charges'!C9` }],
    ['Property Type', project.propertyType || 'Apartment', 'Collected Payments', costing.financials.amountPaid],
    ['Site Location', project.location || 'Bengaluru', 'Outstanding Balance', costing.financials.outstandingAmount],
    ['Carpet Area (Sq.ft)', project.areaSqft, 'Actual Spend To Date', costing.actual.actualTotalSpend],
    ['Package Tier', project.packageTier || 'Standard', 'Gross Profit Margin (%)', `${costing.financials.profitMarginPct}%`]
  ];
  summaryRows.forEach((r) => {
    const row = s1.addRow(r);
    if (typeof r[3] === 'number' || (r[3] && r[3].formula)) row.getCell(4).numFmt = INR_FMT;
  });
  autoSizeColumns(s1);

  // ── SHEET 2: Customer Details ──────────────────────────────────────────────
  const s2 = wb.addWorksheet('Customer Details');
  styleHeaderBanner(s2, 'CUSTOMER DETAILS', projectInfo, 2);
  s2.addRow([]);
  styleTableHeader(s2.addRow(['Customer Field', 'Recorded Value']), 2);
  const cust = project.customer || {};
  [
    ['Customer Name', cust.name || 'Not specified'],
    ['Email Address', cust.email || 'Not specified'],
    ['Phone Number', cust.phone || 'Not specified'],
    ['City', cust.city || 'Bengaluru'],
    ['Project Site Address', project.location || 'Not specified'],
    ['Design Style Preference', project.designStyle || 'Contemporary'],
    ['Selected Package Tier', project.packageTier || 'Standard'],
    ['Project Status', project.status || 'ENQUIRY']
  ].forEach((r) => s2.addRow(r));
  autoSizeColumns(s2);

  // ── SHEET 3: Room Measurements ─────────────────────────────────────────────
  const s3 = wb.addWorksheet('Room Measurements');
  styleHeaderBanner(s3, 'ROOM MEASUREMENTS', projectInfo, 7);
  s3.addRow([]);
  styleTableHeader(s3.addRow(['Room Name', 'Room Type', 'Length (ft)', 'Width (ft)', 'Height (ft)', 'Floor Area (sqft)', 'Net Wall Area (sqft)']), 7);
  const s3Start = 5;
  rooms.forEach((r, idx) => {
    const rowNum = s3Start + idx;
    const row = s3.addRow([
      r.name,
      r.roomType,
      round2(r.lengthFt),
      round2(r.widthFt),
      round2(r.heightFt),
      { formula: `ROUND(C${rowNum}*D${rowNum},2)` },
      { formula: `ROUND(2*(C${rowNum}+D${rowNum})*E${rowNum}*0.85,2)` }
    ]);
    row.getCell(6).numFmt = '#,##0.00';
    row.getCell(7).numFmt = '#,##0.00';
  });
  const s3End = Math.max(s3Start, s3Start + rooms.length - 1);
  const s3Tot = s3.addRow(['TOTAL', '', '', '', '', { formula: rooms.length ? `SUM(F${s3Start}:F${s3End})` : '0' }, { formula: rooms.length ? `SUM(G${s3Start}:G${s3End})` : '0' }]);
  s3Tot.font = { bold: true };
  s3.autoFilter = 'A4:G4';
  autoSizeColumns(s3);

  // ── SHEET 4: Design Specifications ─────────────────────────────────────────
  const s4 = wb.addWorksheet('Design Specifications');
  styleHeaderBanner(s4, 'DESIGN SPECIFICATIONS & 3D SCHEDULE', projectInfo, 7);
  s4.addRow([]);
  styleTableHeader(s4.addRow(['Component ID', 'Room', 'Component Name', 'Type', 'Dimensions (L×W×H ft)', 'Material & Finish', 'Surface Area (sqft)']), 7);
  components.forEach((c) => {
    s4.addRow([
      c.componentKey || c.id || '',
      c.roomName || 'General',
      c.name || 'Modular Unit',
      c.componentType || 'Carpentry',
      c.dimensions || `${c.lengthFt || 0}×${c.widthFt || 0}×${c.heightFt || 0} (${c.thicknessMm || 18}mm)`,
      c.finishName || c.materialName || 'Studio Matte',
      round2(c.surfaceAreaSqft || 0)
    ]);
  });
  s4.autoFilter = 'A4:G4';
  autoSizeColumns(s4);

  // ── SHEET 5: Material List ─────────────────────────────────────────────────
  const s5 = wb.addWorksheet('Material List');
  styleHeaderBanner(s5, 'MATERIAL MASTER CATALOGUE', projectInfo, 8);
  s5.addRow([]);
  styleTableHeader(s5.addRow(['SKU', 'Category', 'Material Name', 'Brand', 'Specification', 'Unit', 'Cost Rate (₹)', 'Selling Rate (₹)']), 8);
  materials.forEach((m) => {
    const row = s5.addRow([m.sku || '', m.category, m.name, m.brand, m.spec || m.finish, m.unit, round2(m.costPrice), round2(m.unitPrice)]);
    row.getCell(7).numFmt = INR_FMT;
    row.getCell(8).numFmt = INR_FMT;
  });
  s5.autoFilter = 'A4:H4';
  autoSizeColumns(s5);

  // ── SHEET 6: BOM ───────────────────────────────────────────────────────────
  const s6 = wb.addWorksheet('BOM');
  styleHeaderBanner(s6, 'BILL OF MATERIALS (BOM)', projectInfo, 12);
  s6.addRow([]);
  styleTableHeader(s6.addRow(['S.No', 'Room', 'Component', 'SKU', 'Material Name', 'Unit', 'Base Qty', 'Wastage %', 'Wastage Qty', 'Final Qty', 'Unit Rate (₹)', 'Total Cost (₹)']), 12);
  const s6Start = 5;
  bomRows.forEach((b, idx) => {
    const rNum = s6Start + idx;
    const row = s6.addRow([
      idx + 1,
      b.roomName,
      b.componentName,
      b.sku || '',
      b.materialName,
      b.unit,
      round2(b.baseQty),
      round2(b.wastagePct),
      { formula: `ROUND(G${rNum}*H${rNum}/100,2)` },
      { formula: `ROUND(G${rNum}+I${rNum},2)` },
      round2(b.sellingRate),
      { formula: `ROUND(J${rNum}*K${rNum},2)` }
    ]);
    row.getCell(11).numFmt = INR_FMT;
    row.getCell(12).numFmt = INR_FMT;
  });
  const s6End = Math.max(s6Start, s6Start + bomRows.length - 1);
  const s6Tot = s6.addRow(['', 'TOTAL BOM MATERIAL COST', '', '', '', '', '', '', '', '', '', { formula: bomRows.length ? `SUM(L${s6Start}:L${s6End})` : '0' }]);
  s6Tot.font = { bold: true };
  s6Tot.getCell(12).numFmt = INR_FMT;
  s6.autoFilter = 'A4:L4';
  autoSizeColumns(s6);

  // ── SHEET 7: BOQ ───────────────────────────────────────────────────────────
  const s7 = wb.addWorksheet('BOQ');
  styleHeaderBanner(s7, 'BILL OF QUANTITIES (BOQ)', projectInfo, 12);
  s7.addRow([]);
  styleTableHeader(s7.addRow(['Sl. No.', 'Room', 'Item / Category', 'Description', 'Qty', 'Unit', 'Material Rate', 'Labour Rate', 'Other Charges', 'Item Total (₹)', 'GST %', 'Total Incl. GST']), 12);
  const s7Start = 5;
  boqRows.forEach((q, idx) => {
    const rNum = s7Start + idx;
    const row = s7.addRow([
      q.itemNumber || idx + 1,
      q.roomName,
      q.workCategory,
      q.description,
      round2(q.quantity),
      q.unit,
      round2(q.matRate),
      round2(q.labRate),
      round2((q.equipRate || 0) + (q.transportRate || 0)),
      { formula: `ROUND(E${rNum}*(G${rNum}+H${rNum}+I${rNum}),2)` },
      round2(q.gstPct || 18),
      { formula: `ROUND(J${rNum}*(1+K${rNum}/100),2)` }
    ]);
    [7, 8, 9, 10, 12].forEach((c) => { row.getCell(c).numFmt = INR_FMT; });
  });
  const s7End = Math.max(s7Start, s7Start + boqRows.length - 1);
  const s7Tot = s7.addRow(['', 'TOTAL BOQ', '', '', '', '', '', '', '', { formula: boqRows.length ? `SUM(J${s7Start}:J${s7End})` : '0' }, '', { formula: boqRows.length ? `SUM(L${s7Start}:L${s7End})` : '0' }]);
  s7Tot.font = { bold: true };
  s7Tot.getCell(10).numFmt = INR_FMT;
  s7Tot.getCell(12).numFmt = INR_FMT;
  s7.autoFilter = 'A4:L4';
  autoSizeColumns(s7);

  // ── SHEET 8: Labour Estimation ─────────────────────────────────────────────
  const s8 = wb.addWorksheet('Labour Estimation');
  styleHeaderBanner(s8, 'LABOUR & INSTALLATION ESTIMATION', projectInfo, 6);
  s8.addRow([]);
  styleTableHeader(s8.addRow(['Labour Category', 'Workers Needed', 'Working Days', 'Daily Wage (₹)', 'Estimated Cost (₹)', 'Status']), 6);
  const s8Start = 5;
  const labRows = labourRequirements.length
    ? labourRequirements
    : workers.map((w) => ({ trade: w.skillType, workersNeeded: 1, plannedDays: 5, estimatedRate: w.dailyWage, status: w.status }));
  labRows.forEach((l, idx) => {
    const rNum = s8Start + idx;
    const row = s8.addRow([
      l.trade,
      Number(l.workersNeeded || 1),
      round2(l.plannedDays || 1),
      round2(l.estimatedRate || 1000),
      { formula: `ROUND(C${rNum}*D${rNum},2)` },
      l.status || 'PLANNED'
    ]);
    row.getCell(4).numFmt = INR_FMT;
    row.getCell(5).numFmt = INR_FMT;
  });
  const s8End = Math.max(s8Start, s8Start + labRows.length - 1);
  const s8Tot = s8.addRow(['TOTAL LABOUR ESTIMATION', '', '', '', { formula: labRows.length ? `SUM(E${s8Start}:E${s8End})` : '0' }, '']);
  s8Tot.font = { bold: true };
  s8Tot.getCell(5).numFmt = INR_FMT;
  autoSizeColumns(s8);

  // ── SHEET 9: Procurement ───────────────────────────────────────────────────
  const s9 = wb.addWorksheet('Procurement');
  styleHeaderBanner(s9, 'PROCUREMENT & STOCK SHORTFALL PLAN', projectInfo, 7);
  s9.addRow([]);
  styleTableHeader(s9.addRow(['Material SKU', 'Material Name', 'Supplier', 'Required Qty', 'Available Stock', 'Purchase Qty', 'Est. Purchase Value (₹)']), 7);
  const s9Start = 5;
  bomRows.forEach((b, idx) => {
    const rNum = s9Start + idx;
    const row = s9.addRow([
      b.sku || '',
      b.materialName,
      b.supplierName || 'Approved Supplier',
      round2(b.finalQty),
      round2(b.availableStock),
      { formula: `MAX(0,ROUND(D${rNum}-E${rNum},2))` },
      { formula: `ROUND(F${rNum}*${round2(b.costRate)},2)` }
    ]);
    row.getCell(7).numFmt = INR_FMT;
  });
  const s9End = Math.max(s9Start, s9Start + bomRows.length - 1);
  const s9Tot = s9.addRow(['TOTAL PROCUREMENT REQUIREMENT', '', '', '', '', '', { formula: bomRows.length ? `SUM(G${s9Start}:G${s9End})` : '0' }]);
  s9Tot.font = { bold: true };
  s9Tot.getCell(7).numFmt = INR_FMT;
  autoSizeColumns(s9);

  // ── SHEET 10: Cost Estimation ──────────────────────────────────────────────
  const s10 = wb.addWorksheet('Cost Estimation');
  styleHeaderBanner(s10, 'CENTRAL PROJECT COST ESTIMATION', projectInfo, 3);
  s10.addRow([]);
  styleTableHeader(s10.addRow(['Cost Head', 'Category', 'Amount (₹)']), 3);
  const costLines = [
    ['Material Cost', 'Direct Cost', est.materialCost],
    ['Labour & Installation Cost', 'Direct Cost', est.labourCost],
    ['Equipment & Fabrication', 'Direct Cost', est.equipmentCost],
    ['Transportation', 'Direct Cost', est.transportCost],
    ['Design Charges', 'Studio Fee', est.designFee],
    ['Project Management Fee', 'Studio Fee', est.pmFee],
    ['Overhead', 'Indirect', est.overheadCost],
    ['Contingency & Margin Reserve', 'Indirect', est.contingencyCost],
    ['Discount (Less)', 'Adjustment', -est.discount]
  ];
  costLines.forEach((c) => {
    const r = s10.addRow(c);
    r.getCell(3).numFmt = INR_FMT;
  });
  const rTaxable = s10.addRow(['Taxable Project Value', 'Subtotal', { formula: 'SUM(C5:C13)' }]);
  rTaxable.font = { bold: true };
  rTaxable.getCell(3).numFmt = INR_FMT;
  autoSizeColumns(s10);

  // ── SHEET 11: Tax and Additional Charges ───────────────────────────────────
  const s11 = wb.addWorksheet('Tax and Additional Charges');
  styleHeaderBanner(s11, 'TAX & ADDITIONAL CHARGES BREAKDOWN', projectInfo, 3);
  s11.addRow([]);
  styleTableHeader(s11.addRow(['Tax / Charge Component', 'Rate / Basis', 'Amount (₹)']), 3);
  const taxLines = [
    ['Taxable Project Value', 'From Cost Estimation', { formula: `'Cost Estimation'!C14` }],
    ['CGST', est.gstType === 'IGST' ? '0%' : `${(est.gstPct || 18) / 2}%`, est.gstType === 'IGST' ? 0 : { formula: `ROUND(C5*${((est.gstPct || 18) / 2) / 100},2)` }],
    ['SGST', est.gstType === 'IGST' ? '0%' : `${(est.gstPct || 18) / 2}%`, est.gstType === 'IGST' ? 0 : { formula: `ROUND(C5*${((est.gstPct || 18) / 2) / 100},2)` }],
    ['IGST', est.gstType === 'IGST' ? `${est.gstPct || 18}%` : '0%', est.gstType === 'IGST' ? { formula: `ROUND(C5*${(est.gstPct || 18) / 100},2)` } : 0]
  ];
  taxLines.forEach((t) => {
    const r = s11.addRow(t);
    r.getCell(3).numFmt = INR_FMT;
  });
  const rTotalTax = s11.addRow(['Total Applicable Taxes', est.gstType, { formula: 'SUM(C6:C8)' }]);
  rTotalTax.font = { bold: true };
  rTotalTax.getCell(3).numFmt = INR_FMT;
  const rGrand = s11.addRow(['FINAL QUOTATION TOTAL (INCL. TAX)', 'Grand Total', { formula: 'C5+C9' }]);
  rGrand.font = { bold: true, size: 12 };
  rGrand.getCell(3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EMERALD } };
  rGrand.getCell(3).font = { bold: true, size: 12, color: { argb: WHITE } };
  rGrand.getCell(3).numFmt = INR_FMT;
  autoSizeColumns(s11);

  // ── SHEET 12: Final Quotation ──────────────────────────────────────────────
  const s12 = wb.addWorksheet('Final Quotation');
  styleHeaderBanner(s12, 'FINAL CUSTOMER QUOTATION', projectInfo, 5);
  s12.addRow([]);
  styleTableHeader(s12.addRow(['Quotation Ref', 'Work Scope / Deliverable', 'Timeline', 'Payment Terms', 'Quoted Total (₹)']), 5);
  const qRow = s12.addRow([
    quotation?.quotationNumber || quotation?.proposalNumber || `QTN-${project.projectNumber}`,
    quotation?.title || `${project.name} — Turnkey Interior Execution`,
    `${quotation?.timelineWeeks || 8} Weeks`,
    quotation?.paymentTerms || '10% Booking · 40% Design Approval · 30% Material Dispatch · 20% Handover',
    { formula: `'Tax and Additional Charges'!C10` }
  ]);
  qRow.getCell(5).numFmt = INR_FMT;
  qRow.font = { bold: true };
  s12.addRow([]);
  s12.addRow(['Warranty & Exclusions', quotation?.warranty || '10 Years Structural BWP Modular Warranty']);
  autoSizeColumns(s12);

  return wb;
}
