import zlib from 'zlib';
import { inspectWorkbook } from './crmSheetService.js';

const DESIGN_CATEGORY_RULES = [
  { pattern: /tv\s*unit|entertainment\s*unit|media\s*wall/i, category: 'TV Unit' },
  { pattern: /sofa\s*back|living\s*room|living\s*area/i, category: 'Sofa Back Wall / Living' },
  { pattern: /shoe\s*rack|wall\s*partition|foyer/i, category: 'Shoe Rack & Partition' },
  { pattern: /kitchen|modular\s*kitchen|crockery|pantry/i, category: 'Kitchen' },
  { pattern: /master\s*bedroom|mbr\b/i, category: 'Master Bedroom' },
  { pattern: /bedroom\s*[-–]?\s*0?2|guest\s*bedroom|kids\s*bedroom/i, category: 'Bedroom 2' },
  { pattern: /bedroom\s*[-–]?\s*0?3/i, category: 'Bedroom 3' },
  { pattern: /vanity|wash\s*basin|bathroom|toilet/i, category: 'Vanity' },
  { pattern: /wardrobe|closet|dressing/i, category: 'Wardrobe' },
  { pattern: /dining/i, category: 'Dining' },
  { pattern: /utility/i, category: 'Utility' },
  { pattern: /balcony|sit[-\s]?out/i, category: 'Balcony' }
];

const MATERIAL_CODE_REGEX = /\b((?:UL|DC|SF|MR|GL|LM|VT|AC)\s*\d{3,4}(?:\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)?|\d{4}\s*(?:FU|SF|GL|MT|MR|DC|UL)(?:\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)?)\b/g;

const FURNITURE_REGEX = /\b(tv\s*unit|sofa|wardrobe|bed|side\s*table|study\s*table|dresser|vanity|shoe\s*rack|partition|island|tall\s*unit|loft|overhead\s*cabinet|base\s*unit|crockery\s*unit|console|jhoola|mirror|countertop)\b/gi;

const LIGHTING_REGEX = /\b(cove\s*light(?:ing)?|profile\s*light(?:ing)?|strip\s*light(?:ing)?|spot\s*light(?:s)?|pendant|chandelier|warm\s*white|3000k|4000k|backlit|led\s*strip|false\s*ceiling)\b/gi;

const COLOUR_REGEX = /\b(sepia\s*beige|off\s*white|pastel\s*green|warm\s*ivory|charcoal|muted\s*bronze|walnut|teak|oak|grey|gray|beige|cream|sage|gold|champagne|matte\s*black|white)\b/gi;

function unescapePdfString(str) {
  return str
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

function extractTextFromPdfStream(streamStr) {
  const parts = [];
  // Match BT ... ET blocks or direct Tj / TJ operators
  const tjMatches = streamStr.matchAll(/\(((?:\\.|[^\\()])*)\)\s*Tj/g);
  for (const m of tjMatches) {
    const t = unescapePdfString(m[1]).trim();
    if (t) parts.push(t);
  }
  const tjArrMatches = streamStr.matchAll(/\[([\s\S]*?)\]\s*TJ/g);
  for (const m of tjArrMatches) {
    const inner = [...m[1].matchAll(/\(((?:\\.|[^\\()])*)\)/g)]
      .map((s) => unescapePdfString(s[1]))
      .join('');
    if (inner.trim()) parts.push(inner.trim());
  }
  return parts.join('\n');
}

/**
 * Portable, zero-native-dependency PDF parser that extracts page count and text per page
 * from uncompressed or FlateDecode PDF content streams.
 */
export function parsePdfPagesFromBuffer(buffer) {
  const latin = buffer.toString('latin1');
  if (!latin.startsWith('%PDF')) {
    throw new Error('Invalid PDF file: missing %PDF header.');
  }

  // Parse numbered PDF objects: "<num> <gen> obj ... endobj"
  const objRegex = /(\d+)\s+(\d+)\s+obj\b([\s\S]*?)endobj/g;
  const objects = new Map();
  let match;
  while ((match = objRegex.exec(latin)) !== null) {
    objects.set(Number(match[1]), match[3]);
  }

  // Collect Page objects in order (excluding /Type /Pages)
  const pageObjects = [];
  for (const [objNum, body] of objects.entries()) {
    if (/\/Type\s*\/Page\b/.test(body) && !/\/Type\s*\/Pages\b/.test(body)) {
      pageObjects.push({ objNum, body });
    }
  }
  pageObjects.sort((a, b) => a.objNum - b.objNum);

  const decodeStreamObj = (objBody) => {
    const sIdx = objBody.indexOf('stream');
    const eIdx = objBody.lastIndexOf('endstream');
    if (sIdx === -1 || eIdx === -1 || eIdx <= sIdx) return '';
    let start = sIdx + 6;
    if (objBody[start] === '\r' && objBody[start + 1] === '\n') start += 2;
    else if (objBody[start] === '\n' || objBody[start] === '\r') start += 1;
    const rawSlice = objBody.slice(start, eIdx);
    const rawBuf = Buffer.from(rawSlice, 'latin1');
    if (/\/Filter\s*\/FlateDecode/.test(objBody)) {
      try {
        return zlib.inflateSync(rawBuf).toString('latin1');
      } catch {
        return rawSlice;
      }
    }
    return rawSlice;
  };

  const pages = pageObjects.map((p, idx) => {
    const contentRefs = [];
    const singleRef = p.body.match(/\/Contents\s+(\d+)\s+\d+\s+R/);
    if (singleRef) {
      contentRefs.push(Number(singleRef[1]));
    } else {
      const arrayRef = p.body.match(/\/Contents\s*\[([\s\S]*?)\]/);
      if (arrayRef) {
        for (const r of arrayRef[1].matchAll(/(\d+)\s+\d+\s+R/g)) {
          contentRefs.push(Number(r[1]));
        }
      }
    }

    const texts = [];
    for (const ref of contentRefs) {
      const targetBody = objects.get(ref);
      if (!targetBody) continue;
      const decoded = decodeStreamObj(targetBody);
      const extracted = extractTextFromPdfStream(decoded);
      if (extracted) texts.push(extracted);
    }

    const hasImages = /\/XObject\b|\/Image\b/.test(p.body);
    return {
      pageNumber: idx + 1,
      rawText: texts.join('\n').trim(),
      hasVisualContent: hasImages || texts.join('').trim().length < 40
    };
  });

  // Fallback if PDF uses object streams (PDF 1.5+) where /Type /Page wasn't directly matched
  if (pages.length === 0) {
    const countMatch = latin.match(/\/Type\s*\/Pages[\s\S]*?\/Count\s+(\d+)/);
    const pageCount = countMatch ? Number(countMatch[1]) : 1;
    const fallbackText = extractTextFromPdfStream(latin);
    for (let i = 1; i <= Math.min(pageCount, 200); i++) {
      pages.push({
        pageNumber: i,
        rawText: i === 1 ? fallbackText : '',
        hasVisualContent: true
      });
    }
  }

  return pages;
}

function detectPageMetadata(page) {
  const text = page.rawText || '';
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const title = lines[0] || `Page ${page.pageNumber}`;

  let roomCategory = 'General Design';
  for (const rule of DESIGN_CATEGORY_RULES) {
    if (rule.pattern.test(text)) {
      roomCategory = rule.category;
      break;
    }
  }

  let designType = 'Design Presentation';
  if (/render/i.test(text)) designType = '3D Render';
  else if (/3d/i.test(text)) designType = '3D View';
  else if (/elevation|working\s*drawing|dimension/i.test(text)) designType = 'Technical Drawing';
  else if (/plan|layout/i.test(text)) designType = 'Layout Plan';

  const optMatch = text.match(/\b(option\s*[-–]?\s*\d+|render\s*option\s*\d+|alt(?:ernative)?\s*\d+)\b/i);
  const renderOption = optMatch ? optMatch[1].replace(/\s+/g, ' ').trim() : null;

  const materialCodes = Array.from(new Set([...text.matchAll(MATERIAL_CODE_REGEX)].map((m) => m[1].trim())));
  const furnitureElements = Array.from(new Set([...text.matchAll(FURNITURE_REGEX)].map((m) => m[1].trim())));
  const lightingDescriptions = Array.from(new Set([...text.matchAll(LIGHTING_REGEX)].map((m) => m[1].trim())));
  const colours = Array.from(new Set([...text.matchAll(COLOUR_REGEX)].map((m) => m[1].trim())));

  return {
    pageNumber: page.pageNumber,
    title,
    roomCategory,
    designType,
    renderOption,
    materialCodes,
    furnitureElements,
    lightingDescriptions,
    colours,
    text,
    hasVisualContent: page.hasVisualContent,
    extractionMode: text.length >= 15 ? 'TEXT' : 'VISUAL_PLACEHOLDER'
  };
}

export async function extractPdfDocument(buffer, fileName = 'document.pdf') {
  const rawPages = parsePdfPagesFromBuffer(buffer);
  const pages = rawPages.map(detectPageMetadata);

  // Detect customer/owner hint from filename or first page
  let ownerHint = null;
  const nameFromFile = fileName.match(/\b((?:Mr|Mrs|Ms|Dr)\.?\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/);
  if (nameFromFile) {
    ownerHint = nameFromFile[1].trim();
  } else if (pages[0]?.text) {
    const nameFromPage = pages[0].text.match(/\b((?:Mr|Mrs|Ms|Dr)\.?\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/);
    if (nameFromPage) ownerHint = nameFromPage[1].trim();
  }

  const allMaterialCodes = Array.from(new Set(pages.flatMap((p) => p.materialCodes)));
  const designCategories = Array.from(new Set(pages.map((p) => p.roomCategory).filter((c) => c !== 'General Design')));
  const renderOptions = pages
    .filter((p) => p.renderOption)
    .map((p) => ({
      pageNumber: p.pageNumber,
      roomCategory: p.roomCategory,
      renderOption: p.renderOption,
      title: p.title,
      materialCodes: p.materialCodes
    }));

  const visualOnlyPages = pages.filter((p) => p.extractionMode === 'VISUAL_PLACEHOLDER').length;
  const extractionConfidence =
    pages.length === 0 ? 0 : Math.max(0.35, Math.round(((pages.length - visualOnlyPages * 0.4) / pages.length) * 100) / 100);

  const warnings = [];
  if (visualOnlyPages > 0) {
    warnings.push(`${visualOnlyPages} page(s) contain primarily visual/3D render content with minimal machine-readable text.`);
  }
  if (renderOptions.length > 1) {
    warnings.push(`Multiple render options (${renderOptions.length}) detected; kept strictly separate until customer/admin approval.`);
  }

  const fullText = pages
    .map((p) => `[Page ${p.pageNumber} — ${p.title} (${p.roomCategory}${p.renderOption ? ` | ${p.renderOption}` : ''})]\n${p.text || '(Visual design page)'}`)
    .join('\n\n');

  return {
    fileName,
    pageCount: pages.length,
    ownerHint,
    designCategories,
    materialCodes: allMaterialCodes,
    renderOptions,
    pages,
    extractedText: fullText,
    extractionConfidence,
    warnings
  };
}

export async function extractSpreadsheetDocument(buffer, fileName = 'workbook.xlsx') {
  const inspected = await inspectWorkbook(buffer, fileName);
  const warnings = [...(inspected.quotation?.warnings || [])];
  const textParts = [];

  if (inspected.quotation) {
    const q = inspected.quotation;
    const md = q.masterData;
    textParts.push(
      `[Master Data] Customer: ${md.customerName || 'Unknown'} | Mobile: ${md.mobile || 'N/A'} | Address: ${md.address || 'N/A'} | Quotation: ${md.quotationNumber || 'N/A'} | Date: ${md.quotationDate || 'N/A'} | Revision: ${md.revision || 'N/A'} | Enquiry: ${md.enquiryNumber || 'N/A'}`
    );
    textParts.push(
      `[Quotation Totals] Subtotal: ₹${Number(q.summary.subtotal || 0).toLocaleString('en-IN')} | Discount: ₹${Number(q.summary.discount || 0).toLocaleString('en-IN')} | Final Before GST: ₹${Number(q.summary.finalBeforeGst || 0).toLocaleString('en-IN')} | ${q.summary.gstNote}`
    );
    for (const sec of q.table.sections) {
      textParts.push(
        `[Section: ${sec.name}] Items: ${sec.itemCount} | Subtotal: ₹${Number(sec.effectiveSubtotal || 0).toLocaleString('en-IN')}`
      );
    }
  } else {
    for (const ws of inspected._fullWorksheets || []) {
      textParts.push(`[Worksheet: ${ws.name}] Headers: ${(ws.headers || []).join(', ')} | Rows: ${(ws.rawRows || []).length}`);
    }
  }

  return {
    fileName,
    worksheetCount: inspected.worksheetCount,
    classification: inspected.classification,
    worksheets: inspected.worksheets,
    quotation: inspected.quotation,
    ownerHint: inspected.quotation?.masterData?.customerName || null,
    extractedText: textParts.join('\n'),
    extractionConfidence: inspected.classification.confidence,
    warnings,
    _fullWorksheets: inspected._fullWorksheets
  };
}
