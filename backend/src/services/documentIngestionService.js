import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';
import { validateUploadPayload } from '../middleware/security.js';
import { accessibleProject } from '../middleware/auth.js';
import { buildProjectScopeWhere } from './rbacService.js';
import { extractPdfDocument, extractSpreadsheetDocument } from './documentExtractionService.js';
import { analyseFloorPlan } from './floorPlanAnalysisService.js';
import { generateEmbeddingVector } from './knowledgeRetrievalService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const KNOWLEDGE_UPLOAD_DIR = path.join(__dirname, '..', '..', 'private_uploads', 'knowledge');
if (!fs.existsSync(KNOWLEDGE_UPLOAD_DIR)) {
  fs.mkdirSync(KNOWLEDGE_UPLOAD_DIR, { recursive: true });
}

const defaultPrisma = new PrismaClient();

const ACCEPTED_EXTENSIONS = new Set(['.xlsx', '.xls', '.csv', '.pdf', '.png', '.jpg', '.jpeg', '.webp']);

function inferCategoryFromExt(ext, hintCategory = null) {
  if (hintCategory && hintCategory !== 'AUTO') return hintCategory;
  if (ext === '.pdf') return 'DESIGN_PDF';
  if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) return 'FLOOR_PLAN';
  if (['.xlsx', '.xls', '.csv'].includes(ext)) return 'QUOTATION';
  return 'OTHER';
}

function buildSpreadsheetChunks(extracted) {
  const chunks = [];
  if (extracted.quotation) {
    const q = extracted.quotation;
    const md = q.masterData;
    chunks.push({
      sourceLabel: `Worksheet: Master Data`,
      section: 'Master Data',
      worksheetName: 'Master Data',
      rowNumber: 1,
      content: [
        `Quotation Master Data for ${md.customerName || 'Customer'}:`,
        md.address ? `Address: ${md.address}` : null,
        md.mobile ? `Mobile: ${md.mobile}` : null,
        md.quotationNumber ? `Quotation Number: ${md.quotationNumber}` : null,
        md.quotationDate ? `Quotation Date: ${md.quotationDate}` : null,
        md.revision !== '' ? `Revision: ${md.revision}` : null,
        md.enquiryNumber !== '' ? `Enquiry Number: ${md.enquiryNumber}` : null,
        md.enquiryDate ? `Enquiry Date: ${md.enquiryDate}` : null,
        md.category ? `Category: ${md.category}` : null,
        md.location ? `Location: ${md.location}` : null
      ].filter(Boolean).join(' | '),
      metadata: { type: 'MASTER_DATA', fields: md.fields }
    });

    chunks.push({
      sourceLabel: `Worksheet: ${q.table.sheetName || 'Table 1'} | Summary Totals`,
      section: 'Quotation Summary & Payment Terms',
      worksheetName: q.table.sheetName || 'Table 1',
      rowNumber: q.table.finalRow || q.table.subtotalRow || 1,
      content: [
        `Quotation Financial Summary for ${md.customerName || 'Customer'} (${md.quotationNumber || 'Quotation'}):`,
        `Subtotal: ₹${Number(q.summary.subtotal || 0).toLocaleString('en-IN')}`,
        `Discount: ₹${Number(q.summary.discount || 0).toLocaleString('en-IN')}`,
        `Final Quotation Before GST: ₹${Number(q.summary.finalBeforeGst || 0).toLocaleString('en-IN')}`,
        `GST: ${q.summary.gstNote}`,
        q.table.paymentTerms?.length
          ? `Payment Terms: ${q.table.paymentTerms.map((pt) => pt.text).join(' ; ')}`
          : 'Payment Terms: Not explicitly listed in workbook.'
      ].join('\n'),
      metadata: { type: 'QUOTATION_SUMMARY', summary: q.summary }
    });

    for (const sec of q.table.sections) {
      const secItems = q.table.items.filter((it) => it.roomSection === sec.name);
      const itemLines = secItems.map(
        (it) =>
          `Row ${it.excelRowNumber}: ${it.itemDescription}${it.hsnCode ? ` [HSN ${it.hsnCode}]` : ''} — Qty: ${it.quantity ?? 'N/A'}, Rate: ${it.rate ?? 'N/A'}, Amount: ${typeof it.amount === 'number' ? `₹${it.amount.toLocaleString('en-IN')}` : it.amount ?? 'N/A'}`
      );
      chunks.push({
        sourceLabel: `Worksheet: ${q.table.sheetName || 'Table 1'} | Section: ${sec.name} (Row ${sec.subtotalRow || sec.headerRow})`,
        section: sec.name,
        worksheetName: q.table.sheetName || 'Table 1',
        rowNumber: sec.subtotalRow || sec.headerRow,
        content: `Section ${sec.name} (${sec.itemCount} items) — Section Subtotal: ₹${Number(sec.effectiveSubtotal || 0).toLocaleString('en-IN')}\n${itemLines.join('\n')}`,
        metadata: { type: 'QUOTATION_SECTION', section: sec.name, subtotal: sec.effectiveSubtotal }
      });
    }

    if (q.additionalItems.length) {
      chunks.push({
        sourceLabel: `Worksheet: ${q.additionalItems[0].sourceSheet} | Additional Items`,
        section: 'Additional Items',
        worksheetName: q.additionalItems[0].sourceSheet,
        rowNumber: q.additionalItems[0].excelRowNumber,
        content: `Additional Items (${q.additionalItems[0].sourceSheet}):\n${q.additionalItems
          .map((a) => `- Row ${a.excelRowNumber}: ${a.item} [Status: ${a.status}]`)
          .join('\n')}`,
        metadata: { type: 'ADDITIONAL_ITEMS', count: q.additionalItems.length }
      });
    }

    if (q.addOns.length) {
      chunks.push({
        sourceLabel: `Worksheet: ${q.addOns[0].sourceSheet} | Add Ons`,
        section: 'Add Ons',
        worksheetName: q.addOns[0].sourceSheet,
        rowNumber: q.addOns[0].excelRowNumber,
        content: `Add-On Options (${q.addOns[0].sourceSheet} — unapproved options are NOT included in final quotation total):\n${q.addOns
          .map((a) => `- Row ${a.excelRowNumber}: ${a.item} [Status: ${a.status}]`)
          .join('\n')}`,
        metadata: { type: 'ADD_ONS', count: q.addOns.length }
      });
    }
  } else {
    for (const ws of extracted._fullWorksheets || []) {
      const sampleRows = (ws.rawRows || []).slice(0, 30);
      if (!sampleRows.length) continue;
      chunks.push({
        sourceLabel: `Worksheet: ${ws.name} (Header Row ${ws.headerRowNumber || 1})`,
        section: ws.name,
        worksheetName: ws.name,
        rowNumber: ws.headerRowNumber || 1,
        content: `Worksheet "${ws.name}" (${ws.rawRows.length} rows):\n${sampleRows
          .map((r) =>
            Object.entries(r)
              .filter(([k]) => k !== '__excelRow')
              .map(([k, v]) => `${k}: ${v}`)
              .join(', ')
          )
          .join('\n')}`,
        metadata: { type: 'GENERIC_SHEET', sheetName: ws.name }
      });
    }
  }
  return chunks;
}

function buildPdfChunks(extracted) {
  const chunks = [];
  chunks.push({
    sourceLabel: `PDF Overview (${extracted.pageCount} pages)`,
    section: 'Overview',
    pageNumber: 1,
    content: [
      `Design Document: ${extracted.fileName} (${extracted.pageCount} pages)`,
      extracted.ownerHint ? `Customer Reference: ${extracted.ownerHint}` : null,
      extracted.designCategories.length ? `Design Categories: ${extracted.designCategories.join(', ')}` : null,
      extracted.materialCodes.length ? `Material & Laminate Codes: ${extracted.materialCodes.join(', ')}` : null,
      extracted.renderOptions.length
        ? `Alternative Render Options (kept separate): ${extracted.renderOptions.map((o) => `Page ${o.pageNumber}: ${o.roomCategory} (${o.renderOption})`).join('; ')}`
        : null
    ].filter(Boolean).join('\n'),
    metadata: { type: 'PDF_OVERVIEW', pageCount: extracted.pageCount }
  });

  for (const p of extracted.pages) {
    const label = `Page ${p.pageNumber} | ${p.roomCategory}${p.renderOption ? ` (${p.renderOption})` : ''}`;
    const body = [
      `Page ${p.pageNumber}: ${p.title}`,
      `Category: ${p.roomCategory} | Design Type: ${p.designType}${p.renderOption ? ` | Render Option: ${p.renderOption}` : ''}`,
      p.materialCodes.length ? `Material/Laminate Codes: ${p.materialCodes.join(', ')}` : null,
      p.colours.length ? `Colours: ${p.colours.join(', ')}` : null,
      p.furnitureElements.length ? `Furniture Elements: ${p.furnitureElements.join(', ')}` : null,
      p.lightingDescriptions.length ? `Lighting: ${p.lightingDescriptions.join(', ')}` : null,
      p.text ? `Extracted Content: ${p.text}` : '(Visual 3D / Render page)'
    ].filter(Boolean).join('\n');

    chunks.push({
      sourceLabel: label,
      section: p.roomCategory,
      pageNumber: p.pageNumber,
      content: body,
      metadata: {
        type: 'PDF_PAGE',
        pageNumber: p.pageNumber,
        renderOption: p.renderOption,
        materialCodes: p.materialCodes
      }
    });
  }
  return chunks;
}

function buildFloorPlanChunks(analysis) {
  const chunks = [];
  chunks.push({
    sourceLabel: `${analysis.documentTitle || analysis.fileName} | Overview`,
    section: 'Floor Plan Overview',
    content: [
      `[UNVERIFIED FLOOR PLAN IMAGE INTERPRETATION]`,
      `Document: ${analysis.documentTitle || analysis.fileName}`,
      analysis.customerName ? `Visible Customer: ${analysis.customerName}` : 'Customer: Not visible (unassigned)',
      analysis.propertyCode ? `Property Code: ${analysis.propertyCode}` : null,
      analysis.location ? `Location: ${analysis.location}` : null,
      analysis.revision ? `Revision: ${analysis.revision}` : null,
      analysis.totalAreaSqft ? `Visible Total Area: ${analysis.totalAreaSqft} sq. ft.` : null,
      `Confidence: ${Math.round((analysis.confidence || 0) * 100)}%`,
      analysis.boqAdvisoryNote
    ].filter(Boolean).join('\n'),
    metadata: { type: 'FLOOR_PLAN_OVERVIEW', confidence: analysis.confidence }
  });

  if (analysis.rooms?.length) {
    chunks.push({
      sourceLabel: `${analysis.documentTitle || analysis.fileName} | Room Dimensions`,
      section: 'Room Dimensions',
      content: `Extracted Rooms from ${analysis.documentTitle || analysis.fileName}:\n${analysis.rooms
        .map(
          (r) =>
            `- ${r.name} (${r.roomType}): ${r.dimensionLabel}${r.approxAreaSqft ? ` (~${r.approxAreaSqft} sq.ft)` : ''}${r.isUncertain ? ' [UNCERTAIN — verify manually]' : ''}`
        )
        .join('\n')}`,
      metadata: { type: 'FLOOR_PLAN_ROOMS', roomCount: analysis.rooms.length }
    });
  }
  return chunks;
}

export async function uploadKnowledgeDocument({
  user,
  fileName,
  base64Data,
  mimeType = '',
  projectId = null,
  category = 'AUTO',
  extractedHintText = '',
  autoProcess = true,
  prisma = defaultPrisma
}) {
  const ext = path.extname(String(fileName || '')).toLowerCase();
  if (!ACCEPTED_EXTENSIONS.has(ext)) {
    throw Object.assign(
      new Error(`Unsupported file type "${ext}". Accepted: XLSX, XLS, CSV, PDF, PNG, JPG, JPEG, WEBP.`),
      { status: 400 }
    );
  }

  const check = validateUploadPayload({ fileName, base64Data, mimeType });
  if (!check.valid) {
    throw Object.assign(new Error(check.error || 'Invalid file upload.'), { status: 400 });
  }

  if (projectId) {
    const scoped = await accessibleProject(projectId, user, 'projects', 'VIEW');
    if (!scoped) {
      throw Object.assign(new Error('Access denied: you cannot attach documents to this project.'), { status: 403 });
    }
  }

  const fileHash = crypto.createHash('sha256').update(check.buffer).digest('hex');
  const storedPath = path.join(KNOWLEDGE_UPLOAD_DIR, check.storedFileName);
  fs.writeFileSync(storedPath, check.buffer);

  const existingSameHash = await prisma.knowledgeDocument.count({
    where: { companyId: user.companyId || 'default', fileHash }
  });

  const doc = await prisma.knowledgeDocument.create({
    data: {
      companyId: user.companyId || 'default',
      projectId: projectId || null,
      originalFileName: path.basename(String(fileName || 'document')),
      storedFileName: check.storedFileName,
      mimeType: mimeType || null,
      sizeBytes: check.sizeBytes,
      fileHash,
      category: inferCategoryFromExt(ext, category),
      status: 'UPLOADED',
      version: existingSameHash + 1,
      uploadedById: user.id
    }
  });

  if (autoProcess) {
    return processKnowledgeDocument({ documentId: doc.id, user, extractedHintText, prisma });
  }

  return doc;
}

export async function processKnowledgeDocument({
  documentId,
  user,
  extractedHintText = '',
  prisma = defaultPrisma
}) {
  const doc = await prisma.knowledgeDocument.findUnique({ where: { id: documentId } });
  if (!doc) {
    throw Object.assign(new Error('Knowledge document not found'), { status: 404 });
  }

  await prisma.knowledgeDocument.update({
    where: { id: doc.id },
    data: { status: 'PROCESSING', errorMessage: null }
  });

  try {
    const filePath = path.join(KNOWLEDGE_UPLOAD_DIR, doc.storedFileName);
    if (!fs.existsSync(filePath)) {
      throw new Error('Stored source file is missing from private storage.');
    }
    const buffer = fs.readFileSync(filePath);
    const ext = path.extname(doc.originalFileName).toLowerCase();

    let category = doc.category;
    let extractedText = '';
    let structuredData = {};
    let extractionConfidence = 0.8;
    let pageCount = 0;
    let worksheetCount = 0;
    let warnings = [];
    let customerName = doc.customerName || null;
    let rawChunks = [];
    let needsReview = false;

    if (ext === '.pdf') {
      const pdf = await extractPdfDocument(buffer, doc.originalFileName);
      category = 'DESIGN_PDF';
      extractedText = pdf.extractedText;
      structuredData = {
        ownerHint: pdf.ownerHint,
        designCategories: pdf.designCategories,
        materialCodes: pdf.materialCodes,
        renderOptions: pdf.renderOptions,
        pages: pdf.pages
      };
      extractionConfidence = pdf.extractionConfidence;
      pageCount = pdf.pageCount;
      warnings = pdf.warnings;
      customerName = pdf.ownerHint || customerName;
      rawChunks = buildPdfChunks(pdf);
      if (!doc.projectId) needsReview = true;
    } else if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
      const companyProjects = await prisma.project.findMany({
        where: { companyId: doc.companyId },
        select: { id: true, name: true, location: true, customer: { select: { name: true } } },
        take: 50
      });
      const fp = await analyseFloorPlan({
        buffer,
        fileName: doc.originalFileName,
        mimeType: doc.mimeType || 'image/png',
        extractedHintText,
        existingProjects: companyProjects
      });
      category = 'FLOOR_PLAN';
      extractedText = fp.extractedText;
      structuredData = fp;
      extractionConfidence = fp.confidence;
      pageCount = 1;
      warnings = fp.warnings;
      customerName = fp.customerName || customerName;
      rawChunks = buildFloorPlanChunks(fp);
      // Floor plans ALWAYS require human confirmation before final project/BOQ use
      needsReview = !doc.projectId || fp.uncertainRoomCount > 0 || !fp.hasOwnerIdentity;
    } else {
      const sheet = await extractSpreadsheetDocument(buffer, doc.originalFileName);
      category = sheet.classification.detectedType || 'GENERIC';
      extractedText = sheet.extractedText;
      structuredData = {
        classification: sheet.classification,
        worksheets: sheet.worksheets,
        quotation: sheet.quotation
      };
      extractionConfidence = sheet.extractionConfidence;
      worksheetCount = sheet.worksheetCount;
      warnings = sheet.warnings;
      customerName = sheet.ownerHint || customerName;
      rawChunks = buildSpreadsheetChunks(sheet);
      if (!doc.projectId || (sheet.quotation && (!sheet.quotation.summary.reconciliationPassed || sheet.quotation.reviewItems.length > 0))) {
        needsReview = true;
      }
    }

    // Replace existing chunks atomically
    await prisma.knowledgeChunk.deleteMany({ where: { documentId: doc.id } });

    for (let i = 0; i < rawChunks.length; i++) {
      const ch = rawChunks[i];
      const embedding = await generateEmbeddingVector(ch.content);
      await prisma.knowledgeChunk.create({
        data: {
          documentId: doc.id,
          companyId: doc.companyId,
          projectId: doc.projectId,
          isSharedLibrary: doc.isSharedLibrary,
          chunkIndex: i,
          sourceLabel: ch.sourceLabel,
          section: ch.section || null,
          pageNumber: ch.pageNumber || null,
          worksheetName: ch.worksheetName || null,
          rowNumber: ch.rowNumber || null,
          content: ch.content,
          metadata: ch.metadata || undefined,
          embedding: embedding || undefined
        }
      });
    }

    const finalStatus = needsReview ? 'NEEDS_REVIEW' : 'INDEXED';
    return prisma.knowledgeDocument.update({
      where: { id: doc.id },
      data: {
        category,
        status: finalStatus,
        customerName,
        extractedText,
        structuredData,
        extractionConfidence,
        pageCount,
        worksheetCount,
        warnings,
        errorMessage: null
      },
      include: {
        _count: { select: { chunks: true } }
      }
    });
  } catch (err) {
    await prisma.knowledgeDocument.update({
      where: { id: doc.id },
      data: {
        status: 'FAILED',
        errorMessage: err.message || 'Document processing failed'
      }
    });
    throw err;
  }
}

export async function confirmDocumentProjectAssociation({
  documentId,
  projectId = null,
  isSharedLibrary = false,
  markIndexed = true,
  user,
  prisma = defaultPrisma
}) {
  const doc = await prisma.knowledgeDocument.findUnique({ where: { id: documentId } });
  if (!doc) {
    throw Object.assign(new Error('Knowledge document not found'), { status: 404 });
  }

  if (projectId) {
    const scoped = await accessibleProject(projectId, user, 'projects', 'VIEW');
    if (!scoped) {
      throw Object.assign(new Error('Access denied: target project is not accessible'), { status: 403 });
    }
  }

  const nextStatus = markIndexed ? 'INDEXED' : doc.status;
  const updated = await prisma.$transaction(async (tx) => {
    const d = await tx.knowledgeDocument.update({
      where: { id: doc.id },
      data: {
        projectId: projectId !== undefined ? projectId : doc.projectId,
        isSharedLibrary: Boolean(isSharedLibrary),
        status: nextStatus,
        reviewedById: user.id,
        reviewedAt: new Date()
      }
    });
    await tx.knowledgeChunk.updateMany({
      where: { documentId: doc.id },
      data: {
        projectId: d.projectId,
        isSharedLibrary: d.isSharedLibrary
      }
    });
    return d;
  });

  return updated;
}

export async function listKnowledgeDocuments({ user, permissions, projectId = null, prisma = defaultPrisma }) {
  const companyFilter = permissions.projectScope === 'GLOBAL' ? {} : { companyId: user.companyId || 'default' };

  if (projectId) {
    const scoped = await accessibleProject(projectId, user, 'projects', 'VIEW');
    if (!scoped) {
      throw Object.assign(new Error('Access denied: project not accessible'), { status: 403 });
    }
    return prisma.knowledgeDocument.findMany({
      where: {
        ...companyFilter,
        OR: [{ projectId }, { isSharedLibrary: true }]
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        projectId: true,
        customerName: true,
        isSharedLibrary: true,
        originalFileName: true,
        category: true,
        status: true,
        version: true,
        extractionConfidence: true,
        pageCount: true,
        worksheetCount: true,
        warnings: true,
        errorMessage: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { chunks: true } }
      }
    });
  }

  if (permissions.isAdmin) {
    return prisma.knowledgeDocument.findMany({
      where: companyFilter,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        projectId: true,
        customerName: true,
        isSharedLibrary: true,
        originalFileName: true,
        category: true,
        status: true,
        version: true,
        extractionConfidence: true,
        pageCount: true,
        worksheetCount: true,
        warnings: true,
        errorMessage: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { chunks: true } }
      }
    });
  }

  const scopeWhere = buildProjectScopeWhere(user, permissions.projectScope);
  const authProjects = await prisma.project.findMany({ where: scopeWhere, select: { id: true } });
  const authIds = authProjects.map((p) => p.id);

  return prisma.knowledgeDocument.findMany({
    where: {
      ...companyFilter,
      OR: [
        ...(authIds.length ? [{ projectId: { in: authIds } }] : []),
        { isSharedLibrary: true }
      ]
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      projectId: true,
      customerName: true,
      isSharedLibrary: true,
      originalFileName: true,
      category: true,
      status: true,
      version: true,
      extractionConfidence: true,
      pageCount: true,
      worksheetCount: true,
      warnings: true,
      errorMessage: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { chunks: true } }
    }
  });
}

export async function getKnowledgeDocumentForUser({ documentId, user, permissions, prisma = defaultPrisma }) {
  const doc = await prisma.knowledgeDocument.findUnique({
    where: { id: documentId },
    include: {
      chunks: {
        orderBy: { chunkIndex: 'asc' },
        select: {
          id: true,
          chunkIndex: true,
          sourceLabel: true,
          section: true,
          pageNumber: true,
          worksheetName: true,
          rowNumber: true,
          content: true
        }
      }
    }
  });
  if (!doc) {
    throw Object.assign(new Error('Knowledge document not found'), { status: 404 });
  }
  if (!permissions.isAdmin) {
    if (!doc.isSharedLibrary) {
      if (!doc.projectId) {
        throw Object.assign(new Error('Access denied: document is awaiting administrator review'), { status: 403 });
      }
      const scoped = await accessibleProject(doc.projectId, user, 'projects', 'VIEW');
      if (!scoped) {
        throw Object.assign(new Error('Access denied: you are not authorized to view this document'), { status: 403 });
      }
    }
  }
  return doc;
}

export async function deleteKnowledgeDocument({ documentId, user, prisma = defaultPrisma }) {
  const doc = await prisma.knowledgeDocument.findUnique({ where: { id: documentId } });
  if (!doc) {
    throw Object.assign(new Error('Knowledge document not found'), { status: 404 });
  }
  const filePath = path.join(KNOWLEDGE_UPLOAD_DIR, doc.storedFileName);
  if (fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // ignore fs cleanup error
    }
  }
  await prisma.knowledgeDocument.delete({ where: { id: doc.id } });
  return { deleted: true, id: doc.id, fileName: doc.originalFileName };
}

export async function reindexKnowledgeDocuments({ user, documentId = null, prisma = defaultPrisma }) {
  const where = documentId
    ? { id: documentId }
    : { companyId: user.companyId || 'default', status: { in: ['INDEXED', 'NEEDS_REVIEW', 'FAILED'] } };
  const docs = await prisma.knowledgeDocument.findMany({ where, select: { id: true } });
  const results = [];
  for (const d of docs) {
    try {
      const processed = await processKnowledgeDocument({ documentId: d.id, user, prisma });
      results.push({ id: d.id, status: processed.status });
    } catch (err) {
      results.push({ id: d.id, status: 'FAILED', error: err.message });
    }
  }
  return { reindexedCount: results.length, results };
}
