import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { auth, recordAudit, accessibleProject } from '../middleware/auth.js';
import { prisma, STAFF_ROLES, makeDocNumber } from '../utils/roles.js';
import { normalizeEmail, normalizePhone } from '../utils/normalize.js';
import { inspectWorkbook, mapSheetRowToLead, SHEET_HEADER_ALIASES } from '../services/crmSheetService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const importUploadsDir = path.join(__dirname, '..', '..', 'private_uploads', 'workbooks');
if (!fs.existsSync(importUploadsDir)) fs.mkdirSync(importUploadsDir, { recursive: true });

const router = express.Router();

export const WORKBOOK_DOC_TYPES = [
  'CRM_LEADS',
  'QUOTATION',
  'MATERIAL_PRICE_LIST',
  'BOQ',
  'BOM',
  'LABOUR_SHEET',
  'PROJECT_SPEC',
  'EXISTING_ESTIMATE'
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function classifyWorkbookDetailed(inspection) {
  const baseType = String(inspection?.detectedType || 'GENERIC').toUpperCase();
  const sheets = inspection?.worksheets || [];
  const allHeaders = sheets.flatMap((s) => (s.headers || []).map((h) => String(h || '').toLowerCase()));
  const allNames = sheets.map((s) => String(s.name || '').toLowerCase()).join(' ');
  const combined = `${allNames} ${allHeaders.join(' ')}`;

  if (/\b(labour|labor|wage|carpenter|electrician|plumber|daily\s*rate|trade|worker)\b/i.test(combined)) {
    return { documentType: 'LABOUR_SHEET', score: 0.91 };
  }
  if (/\b(specification|project\s*spec|scope\s*of\s*work|finish\s*schedule|design\s*brief)\b/i.test(combined) && !/\b(quotation|invoice|subtotal)\b/i.test(combined)) {
    return { documentType: 'PROJECT_SPEC', score: 0.86 };
  }
  if (/\b(existing\s*estimate|cost\s*estimate|budget\s*estimate|estimate\s*summary)\b/i.test(combined) && baseType !== 'QUOTATION') {
    return { documentType: 'EXISTING_ESTIMATE', score: 0.87 };
  }
  if (baseType === 'MATERIAL_CATALOGUE' || /\b(sku|unit\s*price|cost\s*price|thickness|brand|laminate|plywood)\b/i.test(combined)) {
    return { documentType: 'MATERIAL_PRICE_LIST', score: 0.92 };
  }
  if (baseType === 'BOM' || /\b(bom|bill\s*of\s*materials|wastage|base\s*qty|final\s*qty)\b/i.test(combined)) {
    return { documentType: 'BOM', score: 0.92 };
  }
  if (baseType === 'BOQ' || /\b(boq|bill\s*of\s*quantities|mat\s*rate|lab\s*rate|work\s*category)\b/i.test(combined)) {
    return { documentType: 'BOQ', score: 0.92 };
  }
  if (baseType === 'QUOTATION' || inspection?.quotation) {
    return { documentType: 'QUOTATION', score: 0.95 };
  }
  if (baseType === 'CRM_LEADS' || baseType === 'CUSTOMERS') {
    return { documentType: 'CRM_LEADS', score: 0.93 };
  }
  return { documentType: 'CRM_LEADS', score: 0.65 };
}

function autoMapHeaders(headers = []) {
  const mapping = {};
  for (const h of headers) {
    const key = String(h || '').toLowerCase().replace(/[:*]/g, '').replace(/\s+/g, ' ').trim();
    if (SHEET_HEADER_ALIASES[key]) {
      mapping[h] = SHEET_HEADER_ALIASES[key];
    } else if (/requirement|scope|brief/i.test(key)) {
      mapping[h] = 'notes';
    } else if (/address|location/i.test(key)) {
      mapping[h] = 'propertyAddress';
    }
  }
  return mapping;
}

async function validateLeadRows(rawRows = [], columnMapping = {}, companyId = 'default') {
  const existingLeads = await prisma.lead.findMany({
    where: { companyId },
    select: { id: true, name: true, email: true, normalizedPhone: true }
  });
  const existingUsers = await prisma.user.findMany({
    where: { companyId, role: { in: ['CUSTOMER', 'CLIENT'] } },
    select: { id: true, name: true, email: true, phone: true }
  });

  const dbEmails = new Set([
    ...existingLeads.map((l) => normalizeEmail(l.email)).filter(Boolean),
    ...existingUsers.map((u) => normalizeEmail(u.email)).filter(Boolean)
  ]);
  const dbPhones = new Set([
    ...existingLeads.map((l) => l.normalizedPhone).filter((p) => p && p.length >= 7),
    ...existingUsers.map((u) => normalizePhone(u.phone)).filter((p) => p && p.length >= 7)
  ]);

  const seenEmails = new Set();
  const seenPhones = new Set();
  const validated = [];
  const errors = [];
  let validCount = 0;
  let duplicateCount = 0;
  let errorCount = 0;

  rawRows.forEach((raw, idx) => {
    const rowNumber = raw.__excelRow || idx + 2;
    const mapped = mapSheetRowToLead(raw, columnMapping);

    // Inspect raw cell values too so malformed email/phone inputs aren't silently stripped before validation
    const rawEmailKey = Object.keys(raw).find((k) => columnMapping[k] === 'email' || /email/i.test(k));
    const rawPhoneKey = Object.keys(raw).find((k) => columnMapping[k] === 'phone' || /phone|mobile|contact/i.test(k));
    const rawEmailVal = rawEmailKey ? String(raw[rawEmailKey] || '').trim() : '';
    const rawPhoneVal = rawPhoneKey ? String(raw[rawPhoneKey] || '').trim() : '';

    const emailNorm = normalizeEmail(mapped.email || rawEmailVal);
    const phoneNorm = normalizePhone(mapped.phone || rawPhoneVal);
    const rowErrors = [];

    if (!mapped.name || mapped.name.length < 2) {
      rowErrors.push('Missing or invalid customer name');
    }
    if (rawEmailVal && !EMAIL_REGEX.test(rawEmailVal.toLowerCase())) {
      rowErrors.push(`Invalid email format: "${rawEmailVal}"`);
    }
    if (rawPhoneVal && (phoneNorm.length < 7 || phoneNorm.length > 15)) {
      rowErrors.push(`Invalid phone number: "${rawPhoneVal}"`);
    }
    if (!emailNorm && phoneNorm.length < 7) {
      rowErrors.push('At least one valid phone number or email address is required');
    }

    const isDupDb = Boolean((emailNorm && dbEmails.has(emailNorm)) || (phoneNorm.length >= 7 && dbPhones.has(phoneNorm)));
    const isDupFile = Boolean((emailNorm && seenEmails.has(emailNorm)) || (phoneNorm.length >= 7 && seenPhones.has(phoneNorm)));
    const isDuplicate = isDupDb || isDupFile;

    if (emailNorm) seenEmails.add(emailNorm);
    if (phoneNorm.length >= 7) seenPhones.add(phoneNorm);

    if (rowErrors.length > 0) {
      errorCount += 1;
      errors.push({ rowNumber, name: mapped.name || '(blank)', errors: rowErrors });
    } else if (isDuplicate) {
      duplicateCount += 1;
    } else {
      validCount += 1;
    }

    validated.push({
      rowNumber,
      ...mapped,
      normalizedEmail: emailNorm || null,
      normalizedPhone: phoneNorm || null,
      isDuplicate,
      duplicateSource: isDupDb ? 'DATABASE' : isDupFile ? 'WITHIN_FILE' : null,
      errors: rowErrors,
      status: rowErrors.length > 0 ? 'ERROR' : isDuplicate ? 'DUPLICATE' : 'VALID'
    });
  });

  return { validated, errors, validCount, duplicateCount, errorCount };
}

// ── GET /api/import (list recent workbook imports) ─────────────────────────────
router.get('/', auth(STAFF_ROLES), async (req, res) => {
  const companyId = req.user.companyId || 'default';
  const list = await prisma.uploadedWorkbook.findMany({
    where: { companyId },
    include: { sheets: { orderBy: { sheetIndex: 'asc' } } },
    orderBy: { createdAt: 'desc' },
    take: 30
  });
  res.json(list);
});

// ── POST /api/import/excel (upload, classify, parse multi-sheet, preview) ─────
router.post('/excel', auth(STAFF_ROLES), async (req, res) => {
  const schema = z.object({
    fileName: z.string().min(1),
    base64Data: z.string().min(4),
    projectId: z.string().optional().nullable(),
    customerId: z.string().optional().nullable(),
    sheetName: z.string().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: 'Valid fileName and base64Data are required.' });
  }

  const ext = path.extname(parsed.data.fileName).toLowerCase();
  if (!['.xlsx', '.xls', '.csv'].includes(ext)) {
    return res.status(400).json({ message: 'Unsupported file format. Upload .xlsx, .xls, or .csv.' });
  }

  if (parsed.data.projectId) {
    const proj = await accessibleProject(parsed.data.projectId, req.user, 'projects', 'VIEW');
    if (!proj) return res.status(403).json({ message: 'Access denied to the selected project.' });
  }

  const cleanBase64 = parsed.data.base64Data.includes(',')
    ? parsed.data.base64Data.split(',').pop()
    : parsed.data.base64Data;
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length > 15 * 1024 * 1024) {
    return res.status(400).json({ message: 'Workbook exceeds 15 MB size limit.' });
  }

  let inspection;
  try {
    inspection = await inspectWorkbook(buffer, parsed.data.fileName, {
      sheetName: parsed.data.sheetName
    });
  } catch (err) {
    return res.status(400).json({ message: `Unable to parse workbook: ${err.message}` });
  }

  const { documentType, score } = classifyWorkbookDetailed(inspection);
  const fullSheets = inspection._fullWorksheets || inspection.worksheets || [];
  const activeSheet = fullSheets[0] || { name: inspection.selectedSheet || 'Sheet1', headers: inspection.headers || [], rawRows: inspection.rawRows || [] };
  const activeHeaders = activeSheet.headers?.length ? activeSheet.headers : (inspection.headers || []);
  const activeRows = activeSheet.rawRows?.length ? activeSheet.rawRows : (inspection.rawRows || []);
  const columnMapping = autoMapHeaders(activeHeaders);
  const companyId = req.user.companyId || 'default';

  let validationSummary = { validated: [], errors: [], validCount: activeRows.length, duplicateCount: 0, errorCount: 0 };
  if (documentType === 'CRM_LEADS') {
    validationSummary = await validateLeadRows(activeRows, columnMapping, companyId);
  }

  const storedFileName = `${crypto.randomUUID()}${ext}`;
  fs.writeFileSync(path.join(importUploadsDir, storedFileName), buffer);

  const workbook = await prisma.uploadedWorkbook.create({
    data: {
      companyId,
      projectId: parsed.data.projectId || null,
      customerId: parsed.data.customerId || null,
      customerName: inspection.quotation?.masterData?.customerName || null,
      originalFileName: parsed.data.fileName,
      storedFileName,
      fileFormat: ext.replace('.', '').toUpperCase(),
      documentType,
      classificationScore: score,
      status: 'PREVIEW',
      totalRows: activeRows.length,
      validRows: validationSummary.validCount,
      duplicateRows: validationSummary.duplicateCount,
      errorRows: validationSummary.errorCount,
      columnMappingJson: columnMapping,
      previewDataJson: {
        activeSheetName: activeSheet.name,
        headers: activeHeaders,
        rows: documentType === 'CRM_LEADS'
          ? validationSummary.validated.slice(0, 200)
          : activeRows.slice(0, 200),
        quotationSummary: inspection.quotation?.summary || null,
        masterData: inspection.quotation?.masterData || null
      },
      validationReportJson: {
        errors: validationSummary.errors.slice(0, 100),
        warnings: inspection.warnings || []
      },
      uploadedById: req.user.id,
      sheets: {
        create: fullSheets.map((ws, idx) => ({
          sheetName: ws.name || `Sheet ${idx + 1}`,
          sheetIndex: idx,
          detectedType: ws.detectedType || documentType,
          headerRow: ws.headerRowNumber || 1,
          rowCount: ws.rawRows?.length || ws.dataRowCount || 0,
          headersJson: ws.headers || [],
          sampleRowsJson: (ws.rawRows || []).slice(0, 25)
        }))
      }
    },
    include: { sheets: { orderBy: { sheetIndex: 'asc' } } }
  });

  await recordAudit(
    req.user.id,
    'WORKBOOK_UPLOADED',
    'UploadedWorkbook',
    workbook.id,
    `${workbook.originalFileName} classified as ${documentType} (${workbook.totalRows} rows)`
  );

  res.status(201).json({
    id: workbook.id,
    workbook,
    classification: {
      documentType,
      confidence: score,
      availableTypes: WORKBOOK_DOC_TYPES
    },
    columnMapping,
    preview: workbook.previewDataJson,
    validation: workbook.validationReportJson
  });
});

// ── GET /api/import/:id/preview ────────────────────────────────────────────────
router.get('/:id/preview', auth(STAFF_ROLES), async (req, res) => {
  const companyId = req.user.companyId || 'default';
  const wb = await prisma.uploadedWorkbook.findUnique({
    where: { id: req.params.id },
    include: { sheets: { orderBy: { sheetIndex: 'asc' } } }
  });
  if (!wb || wb.companyId !== companyId) {
    return res.status(404).json({ message: 'Uploaded workbook not found.' });
  }
  res.json(wb);
});

// ── POST /api/import/:id/confirm ───────────────────────────────────────────────
router.post('/:id/confirm', auth(STAFF_ROLES), async (req, res) => {
  const companyId = req.user.companyId || 'default';
  const wb = await prisma.uploadedWorkbook.findUnique({
    where: { id: req.params.id },
    include: { sheets: { orderBy: { sheetIndex: 'asc' } } }
  });
  if (!wb || wb.companyId !== companyId) {
    return res.status(404).json({ message: 'Uploaded workbook not found.' });
  }
  if (wb.status === 'CONFIRMED') {
    return res.status(400).json({ message: 'This workbook has already been imported.' });
  }

  const schema = z.object({
    documentType: z.enum(WORKBOOK_DOC_TYPES).optional(),
    columnMapping: z.record(z.string()).optional(),
    skipDuplicates: z.boolean().default(true),
    projectId: z.string().optional().nullable(),
    linkLeadsToProject: z.boolean().default(false),
    sheetName: z.string().optional()
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ message: 'Invalid confirmation parameters.' });
  }

  const finalType = parsed.data.documentType || wb.documentType;
  const finalMapping = parsed.data.columnMapping || wb.columnMappingJson || {};
  const targetProjectId = parsed.data.projectId || wb.projectId || null;

  if (targetProjectId) {
    const proj = await accessibleProject(targetProjectId, req.user, 'projects', 'VIEW');
    if (!proj) return res.status(403).json({ message: 'Access denied to target project.' });
  }

  // Re-read full workbook from disk so we import ALL rows (not just the 200-row preview)
  const diskPath = wb.storedFileName ? path.join(importUploadsDir, path.basename(wb.storedFileName)) : null;
  let allRows = wb.previewDataJson?.rows || [];
  let inspection = null;
  if (diskPath && fs.existsSync(diskPath)) {
    const buffer = fs.readFileSync(diskPath);
    inspection = await inspectWorkbook(buffer, wb.originalFileName, { sheetName: parsed.data.sheetName });
    const fullSheets = inspection._fullWorksheets || inspection.worksheets || [];
    const chosenSheet = parsed.data.sheetName
      ? fullSheets.find((s) => s.name === parsed.data.sheetName) || fullSheets[0]
      : fullSheets[0];
    allRows = chosenSheet?.rawRows || inspection.rawRows || [];
  }

  let importResult = { documentType: finalType, imported: 0, skipped: 0, errors: [] };

  if (finalType === 'CRM_LEADS') {
    const validation = await validateLeadRows(allRows, finalMapping, companyId);
    const createdLeads = [];
    for (const row of validation.validated) {
      if (row.status === 'ERROR') {
        importResult.errors.push({ rowNumber: row.rowNumber, errors: row.errors });
        importResult.skipped += 1;
        continue;
      }
      if (row.isDuplicate && parsed.data.skipDuplicates) {
        importResult.skipped += 1;
        continue;
      }
      const lead = await prisma.lead.create({
        data: {
          name: row.name,
          email: row.normalizedEmail || null,
          phone: row.phone || null,
          normalizedPhone: row.normalizedPhone || null,
          city: row.city || null,
          propertyAddress: row.propertyAddress || null,
          propertyType: row.propertyType || 'Apartment',
          areaSqft: Number(row.areaSqft || 0),
          budget: Number(row.budget || 0),
          source: row.source || 'Excel Import',
          sourcePlatform: 'EXCEL',
          stage: row.stage || 'NEW',
          priority: row.priority || 'MEDIUM',
          notes: row.notes || null,
          convertedProjectId: parsed.data.linkLeadsToProject && targetProjectId ? targetProjectId : null,
          companyId,
          createdById: req.user.id,
          importStatus: 'IMPORTED',
          importedAt: new Date()
        }
      });
      createdLeads.push(lead.id);
    }
    importResult.imported = createdLeads.length;
    importResult.createdIds = createdLeads;
  } else if (finalType === 'MATERIAL_PRICE_LIST') {
    let imported = 0;
    for (const raw of allRows) {
      const name = String(raw.Name || raw['Material Name'] || raw.Material || raw.Item || '').trim();
      if (!name) continue;
      const unitPrice = Number(String(raw['Selling Rate'] || raw['Unit Price'] || raw.Rate || raw.Price || 0).replace(/[^\d.]/g, '')) || 0;
      const costPrice = Number(String(raw['Cost Rate'] || raw['Cost Price'] || unitPrice * 0.8).replace(/[^\d.]/g, '')) || 0;
      const sku = String(raw.SKU || raw.Code || `IMP-${Date.now()}-${imported}`).trim();
      const companyId = req.user.companyId || 'default';
      await prisma.material.upsert({
        where: { companyId_sku: { companyId, sku } },
        update: { name, unitPrice, costPrice, category: String(raw.Category || 'Imported Material') },
        create: {
          sku,
          companyId,
          name,
          category: String(raw.Category || 'Imported Material'),
          brand: String(raw.Brand || 'Studio Select'),
          unit: String(raw.Unit || 'sqft'),
          unitPrice,
          costPrice,
          thicknessMm: Number(raw.Thickness || raw['Thickness (mm)'] || 18) || 18,
          spec: String(raw.Specification || raw.Spec || '')
        }
      });
      imported += 1;
    }
    importResult.imported = imported;
  } else if (finalType === 'LABOUR_SHEET') {
    let imported = 0;
    for (const raw of allRows) {
      const trade = String(raw.Trade || raw.Category || raw['Labour Category'] || raw.Skill || '').trim();
      const dailyRate = Number(String(raw['Daily Wage'] || raw['Daily Rate'] || raw.Rate || 0).replace(/[^\d.]/g, '')) || 0;
      if (!trade || dailyRate <= 0) continue;
      await prisma.labourRateCard.upsert({
        where: { trade },
        update: { dailyRate, overtimeRate: Math.round(dailyRate / 6) },
        create: { trade, dailyRate, overtimeRate: Math.round(dailyRate / 6), skillLevel: String(raw['Skill Level'] || 'SKILLED') }
      });
      imported += 1;
    }
    importResult.imported = imported;
  } else if ((finalType === 'BOM' || finalType === 'BOQ') && targetProjectId) {
    if (finalType === 'BOM') {
      const latest = await prisma.bOMItem.findFirst({ where: { projectId: targetProjectId }, orderBy: { revision: 'desc' } });
      const revision = (latest?.revision || 0) + 1;
      let count = 0;
      for (const raw of allRows) {
        const materialName = String(raw['Material Name'] || raw.Material || raw.Description || '').trim();
        if (!materialName) continue;
        const baseQty = Number(String(raw['Base Qty'] || raw.Quantity || raw.Qty || 1).replace(/[^\d.]/g, '')) || 1;
        const wastagePct = Number(String(raw['Wastage %'] || raw.Wastage || 5).replace(/[^\d.]/g, '')) || 5;
        const finalQty = Math.round(baseQty * (1 + wastagePct / 100) * 100) / 100;
        const sellingRate = Number(String(raw['Unit Rate'] || raw['Selling Rate'] || raw.Rate || 0).replace(/[^\d.]/g, '')) || 0;
        await prisma.bOMItem.create({
          data: {
            projectId: targetProjectId,
            revision,
            roomName: String(raw.Room || raw['Room Name'] || 'General'),
            componentName: String(raw.Component || raw.Item || 'Imported Item'),
            category: String(raw.Category || 'Imported BOM'),
            materialName,
            brand: String(raw.Brand || ''),
            spec: String(raw.Specification || raw.Spec || ''),
            baseQty,
            wastagePct,
            wastageQty: Math.round((finalQty - baseQty) * 100) / 100,
            finalQty,
            unit: String(raw.Unit || 'sqft'),
            sellingRate,
            costRate: sellingRate * 0.8,
            totalCost: Math.round(finalQty * sellingRate * 100) / 100,
            sourceReference: `Workbook: ${wb.originalFileName}`
          }
        });
        count += 1;
      }
      importResult.imported = count;
    } else {
      const latest = await prisma.bOQItem.findFirst({ where: { projectId: targetProjectId }, orderBy: { revision: 'desc' } });
      const revision = (latest?.revision || 0) + 1;
      let count = 0;
      for (const raw of allRows) {
        const description = String(raw.Description || raw.Item || raw.Particulars || '').trim();
        if (!description) continue;
        const quantity = Number(String(raw.Quantity || raw.Qty || 1).replace(/[^\d.]/g, '')) || 1;
        const matRate = Number(String(raw['Material Rate'] || raw['Mat Rate'] || raw.Rate || 0).replace(/[^\d.]/g, '')) || 0;
        const labRate = Number(String(raw['Labour Rate'] || raw['Lab Rate'] || 0).replace(/[^\d.]/g, '')) || 0;
        const amount = Math.round(quantity * (matRate + labRate) * 100) / 100;
        await prisma.bOQItem.create({
          data: {
            projectId: targetProjectId,
            revision,
            itemNumber: count + 1,
            roomName: String(raw.Room || 'General'),
            workCategory: String(raw.Category || raw['Work Category'] || 'Imported BOQ'),
            description,
            spec: String(raw.Specification || raw.Spec || ''),
            dimensions: String(raw.Dimensions || ''),
            quantity,
            unit: String(raw.Unit || 'sqft'),
            matRate,
            labRate,
            amount,
            gstPct: 18,
            totalWithGst: Math.round(amount * 1.18 * 100) / 100,
            sourceReference: `Workbook: ${wb.originalFileName}`
          }
        });
        count += 1;
      }
      importResult.imported = count;
    }
  } else {
    // QUOTATION, EXISTING_ESTIMATE, PROJECT_SPEC — preserve workbook values cleanly without polluting CRM leads
    importResult.imported = allRows.length;
    importResult.preservedInWorkbook = true;
    if (finalType === 'QUOTATION' && targetProjectId && inspection?.quotation) {
      const q = inspection.quotation;
      await prisma.proposal.create({
        data: {
          proposalNumber: makeDocNumber('PROP'),
          quotationNumber: q.masterData?.quotationNumber || makeDocNumber('QTN'),
          projectId: targetProjectId,
          title: `Imported Quotation — ${wb.originalFileName}`,
          subtotal: Number(q.summary?.subtotal || 0),
          discountAmount: Number(q.summary?.discount || 0),
          amount: Number(q.summary?.finalBeforeGst || q.summary?.subtotal || 0),
          lineItems: q.table?.items || [],
          status: 'DRAFT'
        }
      });
      importResult.proposalCreated = true;
    }
  }

  const updated = await prisma.uploadedWorkbook.update({
    where: { id: wb.id },
    data: {
      documentType: finalType,
      projectId: targetProjectId,
      columnMappingJson: finalMapping,
      status: 'CONFIRMED',
      importResultJson: importResult,
      confirmedById: req.user.id,
      confirmedAt: new Date()
    }
  });

  await recordAudit(
    req.user.id,
    'WORKBOOK_IMPORT_CONFIRMED',
    'UploadedWorkbook',
    wb.id,
    `${finalType}: imported ${importResult.imported}, skipped ${importResult.skipped}`
  );

  res.json({ workbook: updated, result: importResult });
});

export default router;
