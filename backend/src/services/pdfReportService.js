import PDFDocument from 'pdfkit';
import { round2 } from './quantityEngine.js';

function fmtINR(v) {
  return `INR ${Math.round(Number(v || 0)).toLocaleString('en-IN')}`;
}

export async function buildProjectPdfBuffer({
  reportType = 'quotation',
  project,
  rooms = [],
  bomRows = [],
  boqRows = [],
  labourRequirements = [],
  workOrders = [],
  costing,
  floorPlan = null,
  designVersion = null,
  company = {}
}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 42 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const titles = {
      proposal: 'INTERIOR DESIGN PROPOSAL',
      quotation: 'FINAL CUSTOMER QUOTATION',
      floorplan: 'VERIFIED FLOOR PLAN REPORT',
      '2d_drawing': '2D ARCHITECTURAL LAYOUT & DIMENSIONS',
      bom: 'BILL OF MATERIALS (BOM)',
      boq: 'BILL OF QUANTITIES (BOQ)',
      material_cost: 'MATERIAL COST REPORT',
      labour_cost: 'LABOUR ESTIMATION REPORT',
      work_order: 'PROJECT WORK ORDER'
    };

    // Header Banner (Walnut Brown & Sage Green Studio Styling)
    doc.rect(0, 0, doc.page.width, 76).fill('#5A3E2B');
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(16)
      .text(company.companyName || 'DEZINE STREET STUDIO LLP', 42, 20);
    doc.fillColor('#87A96B').font('Helvetica-Bold').fontSize(10)
      .text(titles[reportType] || 'PROJECT REPORT', 42, 42);
    doc.fillColor('#CBD5E1').font('Helvetica').fontSize(8.5)
      .text(`GSTIN: ${company.gstin || '29AAACI3601F1Z5'} | Generated: ${new Date().toISOString().slice(0, 10)}`, 42, 56);

    doc.moveDown(3);
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(11)
      .text(`Project: ${project.name} (${project.projectNumber})`, 42, 92);
    doc.font('Helvetica').fontSize(9.5).fillColor('#334155')
      .text(`Client: ${project.customer?.name || 'Valued Client'} | Location: ${project.location || 'Bengaluru'} | Package: ${project.packageTier || 'Standard'} | Area: ${project.areaSqft || 0} sq.ft`, 42, 108);

    doc.moveTo(42, 126).lineTo(553, 126).strokeColor('#CBD5E1').stroke();
    let y = 138;

    const ensureSpace = (needed = 40) => {
      if (y + needed > doc.page.height - 50) {
        doc.addPage();
        y = 48;
      }
    };

    const drawSectionHeader = (label) => {
      ensureSpace(32);
      doc.rect(42, y, 511, 20).fill('#F1F5F9');
      doc.fillColor('#10233E').font('Helvetica-Bold').fontSize(10).text(label, 48, y + 5);
      y += 26;
    };

    if (reportType === 'floorplan' || reportType === '2d_drawing' || reportType === 'proposal') {
      drawSectionHeader('ROOM MEASUREMENTS & VERIFIED DIMENSIONS');
      const list = floorPlan?.rooms?.length ? floorPlan.rooms : rooms;
      if (!list.length) {
        doc.fillColor('#64748B').font('Helvetica').fontSize(9).text('No room measurements recorded.', 46, y);
        y += 18;
      } else {
        for (const r of list) {
          ensureSpace(18);
          const lFt = r.lengthFt ?? '-';
          const wFt = r.widthFt ?? '-';
          const area = r.areaSqft ?? (r.lengthFt && r.widthFt ? round2(r.lengthFt * r.widthFt) : '-');
          doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9).text(`${r.name} (${r.roomType || 'Room'})`, 46, y, { width: 180 });
          doc.fillColor('#334155').font('Helvetica').fontSize(9).text(`${lFt} ft x ${wFt} ft  |  Area: ${area} sq.ft`, 235, y);
          y += 16;
        }
      }
      y += 8;
    }

    if (reportType === '2d_drawing' && designVersion?.canvasData?.items?.length) {
      drawSectionHeader('2D FURNITURE & CARPENTRY SCHEDULE');
      for (const it of designVersion.canvasData.items.slice(0, 30)) {
        ensureSpace(16);
        doc.fillColor('#0F172A').font('Helvetica').fontSize(8.5)
          .text(`• ${it.name} [${it.type}] — ${it.wFt}ft × ${it.dFt}ft × ${it.hFt}ft at (${it.xFt}, ${it.yFt})`, 48, y);
        y += 14;
      }
      y += 8;
    }

    if (reportType === 'bom' || reportType === 'material_cost') {
      drawSectionHeader(`BILL OF MATERIALS (${bomRows.length} ITEMS)`);
      for (const b of bomRows.slice(0, 60)) {
        ensureSpace(16);
        doc.fillColor('#0F172A').font('Helvetica').fontSize(8.5)
          .text(`${b.roomName} | ${b.materialName}`, 46, y, { width: 250 });
        doc.fillColor('#334155').font('Helvetica').fontSize(8.5)
          .text(`${b.finalQty} ${b.unit} (incl. ${b.wastagePct}% waste)`, 302, y, { width: 135 });
        doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8.5)
          .text(fmtINR(b.totalCost), 445, y, { width: 105, align: 'right' });
        y += 15;
      }
      y += 8;
    }

    if (reportType === 'work_order') {
      drawSectionHeader(`WORK ORDERS & EXECUTION SCOPE (${workOrders.length || 1})`);
      if (workOrders.length) {
        for (const wo of workOrders) {
          ensureSpace(36);
          doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9.5)
            .text(`${wo.workOrderNumber} — ${wo.title} [${wo.status}]`, 46, y);
          y += 14;
          doc.fillColor('#334155').font('Helvetica').fontSize(8.5)
            .text(`Scope: ${wo.scopeOfWork || 'Interior Execution'} | Total: ${fmtINR(wo.totalAmount)} | Target: ${wo.targetEndDate || 'TBD'}`, 46, y);
          y += 16;
          for (const li of (wo.lineItems || []).slice(0, 20)) {
            ensureSpace(14);
            doc.fillColor('#334155').font('Helvetica').fontSize(8)
              .text(`  • [${li.roomName}] ${li.itemName}: ${li.quantity} ${li.unit} @ ${fmtINR(li.unitRate)} = ${fmtINR(li.amount)}`, 52, y);
            y += 13;
          }
          y += 6;
        }
      } else {
        doc.fillColor('#334155').font('Helvetica').fontSize(9)
          .text('No formal Work Order issued yet. Showing BOQ execution scope below:', 46, y);
        y += 18;
      }
    }

    if (reportType === 'boq' || reportType === 'quotation' || reportType === 'proposal' || (reportType === 'work_order' && !workOrders.length)) {
      drawSectionHeader(`BILL OF QUANTITIES (${boqRows.length} ITEMS)`);
      for (const q of boqRows.slice(0, 50)) {
        ensureSpace(20);
        doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8.5)
          .text(`${q.itemNumber || ''}. [${q.roomName}] ${q.workCategory}`, 46, y, { width: 250 });
        doc.fillColor('#334155').font('Helvetica').fontSize(8)
          .text(`${q.quantity} ${q.unit} @ Mat ${fmtINR(q.matRate)} + Lab ${fmtINR(q.labRate)}`, 300, y, { width: 145 });
        doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8.5)
          .text(fmtINR(q.amount), 450, y, { width: 100, align: 'right' });
        y += 16;
      }
      y += 8;
    }

    if (reportType === 'labour_cost' || reportType === 'quotation') {
      drawSectionHeader('LABOUR & INSTALLATION ESTIMATION');
      for (const l of labourRequirements) {
        ensureSpace(16);
        doc.fillColor('#0F172A').font('Helvetica').fontSize(8.5)
          .text(`${l.trade} (${l.workersNeeded} worker(s) × ${l.plannedDays} days @ ${fmtINR(l.estimatedRate)}/day)`, 46, y, { width: 380 });
        doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8.5)
          .text(fmtINR(l.estimatedCost), 445, y, { width: 105, align: 'right' });
        y += 15;
      }
      y += 8;
    }

    if (costing?.estimated) {
      drawSectionHeader('COMMERCIAL COST SUMMARY & TAX BREAKDOWN');
      const est = costing.estimated;
      const lines = [
        ['Material Cost', fmtINR(est.materialCost)],
        ['Labour & Installation Cost', fmtINR(est.labourCost)],
        ['Equipment & Transport', fmtINR((est.equipmentCost || 0) + (est.transportCost || 0))],
        ['Design & PM Fees', fmtINR((est.designFee || 0) + (est.pmFee || 0))],
        ['Overhead & Contingency', fmtINR((est.overheadCost || 0) + (est.contingencyCost || 0))],
        ['Taxable Project Value', fmtINR(est.taxableValue)],
        [`GST (${est.gstPct || 18}%)`, fmtINR(est.gstAmount)],
        ['GRAND TOTAL QUOTATION', fmtINR(est.finalValue)]
      ];
      for (const [k, v] of lines) {
        ensureSpace(16);
        const isTotal = k.startsWith('GRAND');
        doc.fillColor(isTotal ? '#10233E' : '#334155').font(isTotal ? 'Helvetica-Bold' : 'Helvetica').fontSize(isTotal ? 10 : 9)
          .text(k, 48, y, { width: 320 });
        doc.fillColor(isTotal ? '#059669' : '#0F172A').font('Helvetica-Bold').fontSize(isTotal ? 10.5 : 9)
          .text(v, 380, y, { width: 170, align: 'right' });
        y += isTotal ? 20 : 15;
      }
    }

    doc.end();
  });
}
