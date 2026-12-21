import ExcelJS from 'exceljs';
import { normalizeEmail, normalizePhone } from '../utils/normalize.js';

export const IMPORT_TYPES = [
  'CRM_LEADS',
  'CUSTOMERS',
  'QUOTATION',
  'BOM',
  'BOQ',
  'MATERIAL_CATALOGUE',
  'ADD_ONS',
  'GENERIC'
];

export const SHEET_HEADER_ALIASES = {
  full_name: 'name',
  'full name': 'name',
  name: 'name',
  'lead name': 'name',
  'client name': 'name',
  'customer name': 'name',
  customer_name: 'name',
  email: 'email',
  'email address': 'email',
  work_email: 'email',
  phone: 'phone',
  'phone number': 'phone',
  phone_number: 'phone',
  mobile: 'phone',
  'mobile number': 'phone',
  'mobile no': 'phone',
  'mobile no.': 'phone',
  'mobile #': 'phone',
  contact: 'phone',
  city: 'city',
  location: 'city',
  address: 'propertyAddress',
  'property address': 'propertyAddress',
  property_type: 'propertyType',
  'property type': 'propertyType',
  property: 'propertyType',
  area: 'areaSqft',
  'area sqft': 'areaSqft',
  'area (sqft)': 'areaSqft',
  'area in sq. ft.': 'areaSqft',
  area_sqft: 'areaSqft',
  'estimated area': 'areaSqft',
  budget: 'budget',
  'target budget': 'budget',
  'target budget (₹)': 'budget',
  'target budget (inr)': 'budget',
  'estimated budget': 'budget',
  'estimated budget (₹)': 'budget',
  source: 'source',
  'lead source': 'source',
  platform: 'sourcePlatform',
  'source platform': 'sourcePlatform',
  campaign: 'campaign',
  priority: 'priority',
  stage: 'stage',
  status: 'stage',
  assigned_to: 'assignedTo',
  'assigned to': 'assignedTo',
  'assigned executive': 'assignedTo',
  'assigned person': 'assignedTo',
  'handled by': 'assignedTo',
  follow_up: 'followUpDate',
  'follow-up': 'followUpDate',
  'follow-up date': 'followUpDate',
  'next follow-up': 'followUpDate',
  'next follow up': 'followUpDate',
  'next follow - p': 'followUpDate',
  'next follow-up date': 'followUpDate',
  'next followup': 'followUpDate',
  notes: 'notes',
  remarks: 'notes',
  'property address & notes': 'notes',
  comments: 'notes'
};

const VALID_STAGES = new Set([
  'NEW', 'CONTACTED', 'SITE_VISIT_SCHEDULED', 'SITE_VISIT_COMPLETED',
  'QUALIFIED', 'QUOTATION_SENT', 'NEGOTIATION', 'WON', 'CONVERTED', 'LOST'
]);
const VALID_PRIORITIES = new Set(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);

const SPECIAL_VALUE_REGEX = /^(lumsum|lumpsum|lump\s*sum|tbd|on\s+actuals?|as\s+per\s+actuals?|complimentary|included|free|na|n\/a|-|—|–)$/i;

const KNOWN_TABLE_HEADER_TOKENS = [
  'full name', 'name', 'email', 'phone', 'mobile', 'mobile number', 'mobile no', 'mobile no.',
  'city', 'budget', 'stage', 'priority', 'assigned to', 'remarks', 'next follow-up',
  'item description', 'description', 'particulars', 'hsn', 'hsn code', 'length', 'height',
  'width', 'qty', 'quantity', 'sqft', 'sq.ft', 'rate', 'amount', 'unit', 'total',
  'material', 'sku', 'brand', 'thickness', 'wastage', 'category', 'status', 'room', 'section', 'sl', 's.no', 'sr no'
];

const MASTER_DATA_KEYS = new Map([
  ['customer name', 'customerName'],
  ['client name', 'customerName'],
  ['name', 'customerName'],
  ['address', 'address'],
  ['site address', 'address'],
  ['property address', 'address'],
  ['mobile', 'mobile'],
  ['mobile no', 'mobile'],
  ['mobile number', 'mobile'],
  ['phone', 'mobile'],
  ['phone no', 'mobile'],
  ['contact', 'mobile'],
  ['contact no', 'mobile'],
  ['email', 'email'],
  ['email id', 'email'],
  ['email address', 'email'],
  ['quotation number', 'quotationNumber'],
  ['quotation no', 'quotationNumber'],
  ['quote no', 'quotationNumber'],
  ['quote number', 'quotationNumber'],
  ['quotation date', 'quotationDate'],
  ['quote date', 'quotationDate'],
  ['date', 'quotationDate'],
  ['revision', 'revision'],
  ['rev', 'revision'],
  ['revision no', 'revision'],
  ['enquiry number', 'enquiryNumber'],
  ['enquiry no', 'enquiryNumber'],
  ['inquiry number', 'enquiryNumber'],
  ['enquiry date', 'enquiryDate'],
  ['inquiry date', 'enquiryDate'],
  ['category', 'category'],
  ['location', 'location'],
  ['project location', 'location'],
  ['payment terms', 'paymentTerms'],
  ['gst', 'gstNote']
]);

function colIndexToLetter(colIndex) {
  let n = colIndex;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters || 'A';
}

export function extractCellValue(rawVal) {
  if (rawVal === null || rawVal === undefined) {
    return { text: '', numeric: null, isFormula: false, formula: null, isSpecial: false };
  }
  if (typeof rawVal === 'number') {
    if (!Number.isFinite(rawVal)) {
      return { text: '', numeric: null, isFormula: false, formula: null, isSpecial: false };
    }
    return { text: String(rawVal), numeric: rawVal, isFormula: false, formula: null, isSpecial: false };
  }
  if (rawVal instanceof Date) {
    const dd = String(rawVal.getDate()).padStart(2, '0');
    const mm = String(rawVal.getMonth() + 1).padStart(2, '0');
    const yyyy = rawVal.getFullYear();
    return { text: `${dd}.${mm}.${yyyy}`, numeric: null, isFormula: false, formula: null, isSpecial: false };
  }
  if (typeof rawVal === 'object') {
    if (rawVal.formula !== undefined || rawVal.sharedFormula !== undefined) {
      const res = rawVal.result;
      if (res && typeof res === 'object' && res.error) {
        return { text: String(res.error), numeric: null, isFormula: true, formula: rawVal.formula || null, isSpecial: true };
      }
      const inner = extractCellValue(res);
      return { ...inner, isFormula: true, formula: rawVal.formula || null };
    }
    if (rawVal.text !== undefined) {
      return extractCellValue(String(rawVal.text));
    }
    if (Array.isArray(rawVal.richText)) {
      const joined = rawVal.richText.map((r) => r.text || '').join('');
      return extractCellValue(joined);
    }
    if (rawVal.error) {
      return { text: String(rawVal.error), numeric: null, isFormula: false, formula: null, isSpecial: true };
    }
  }
  const text = String(rawVal).trim();
  if (!text) return { text: '', numeric: null, isFormula: false, formula: null, isSpecial: false };
  if (SPECIAL_VALUE_REGEX.test(text)) {
    return { text, numeric: null, isFormula: false, formula: null, isSpecial: true };
  }
  const cleanedNum = text.replace(/[₹,\s]/g, '');
  if (/^-?\d+(\.\d+)?$/.test(cleanedNum)) {
    const num = Number(cleanedNum);
    if (Number.isFinite(num)) {
      return { text, numeric: num, isFormula: false, formula: null, isSpecial: false };
    }
  }
  return { text, numeric: null, isFormula: false, formula: null, isSpecial: false };
}

function cellToString(val) {
  return extractCellValue(val).text;
}

function parseNumberSafe(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, val);
  const text = String(val || '').trim();
  if (!text || SPECIAL_VALUE_REGEX.test(text)) return 0;
  const cleaned = text.replace(/[^\d.]/g, '');
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

function preserveOrNumber(cell) {
  if (!cell || !cell.text) return null;
  if (cell.isSpecial) return cell.text;
  if (cell.numeric !== null) return cell.numeric;
  return cell.text;
}

function normalizeHeaderKey(label) {
  return String(label || '')
    .toLowerCase()
    .replace(/[:*]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function classifyHeaderTarget(label) {
  const normalized = normalizeHeaderKey(label);
  if (SHEET_HEADER_ALIASES[normalized]) return SHEET_HEADER_ALIASES[normalized];
  if (/^remarks(?:\s+as\s+on)?\b/.test(normalized)) return 'notes';
  if (/^next\s*follow/.test(normalized)) return 'followUpDate';
  if (/^(assigned|handled)\b/.test(normalized)) return 'assignedTo';
  return null;
}

function extractWorksheetGrid(ws) {
  const maxRow = Math.min(ws.rowCount || 0, 2000);
  const maxCol = Math.min(Math.max(ws.columnCount || 0, 15), 50);
  const rows = [];

  for (let r = 1; r <= maxRow; r++) {
    const row = ws.getRow(r);
    const cells = [];
    let nonEmptyCount = 0;
    for (let c = 1; c <= maxCol; c++) {
      const excelCell = row.getCell(c);
      const parsed = extractCellValue(excelCell.value);
      const coord = `${colIndexToLetter(c)}${r}`;
      if (parsed.text) nonEmptyCount += 1;
      cells.push({
        col: c,
        coord,
        ...parsed
      });
    }
    if (nonEmptyCount > 0) {
      // Trim trailing empty cells for cleanliness, keeping column indices intact
      let lastNonEmpty = cells.length - 1;
      while (lastNonEmpty >= 0 && !cells[lastNonEmpty].text) lastNonEmpty -= 1;
      rows.push({
        rowNumber: r,
        nonEmptyCount,
        cells: cells.slice(0, lastNonEmpty + 1)
      });
    }
  }

  return {
    name: ws.name || 'Sheet1',
    state: ws.state || 'visible',
    isHidden: ws.state === 'hidden' || ws.state === 'veryHidden',
    rowCount: ws.rowCount || rows.length,
    columnCount: ws.columnCount || 0,
    mergedCells: Array.isArray(ws.model?.merges) ? ws.model.merges : [],
    rows
  };
}

function detectSheetStructure(sheetGrid, forcedHeaderRow = null) {
  const rows = sheetGrid.rows || [];
  if (!rows.length) {
    return {
      layoutType: 'EMPTY',
      headerRowNumber: null,
      headers: [],
      rawRows: [],
      keyValuePairs: []
    };
  }

  // Check if forced header row is supplied
  if (forcedHeaderRow && Number(forcedHeaderRow) > 0) {
    const headerEntry = rows.find((r) => r.rowNumber === Number(forcedHeaderRow));
    if (headerEntry) {
      return buildTableFromHeaderRow(sheetGrid, headerEntry);
    }
  }

  // Scan first 20 rows (or up to 25 Excel rows) to score candidate header rows vs key-value layout
  const scanRows = rows.filter((r) => r.rowNumber <= 25).slice(0, 20);
  let bestHeaderRow = null;
  let bestScore = -1;
  let kvMatches = 0;

  for (const r of scanRows) {
    const texts = r.cells.map((c) => normalizeHeaderKey(c.text)).filter(Boolean);
    if (texts.length >= 2) {
      const firstKey = texts[0];
      if (MASTER_DATA_KEYS.has(firstKey) && texts.length <= 5) {
        kvMatches += 1;
      }
    }

    // Header row scoring
    let score = 0;
    let matchedTokens = 0;
    let numericCells = 0;
    for (const c of r.cells) {
      if (!c.text) continue;
      if (c.numeric !== null) {
        numericCells += 1;
        continue;
      }
      const norm = normalizeHeaderKey(c.text);
      const isKnown = KNOWN_TABLE_HEADER_TOKENS.some(
        (tok) => norm === tok || norm.includes(tok)
      );
      if (isKnown) {
        matchedTokens += 1;
        score += 4;
      } else if (norm.length >= 2 && norm.length <= 35) {
        score += 0.6;
      }
    }
    if (matchedTokens >= 2) score += 6;
    if (matchedTokens >= 4) score += 10;
    if (numericCells > matchedTokens && matchedTokens < 2) score -= 5;
    if (r.nonEmptyCount < 2) score -= 5;

    if (score > bestScore && (matchedTokens >= 2 || r.nonEmptyCount >= 3)) {
      bestScore = score;
      bestHeaderRow = r;
    }
  }

  const sheetNameLower = sheetGrid.name.toLowerCase();
  const isMasterLike =
    sheetNameLower.includes('master') ||
    sheetNameLower.includes('summary') ||
    (kvMatches >= 3 && bestScore < 14);

  if (isMasterLike && kvMatches >= 2) {
    const kvPairs = extractKeyValuePairs(sheetGrid);
    return {
      layoutType: 'KEY_VALUE',
      headerRowNumber: null,
      headers: ['Field', 'Value', 'Source Cell'],
      rawRows: kvPairs.map((kv) => ({ Field: kv.label, Value: kv.value, 'Source Cell': kv.cell })),
      keyValuePairs: kvPairs
    };
  }

  if (bestHeaderRow && bestScore >= 4) {
    return buildTableFromHeaderRow(sheetGrid, bestHeaderRow);
  }

  // Fallback: treat first non-empty row with >=2 cells as header, or key-value if <=2 cols
  const firstMulti = rows.find((r) => r.nonEmptyCount >= 2) || rows[0];
  if (firstMulti && firstMulti.nonEmptyCount <= 2 && kvMatches >= 1) {
    const kvPairs = extractKeyValuePairs(sheetGrid);
    return {
      layoutType: 'KEY_VALUE',
      headerRowNumber: null,
      headers: ['Field', 'Value', 'Source Cell'],
      rawRows: kvPairs.map((kv) => ({ Field: kv.label, Value: kv.value, 'Source Cell': kv.cell })),
      keyValuePairs: kvPairs
    };
  }

  return buildTableFromHeaderRow(sheetGrid, firstMulti);
}

function buildTableFromHeaderRow(sheetGrid, headerEntry) {
  if (!headerEntry) {
    return { layoutType: 'EMPTY', headerRowNumber: null, headers: [], rawRows: [], keyValuePairs: [] };
  }
  const maxCol = Math.max(
    headerEntry.cells.length,
    ...sheetGrid.rows.filter((r) => r.rowNumber > headerEntry.rowNumber).map((r) => r.cells.length)
  );
  const headers = [];
  for (let i = 0; i < maxCol; i++) {
    const hText = headerEntry.cells[i]?.text?.trim();
    headers.push(hText || `Column_${i + 1}`);
  }
  while (headers.length && headers[headers.length - 1].startsWith('Column_')) {
    const colIdx = headers.length - 1;
    const hasData = sheetGrid.rows.some(
      (r) => r.rowNumber > headerEntry.rowNumber && r.cells[colIdx]?.text
    );
    if (!hasData) headers.pop();
    else break;
  }

  const rawRows = [];
  for (const r of sheetGrid.rows) {
    if (r.rowNumber <= headerEntry.rowNumber) continue;
    const obj = { __excelRow: r.rowNumber };
    let hasValue = false;
    headers.forEach((h, idx) => {
      const val = r.cells[idx]?.text ?? '';
      if (val) hasValue = true;
      obj[h] = val;
    });
    if (hasValue) rawRows.push(obj);
  }

  return {
    layoutType: 'TABLE',
    headerRowNumber: headerEntry.rowNumber,
    headers,
    rawRows,
    keyValuePairs: []
  };
}

function extractKeyValuePairs(sheetGrid) {
  const pairs = [];
  for (const r of sheetGrid.rows) {
    const nonEmpty = r.cells.filter((c) => c.text);
    if (!nonEmpty.length) continue;

    // Scan left-to-right for label cells followed by value cells (handles split mobile numbers across adjacent cells!)
    let i = 0;
    while (i < nonEmpty.length) {
      const cell = nonEmpty[i];
      const norm = normalizeHeaderKey(cell.text);
      const mappedKey = MASTER_DATA_KEYS.get(norm) || null;

      if (mappedKey) {
        const valueCells = [];
        let j = i + 1;
        while (j < nonEmpty.length) {
          const nextCell = nonEmpty[j];
          const nextNorm = normalizeHeaderKey(nextCell.text);
          // Stop if next cell is another known label
          if (MASTER_DATA_KEYS.has(nextNorm)) break;
          // For mobile/phone, combine adjacent prefix + digits (e.g. "+91-" and "8050085205")
          if (mappedKey === 'mobile') {
            valueCells.push(nextCell);
            j += 1;
            continue;
          }
          // Otherwise take value cell (and if adjacent cell looks like continuation before another key, include if <= 2 cells and no gap > 1 col)
          valueCells.push(nextCell);
          j += 1;
          if (j < nonEmpty.length && nonEmpty[j].col - nextCell.col > 1) break;
        }
        const combinedVal =
          mappedKey === 'mobile'
            ? valueCells
                .map((c) => c.text)
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim()
            : valueCells.map((c) => c.text).join(', ').trim();

        pairs.push({
          key: mappedKey,
          label: cell.text.replace(/:$/, '').trim(),
          value: combinedVal,
          cell: valueCells.length ? valueCells.map((c) => c.coord).join('+') : cell.coord,
          labelCell: cell.coord,
          sheet: sheetGrid.name,
          rowNumber: r.rowNumber
        });
        i = j;
      } else {
        // Generic two-column key-value fallback
        if (nonEmpty.length === 2 && i === 0) {
          pairs.push({
            key: norm,
            label: cell.text.replace(/:$/, '').trim(),
            value: nonEmpty[1].text,
            cell: nonEmpty[1].coord,
            labelCell: cell.coord,
            sheet: sheetGrid.name,
            rowNumber: r.rowNumber
          });
          break;
        }
        i += 1;
      }
    }
  }
  return pairs;
}

export function classifyWorkbook(worksheetSummaries, fileName = '') {
  const lowerName = String(fileName || '').toLowerCase();
  const sheetNames = worksheetSummaries.map((w) => w.name.toLowerCase());
  const allHeaders = worksheetSummaries.flatMap((w) => (w.headers || []).map(normalizeHeaderKey));
  const allKvKeys = worksheetSummaries.flatMap((w) => (w.keyValuePairs || []).map((kv) => kv.key));

  const hasQuoteMeta =
    allKvKeys.includes('quotationNumber') ||
    allKvKeys.includes('enquiryNumber') ||
    allKvKeys.includes('revision') ||
    lowerName.includes('quote') ||
    lowerName.includes('quotation') ||
    lowerName.includes('proposal');

  const hasQuoteTableHeaders =
    allHeaders.some((h) => h.includes('item description') || h.includes('particulars') || h === 'description') &&
    allHeaders.some((h) => h.includes('rate') || h.includes('amount') || h.includes('hsn'));

  if (hasQuoteMeta || (hasQuoteTableHeaders && (sheetNames.some((s) => s.includes('master') || s.includes('table') || s.includes('add on')) || worksheetSummaries.length >= 2))) {
    return {
      detectedType: 'QUOTATION',
      confidence: hasQuoteMeta && hasQuoteTableHeaders ? 0.96 : 0.85,
      requiresConfirmation: !(hasQuoteMeta && hasQuoteTableHeaders),
      reason: 'Detected quotation metadata and/or structured room-wise item pricing table.'
    };
  }

  const hasBomHeaders =
    allHeaders.some((h) => h.includes('wastage') || h.includes('base qty') || h.includes('final qty') || h.includes('material name')) &&
    allHeaders.some((h) => h.includes('sku') || h.includes('thickness') || h.includes('unit'));
  if (hasBomHeaders || lowerName.includes('bom')) {
    return {
      detectedType: 'BOM',
      confidence: 0.88,
      requiresConfirmation: false,
      reason: 'Detected Bill of Materials columns (material, wastage, quantity).'
    };
  }

  if (hasQuoteTableHeaders || lowerName.includes('boq')) {
    return {
      detectedType: 'BOQ',
      confidence: 0.86,
      requiresConfirmation: false,
      reason: 'Detected Bill of Quantities columns (description, quantity, rate, amount).'
    };
  }

  const hasMaterialCatalogue =
    allHeaders.some((h) => h.includes('sku') || h.includes('swatch') || h.includes('unit price')) &&
    allHeaders.some((h) => h.includes('category') || h.includes('brand'));
  if (hasMaterialCatalogue) {
    return {
      detectedType: 'MATERIAL_CATALOGUE',
      confidence: 0.85,
      requiresConfirmation: false,
      reason: 'Detected Material Catalogue columns (SKU, brand, category, unit price).'
    };
  }

  const mappedLeadTargets = new Set(allHeaders.map(classifyHeaderTarget).filter(Boolean));
  const hasLeadHeaders =
    mappedLeadTargets.has('name') &&
    (mappedLeadTargets.has('email') || mappedLeadTargets.has('phone'));
  const hasLeadSpecific = ['stage', 'source', 'campaign', 'followUpDate', 'assignedTo', 'notes']
    .some((target) => mappedLeadTargets.has(target));

  if (hasLeadHeaders && (hasLeadSpecific || !lowerName.includes('customer'))) {
    return {
      detectedType: 'CRM_LEADS',
      confidence: hasLeadSpecific ? 0.94 : 0.82,
      requiresConfirmation: !hasLeadSpecific,
      reason: 'Detected CRM lead table headers (name, contact, stage/source).'
    };
  }

  if (hasLeadHeaders && lowerName.includes('customer')) {
    return {
      detectedType: 'CUSTOMERS',
      confidence: 0.82,
      requiresConfirmation: true,
      reason: 'Detected customer directory headers.'
    };
  }

  if (sheetNames.every((s) => s.includes('add on') || s.includes('addon') || s.includes('scope'))) {
    return {
      detectedType: 'ADD_ONS',
      confidence: 0.8,
      requiresConfirmation: true,
      reason: 'Detected additional scope / add-ons sheet.'
    };
  }

  return {
    detectedType: 'GENERIC',
    confidence: 0.5,
    requiresConfirmation: true,
    reason: 'Could not definitively classify workbook; manual confirmation recommended.'
  };
}

function parseQuotationTableSheet(sheetGrid, forcedHeaderRow = null) {
  const rows = sheetGrid.rows || [];
  let headerRow = null;

  if (forcedHeaderRow) {
    headerRow = rows.find((r) => r.rowNumber === Number(forcedHeaderRow)) || null;
  }
  if (!headerRow) {
    for (const r of rows.filter((row) => row.rowNumber <= 25)) {
      const texts = r.cells.map((c) => normalizeHeaderKey(c.text));
      const hasDesc = texts.some((t) => t.includes('description') || t.includes('particulars') || t === 'item');
      const hasAmountOrRate = texts.some((t) => t.includes('rate') || t.includes('amount') || t.includes('hsn') || t.includes('qty') || t.includes('quantity'));
      if (hasDesc && hasAmountOrRate) {
        headerRow = r;
        break;
      }
    }
  }

  if (!headerRow) {
    return {
      sheetName: sheetGrid.name,
      headerRowNumber: null,
      sections: [],
      items: [],
      subtotal: null,
      discount: null,
      finalBeforeGst: null,
      gstNote: null,
      paymentTerms: [],
      warnings: [`Could not locate quotation table header row in worksheet "${sheetGrid.name}".`]
    };
  }

  // Map column indices dynamically from detected header row
  const colMap = {
    slNo: -1,
    description: -1,
    hsn: -1,
    length: -1,
    height: -1,
    quantity: -1,
    rate: -1,
    amount: -1
  };

  headerRow.cells.forEach((c, idx) => {
    const t = normalizeHeaderKey(c.text);
    if (!t) return;
    if (colMap.slNo === -1 && (t === 'sl' || t === 'sl no' || t === 'sl.no' || t === 's.no' || t === 'sr no' || t === 'sr.no' || t === '#')) {
      colMap.slNo = idx;
    } else if (colMap.description === -1 && (t.includes('description') || t.includes('particulars') || t === 'item' || t === 'items')) {
      colMap.description = idx;
    } else if (colMap.hsn === -1 && t.includes('hsn')) {
      colMap.hsn = idx;
    } else if (colMap.length === -1 && (t.includes('length') || t === 'l' || t === 'l (ft)' || t === 'width')) {
      colMap.length = idx;
    } else if (colMap.height === -1 && (t.includes('height') || t === 'h' || t === 'h (ft)' || t === 'depth')) {
      colMap.height = idx;
    } else if (colMap.quantity === -1 && (t.includes('qty') || t.includes('quantity') || t.includes('sqft') || t.includes('sq.ft') || t.includes('area'))) {
      colMap.quantity = idx;
    } else if (colMap.rate === -1 && t.includes('rate')) {
      colMap.rate = idx;
    } else if (colMap.amount === -1 && (t.includes('amount') || t.includes('total'))) {
      colMap.amount = idx;
    }
  });

  if (colMap.description === -1) colMap.description = 1;

  const sections = [];
  let currentSection = null;
  const items = [];
  let subtotal = null;
  let subtotalRow = null;
  let discount = null;
  let discountRow = null;
  let finalBeforeGst = null;
  let finalRow = null;
  let gstNote = null;
  const paymentTerms = [];
  const warnings = [];

  const getCell = (row, idx) => (idx >= 0 ? row.cells[idx] || null : null);

  for (const r of rows) {
    if (r.rowNumber <= headerRow.rowNumber) continue;

    const descCell = getCell(r, colMap.description);
    const hsnCell = getCell(r, colMap.hsn);
    const lenCell = getCell(r, colMap.length);
    const htCell = getCell(r, colMap.height);
    const qtyCell = getCell(r, colMap.quantity);
    const rateCell = getCell(r, colMap.rate);
    const amtCell = getCell(r, colMap.amount);

    const rowJoinedText = r.cells.map((c) => c.text).filter(Boolean).join(' ').trim();
    const descText = descCell?.text?.trim() || '';
    const lowerRow = rowJoinedText.toLowerCase();
    const lowerDesc = descText.toLowerCase();

    // GST / Payment terms footer lines
    if (/\bgst\b/i.test(rowJoinedText) && (/\bextra\b|\b18%|\bapplicable|\bexcluded/i.test(rowJoinedText))) {
      gstNote = rowJoinedText;
      continue;
    }
    if (/payment\s+term|booking|advance|dispatch|handover|milestone/i.test(rowJoinedText) && amtCell?.numeric === null && rateCell?.numeric === null) {
      paymentTerms.push({ text: rowJoinedText, rowNumber: r.rowNumber, sheet: sheetGrid.name });
      continue;
    }

    // Discount row
    if (/\bdiscount\b/i.test(lowerRow)) {
      const val = amtCell?.numeric ?? r.cells.find((c) => c.numeric !== null)?.numeric ?? null;
      if (val !== null) {
        discount = Math.abs(val);
        discountRow = r.rowNumber;
      }
      continue;
    }

    // Final total before GST / Grand total row
    if (
      /final\s*(total|quotation|amount)|grand\s*total|net\s*(total|amount|payable)|total\s*(before\s*gst|after\s*discount)/i.test(lowerRow)
    ) {
      const val = amtCell?.numeric ?? [...r.cells].reverse().find((c) => c.numeric !== null)?.numeric ?? null;
      if (val !== null) {
        finalBeforeGst = val;
        finalRow = r.rowNumber;
      }
      continue;
    }

    // Grand Subtotal row (e.g. "Sub Total", "Total" without a section name when sections already exist, or explicit "Subtotal")
    const isSubtotalLabel =
      /^(sub\s*-?\s*total|total\s*amount|total\s*before\s*discount|section\s*total|total)$/i.test(lowerDesc) ||
      /\bsub\s*-?\s*total\b/i.test(lowerRow) ||
      (/\btotal\b/i.test(lowerDesc) && !qtyCell?.numeric && !rateCell?.numeric);

    if (isSubtotalLabel) {
      const val = amtCell?.numeric ?? [...r.cells].reverse().find((c) => c.numeric !== null)?.numeric ?? null;
      if (val !== null) {
        // Determine whether this is a section subtotal or grand subtotal
        const isSectionSub =
          currentSection &&
          currentSection.reportedSubtotal === null &&
          currentSection.items.length > 0 &&
          !/grand|overall|all\s*rooms|before\s*discount/i.test(lowerRow) &&
          (Math.abs(val - currentSection.calculatedSubtotal) <= Math.max(5, currentSection.calculatedSubtotal * 0.05) ||
            lowerRow.includes(currentSection.name.toLowerCase()));

        if (isSectionSub) {
          currentSection.reportedSubtotal = val;
          currentSection.subtotalRow = r.rowNumber;
        } else {
          subtotal = val;
          subtotalRow = r.rowNumber;
        }
      }
      continue;
    }

    // Section Header row: description/first text present, NO quantity, NO rate, NO numeric amount (or explicit room keyword)
    const hasNoPricing =
      (!qtyCell || !qtyCell.text) &&
      (!rateCell || !rateCell.text) &&
      (!amtCell || !amtCell.text) &&
      (!hsnCell || !hsnCell.text);

    const candidateSectionLabel = descText || r.cells.find((c) => c.text && c.numeric === null)?.text || '';
    if (hasNoPricing && candidateSectionLabel && candidateSectionLabel.length <= 60) {
      currentSection = {
        name: candidateSectionLabel,
        headerRow: r.rowNumber,
        items: [],
        calculatedSubtotal: 0,
        reportedSubtotal: null,
        subtotalRow: null
      };
      sections.push(currentSection);
      continue;
    }

    // Blank description with only an amount -> could be unlabeled section subtotal
    if (!descText && amtCell?.numeric !== null && currentSection && currentSection.reportedSubtotal === null) {
      currentSection.reportedSubtotal = amtCell.numeric;
      currentSection.subtotalRow = r.rowNumber;
      continue;
    }

    if (!descText) continue;

    // Regular quotation line item
    if (!currentSection) {
      currentSection = {
        name: 'GENERAL',
        headerRow: r.rowNumber,
        items: [],
        calculatedSubtotal: 0,
        reportedSubtotal: null,
        subtotalRow: null
      };
      sections.push(currentSection);
    }

    const amountVal = preserveOrNumber(amtCell);
    const rateVal = preserveOrNumber(rateCell);
    const qtyVal = preserveOrNumber(qtyCell);
    const lengthVal = preserveOrNumber(lenCell);
    const heightVal = preserveOrNumber(htCell);

    const item = {
      roomSection: currentSection.name,
      itemDescription: descText,
      hsnCode: hsnCell?.text || '',
      lengthFt: lengthVal,
      heightFt: heightVal,
      quantity: qtyVal,
      rate: rateVal,
      amount: amountVal,
      numericAmount: typeof amountVal === 'number' ? amountVal : null,
      isSpecialAmount: typeof amountVal === 'string',
      sourceSheet: sheetGrid.name,
      excelRowNumber: r.rowNumber
    };

    currentSection.items.push(item);
    items.push(item);
    if (typeof amountVal === 'number') {
      currentSection.calculatedSubtotal += amountVal;
    }
  }

  // Reconcile section subtotals and grand totals
  let calculatedGrandSubtotal = 0;
  let reconciliationPassed = true;

  for (const sec of sections) {
    sec.calculatedSubtotal = Math.round(sec.calculatedSubtotal * 100) / 100;
    const secTotal = sec.reportedSubtotal !== null ? sec.reportedSubtotal : sec.calculatedSubtotal;
    calculatedGrandSubtotal += secTotal;

    if (sec.reportedSubtotal !== null && Math.abs(sec.reportedSubtotal - sec.calculatedSubtotal) > 1) {
      reconciliationPassed = false;
      warnings.push(
        `Section "${sec.name}" subtotal mismatch: workbook reports ₹${sec.reportedSubtotal.toLocaleString('en-IN')} (row ${sec.subtotalRow}) vs recalculated ₹${sec.calculatedSubtotal.toLocaleString('en-IN')}.`
      );
    }
  }

  calculatedGrandSubtotal = Math.round(calculatedGrandSubtotal * 100) / 100;
  const effectiveSubtotal = subtotal !== null ? subtotal : calculatedGrandSubtotal;

  if (subtotal !== null && Math.abs(subtotal - calculatedGrandSubtotal) > 1) {
    reconciliationPassed = false;
    warnings.push(
      `Grand subtotal mismatch: workbook reports ₹${subtotal.toLocaleString('en-IN')} (row ${subtotalRow}) vs sum of sections ₹${calculatedGrandSubtotal.toLocaleString('en-IN')}.`
    );
  }

  const effectiveDiscount = discount !== null ? discount : 0;
  const expectedFinal = Math.round((effectiveSubtotal - effectiveDiscount) * 100) / 100;

  if (finalBeforeGst !== null && Math.abs(finalBeforeGst - expectedFinal) > 1) {
    reconciliationPassed = false;
    warnings.push(
      `Final total mismatch: workbook reports ₹${finalBeforeGst.toLocaleString('en-IN')} (row ${finalRow}) vs Subtotal - Discount = ₹${expectedFinal.toLocaleString('en-IN')}.`
    );
  }

  return {
    sheetName: sheetGrid.name,
    headerRowNumber: headerRow.rowNumber,
    headers: headerRow.cells.map((c) => c.text).filter(Boolean),
    sections: sections.map((s) => ({
      name: s.name,
      headerRow: s.headerRow,
      itemCount: s.items.length,
      calculatedSubtotal: s.calculatedSubtotal,
      reportedSubtotal: s.reportedSubtotal,
      subtotalRow: s.subtotalRow,
      effectiveSubtotal: s.reportedSubtotal !== null ? s.reportedSubtotal : s.calculatedSubtotal
    })),
    items,
    subtotal: effectiveSubtotal,
    reportedSubtotal: subtotal,
    calculatedSubtotal: calculatedGrandSubtotal,
    subtotalRow,
    discount: effectiveDiscount,
    discountRow,
    finalBeforeGst: finalBeforeGst !== null ? finalBeforeGst : expectedFinal,
    finalRow,
    gstNote: gstNote || 'GST 18% Extra (not included in pre-GST amount)',
    paymentTerms,
    reconciliationPassed,
    warnings
  };
}

function parseAdditionalScopeSheet(sheetGrid, sheetRole = 'ADDITIONAL') {
  const items = [];
  const reviewItems = [];
  const statusRegex = /^(added|complimentary|as\s+per\s+actuals?|on\s+actuals?|optional|pending|included|excluded|tbd|not\s+included|confirmed|approved)$/i;

  for (const r of sheetGrid.rows) {
    const nonEmpty = r.cells.filter((c) => c.text);
    if (!nonEmpty.length) continue;

    // Skip obvious header row
    const firstNorm = normalizeHeaderKey(nonEmpty[0].text);
    if (
      r.rowNumber <= 3 &&
      (['sl', 'sl no', 's.no', 'sr no', 'item', 'description', 'add ons', 'add-ons', 'additional items', 'particulars'].includes(firstNorm) ||
        nonEmpty.some((c) => normalizeHeaderKey(c.text) === 'status'))
    ) {
      continue;
    }

    // Detect unlabeled numeric cell (e.g., a lone number on a row with no text description)
    const textCells = nonEmpty.filter((c) => c.numeric === null);
    const numCells = nonEmpty.filter((c) => c.numeric !== null);

    if (textCells.length === 0 && numCells.length > 0) {
      for (const nc of numCells) {
        reviewItems.push({
          value: nc.numeric,
          rawText: nc.text,
          cell: nc.coord,
          rowNumber: r.rowNumber,
          sourceSheet: sheetGrid.name,
          reviewStatus: 'NEEDS_REVIEW',
          reason: `Unlabeled numeric value (${nc.text}) in ${sheetGrid.name}!${nc.coord} — do not auto-classify as price or payment.`
        });
      }
      continue;
    }

    // Separate item description from status and any trailing numeric cell
    let description = '';
    let status = 'UNSPECIFIED';
    for (const c of nonEmpty) {
      if (c.numeric !== null) {
        // Ignore leading serial number (1, 2, 3...)
        if (!description && c.col <= 2 && c.numeric > 0 && c.numeric < 200) continue;
        // Flag unexpected unlabeled numeric cell alongside an item
        reviewItems.push({
          value: c.numeric,
          rawText: c.text,
          cell: c.coord,
          rowNumber: r.rowNumber,
          sourceSheet: sheetGrid.name,
          reviewStatus: 'NEEDS_REVIEW',
          reason: `Ambiguous numeric value (${c.text}) at ${sheetGrid.name}!${c.coord} requires human review.`
        });
        continue;
      }
      if (statusRegex.test(c.text)) {
        status = c.text;
      } else if (!description) {
        description = c.text;
      } else {
        // If second text cell isn't a known status, check if it looks like a short status/note
        if (c.text.length <= 28 && /actual|add|comp|opt|tbd|pend|incl|excl/i.test(c.text)) {
          status = c.text;
        } else {
          description = `${description} — ${c.text}`;
        }
      }
    }

    if (description) {
      const lowerStatus = status.toLowerCase();
      const reviewStatus =
        lowerStatus === 'added' || lowerStatus === 'complimentary'
          ? 'RECORDED'
          : lowerStatus.includes('actual') || lowerStatus === 'optional' || lowerStatus === 'tbd'
            ? 'PENDING_APPROVAL'
            : 'NEEDS_REVIEW';

      items.push({
        item: description,
        status,
        sourceSheet: sheetGrid.name,
        sheetRole,
        excelRowNumber: r.rowNumber,
        reviewStatus
      });
    }
  }

  return { items, reviewItems };
}

export function parseQuotationWorkbook(sheetGrids, options = {}) {
  const masterSheet =
    sheetGrids.find((s) => s.name.toLowerCase().includes('master')) ||
    sheetGrids.find((s) => detectSheetStructure(s).layoutType === 'KEY_VALUE') ||
    null;

  const tableSheet =
    (options.tableSheetName ? sheetGrids.find((s) => s.name === options.tableSheetName) : null) ||
    sheetGrids.find((s) => s.name.toLowerCase().includes('table')) ||
    sheetGrids.find((s) => {
      if (s === masterSheet) return false;
      const d = detectSheetStructure(s);
      return d.headers.some((h) => /description|particulars/i.test(h)) && d.headers.some((h) => /rate|amount|hsn/i.test(h));
    }) ||
    null;

  const masterPairs = masterSheet ? extractKeyValuePairs(masterSheet) : [];
  const masterData = {
    customerName: '',
    address: '',
    mobile: '',
    email: '',
    quotationNumber: '',
    quotationDate: '',
    revision: '',
    enquiryNumber: '',
    enquiryDate: '',
    category: '',
    location: '',
    fields: masterPairs
  };

  for (const kv of masterPairs) {
    if (kv.key && Object.prototype.hasOwnProperty.call(masterData, kv.key) && !masterData[kv.key]) {
      masterData[kv.key] = kv.value;
    }
  }

  const tableData = tableSheet
    ? parseQuotationTableSheet(tableSheet, options.headerRow || null)
    : {
        sheetName: null,
        headerRowNumber: null,
        sections: [],
        items: [],
        subtotal: 0,
        discount: 0,
        finalBeforeGst: 0,
        gstNote: 'GST 18% Extra',
        paymentTerms: [],
        reconciliationPassed: true,
        warnings: ['No quotation item table worksheet detected.']
      };

  const additionalItems = [];
  const addOns = [];
  const reviewItems = [];

  for (const s of sheetGrids) {
    if (s === masterSheet || s === tableSheet) continue;
    const lower = s.name.toLowerCase();
    const isAddOns = lower.includes('add on') || lower.includes('addon') || lower.includes('option');
    const parsed = parseAdditionalScopeSheet(s, isAddOns ? 'ADD_ONS' : 'ADDITIONAL_SCOPE');
    if (isAddOns) {
      addOns.push(...parsed.items);
    } else {
      additionalItems.push(...parsed.items);
    }
    reviewItems.push(...parsed.reviewItems);
  }

  const warnings = [...(tableData.warnings || [])];
  if (!masterData.email) {
    warnings.push('Customer email is not present in Master Data. No fake email has been generated.');
  }
  if (reviewItems.length > 0) {
    warnings.push(`${reviewItems.length} ambiguous/unlabeled cell(s) flagged for human review.`);
  }

  return {
    masterData,
    table: tableData,
    additionalItems,
    addOns,
    reviewItems,
    summary: {
      sectionCount: tableData.sections.length,
      itemCount: tableData.items.length,
      additionalItemCount: additionalItems.length,
      addOnCount: addOns.length,
      subtotal: tableData.subtotal,
      discount: tableData.discount,
      finalBeforeGst: tableData.finalBeforeGst,
      gstNote: tableData.gstNote,
      reconciliationPassed: tableData.reconciliationPassed
    },
    warnings
  };
}

export async function inspectWorkbook(buffer, fileName = 'upload.xlsx', options = {}) {
  const lower = String(fileName || '').toLowerCase();
  const isZip = buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b;

  let sheetGrids = [];

  if (isZip || lower.endsWith('.xlsx')) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    sheetGrids = wb.worksheets.map((ws) => extractWorksheetGrid(ws));
  } else {
    const parsed = await parseAnySheetBufferLegacy(buffer, fileName);
    const syntheticRows = [];
    if (parsed.headers.length) {
      syntheticRows.push({
        rowNumber: 1,
        nonEmptyCount: parsed.headers.length,
        cells: parsed.headers.map((h, i) => ({
          col: i + 1,
          coord: `${colIndexToLetter(i + 1)}1`,
          text: String(h),
          numeric: null,
          isFormula: false,
          formula: null,
          isSpecial: false
        }))
      });
    }
    parsed.rawRows.forEach((r, idx) => {
      const rNum = idx + 2;
      const cells = parsed.headers.map((h, i) => ({
        col: i + 1,
        coord: `${colIndexToLetter(i + 1)}${rNum}`,
        ...extractCellValue(r[h])
      }));
      syntheticRows.push({
        rowNumber: rNum,
        nonEmptyCount: cells.filter((c) => c.text).length,
        cells
      });
    });
    sheetGrids = [
      {
        name: parsed.sheetName || 'Sheet1',
        state: 'visible',
        isHidden: false,
        rowCount: syntheticRows.length,
        columnCount: parsed.headers.length,
        mergedCells: [],
        rows: syntheticRows
      }
    ];
  }

  const worksheets = sheetGrids.map((grid) => {
    const forcedRow = options.sheetName === grid.name && options.headerRow ? Number(options.headerRow) : null;
    const structure = detectSheetStructure(grid, forcedRow);
    return {
      name: grid.name,
      state: grid.state,
      isHidden: grid.isHidden,
      rowCount: grid.rowCount,
      columnCount: grid.columnCount,
      mergedCellCount: grid.mergedCells.length,
      layoutType: structure.layoutType,
      headerRowNumber: structure.headerRowNumber,
      headers: structure.headers,
      rawRows: structure.rawRows,
      keyValuePairs: structure.keyValuePairs
    };
  });

  const classification = classifyWorkbook(worksheets, fileName);
  const selectedWorksheet =
    (options.sheetName ? worksheets.find((w) => w.name === options.sheetName) : null) ||
    worksheets.find((w) => !w.isHidden && w.layoutType === 'TABLE') ||
    worksheets[0] ||
    { name: 'Sheet1', headers: [], rawRows: [], headerRowNumber: 1, layoutType: 'EMPTY' };

  const quotation =
    classification.detectedType === 'QUOTATION' || options.importType === 'QUOTATION'
      ? parseQuotationWorkbook(sheetGrids, {
          tableSheetName: options.sheetName || undefined,
          headerRow: options.headerRow || undefined
        })
      : null;

  return {
    fileName,
    worksheetCount: worksheets.length,
    worksheets: worksheets.map((w) => ({
      name: w.name,
      state: w.state,
      isHidden: w.isHidden,
      rowCount: w.rowCount,
      columnCount: w.columnCount,
      mergedCellCount: w.mergedCellCount,
      layoutType: w.layoutType,
      headerRowNumber: w.headerRowNumber,
      headers: w.headers,
      dataRowCount: w.rawRows.length
    })),
    classification,
    selectedSheet: selectedWorksheet.name,
    headerRow: selectedWorksheet.headerRowNumber || 1,
    headers: selectedWorksheet.headers || [],
    rawRows: selectedWorksheet.rawRows || [],
    quotation,
    _fullWorksheets: worksheets
  };
}

export function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseCsvText(csvText) {
  const lines = String(csvText || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (!lines.length) return { sheetName: 'CSV', headers: [], rawRows: [] };
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const rawRows = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = parseCsvLine(lines[i]);
    if (vals.every((v) => !v)) continue;
    const obj = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = vals[idx] || '';
    });
    rawRows.push(obj);
  }
  return { sheetName: 'CSV', headers: headers.filter(Boolean), rawRows };
}

export async function parseExcelBuffer(buffer, options = {}) {
  const inspected = await inspectWorkbook(buffer, options.fileName || 'upload.xlsx', options);
  return {
    sheetName: inspected.selectedSheet,
    headerRow: inspected.headerRow,
    headers: inspected.headers,
    rawRows: inspected.rawRows,
    worksheets: inspected.worksheets,
    classification: inspected.classification,
    quotation: inspected.quotation
  };
}

export function parseDelimitedText(text, delimiter = null) {
  const lines = String(text || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (!lines.length) return { sheetName: 'Sheet1', headers: [], rawRows: [] };
  const sep = delimiter || (lines[0].includes('\t') ? '\t' : lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',');
  const splitLine = (line) => {
    if (sep === ',') return parseCsvLine(line);
    return line.split(sep).map((cell) => cell.trim().replace(/^"|"$/g, ''));
  };
  const headers = splitLine(lines[0]).map((h) => h.trim()).filter(Boolean);
  const rawRows = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = splitLine(lines[i]);
    if (vals.every((v) => !v)) continue;
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? '';
    });
    rawRows.push(obj);
  }
  return { sheetName: sep === '\t' ? 'TSV' : 'CSV', headers, rawRows };
}

async function parseAnySheetBufferLegacy(buffer, fileName = 'upload.xlsx') {
  const lower = String(fileName || '').toLowerCase();
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '').trim();
  if (!text) return { sheetName: 'Empty', headers: [], rawRows: [] };

  if (lower.endsWith('.json') || text.startsWith('[') || text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      const arr = Array.isArray(parsed) ? parsed : (parsed.leads || parsed.rows || parsed.data || [parsed]);
      if (Array.isArray(arr) && arr.length) {
        const headers = Array.from(new Set(arr.flatMap((item) => Object.keys(item || {}))));
        return { sheetName: 'JSON', headers, rawRows: arr };
      }
    } catch {
      // Fall through to delimited parser
    }
  }

  if (/<table[\s>]/i.test(text)) {
    const rowMatches = [...text.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
    const parsedRows = rowMatches
      .map((m) =>
        [...m[1].matchAll(/<(?:th|td)[^>]*>([\s\S]*?)<\/(?:th|td)>/gi)].map((c) =>
          c[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim()
        )
      )
      .filter((r) => r.length > 0);
    if (parsedRows.length > 1) {
      const headers = parsedRows[0];
      const rawRows = parsedRows.slice(1).map((vals) => {
        const obj = {};
        headers.forEach((h, idx) => {
          if (h) obj[h] = vals[idx] || '';
        });
        return obj;
      });
      return { sheetName: 'HTML Table', headers, rawRows };
    }
  }

  return parseDelimitedText(text);
}

export async function parseAnySheetBuffer(buffer, fileName = 'upload.xlsx', options = {}) {
  const inspected = await inspectWorkbook(buffer, fileName, options);
  return {
    sheetName: inspected.selectedSheet,
    headerRow: inspected.headerRow,
    headers: inspected.headers,
    rawRows: inspected.rawRows,
    worksheets: inspected.worksheets,
    classification: inspected.classification,
    quotation: inspected.quotation
  };
}

export function resolveGoogleSheetExportUrl(inputUrl) {
  let parsed;
  try {
    parsed = new URL(String(inputUrl || '').trim());
  } catch {
    throw new Error('Please enter a valid Google Sheets URL.');
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'docs.google.com') {
    throw new Error('Only HTTPS Google Sheets URLs (https://docs.google.com/spreadsheets/d/...) are supported.');
  }
  const match = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!match) {
    throw new Error('Could not extract Spreadsheet ID from Google Sheets URL.');
  }
  const sheetId = match[1];
  const gid = parsed.searchParams.get('gid') || parsed.hash.match(/gid=(\d+)/)?.[1];
  return {
    sheetId,
    xlsxUrl: `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=xlsx${gid ? `&gid=${gid}` : ''}`,
    csvUrl: `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv${gid ? `&gid=${gid}` : ''}`
  };
}

export function mapSheetRowToLead(rawRow, customMappings = {}, userName = 'Studio Team') {
  const merged = { ...SHEET_HEADER_ALIASES };
  for (const [k, v] of Object.entries(customMappings || {})) {
    merged[String(k).trim().toLowerCase()] = v;
  }

  const out = {
    name: '',
    email: '',
    phone: '',
    city: 'Bengaluru',
    propertyType: 'Apartment',
    propertyAddress: '',
    areaSqft: 0,
    budget: 0,
    source: 'Excel Sheet',
    sourcePlatform: null,
    campaign: null,
    priority: 'MEDIUM',
    stage: 'NEW',
    assignedTo: userName,
    followUpDate: null,
    notes: ''
  };
  const extraNotes = [];

  for (const [colName, rawVal] of Object.entries(rawRow || {})) {
    if (colName === '__excelRow') continue;
    const val = String(rawVal ?? '').trim();
    if (!val) continue;
    const key = colName.trim().toLowerCase();
    const target = merged[key] || classifyHeaderTarget(colName);
    if (!target || target === 'SKIP') {
      if (target !== 'SKIP') extraNotes.push(`${colName}: ${val}`);
      continue;
    }
    if (target === 'areaSqft' || target === 'budget') {
      out[target] = parseNumberSafe(val);
    } else if (target === 'priority') {
      const upper = val.toUpperCase();
      out.priority = VALID_PRIORITIES.has(upper) ? upper : 'MEDIUM';
    } else if (target === 'stage') {
      const upper = val.toUpperCase().replace(/\s+/g, '_');
      out.stage = VALID_STAGES.has(upper) ? upper : 'NEW';
    } else if (target === 'email') {
      out.email = normalizeEmail(val);
    } else {
      out[target] = val;
    }
  }

  if (extraNotes.length) {
    out.notes = [out.notes, extraNotes.join(' | ')].filter(Boolean).join(' | ');
  }

  return {
    ...out,
    normalizedPhone: normalizePhone(out.phone) || null
  };
}

export async function buildLeadsExcelWorkbook(leads) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DEZINE STREET Studio ERP';
  wb.created = new Date();

  const sheet = wb.addWorksheet('CRM Leads', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = [
    { header: 'Full Name', key: 'name', width: 24 },
    { header: 'Email', key: 'email', width: 28 },
    { header: 'Phone', key: 'phone', width: 16 },
    { header: 'City', key: 'city', width: 15 },
    { header: 'Property Type', key: 'propertyType', width: 16 },
    { header: 'Area (Sq. Ft.)', key: 'areaSqft', width: 15 },
    { header: 'Target Budget (INR)', key: 'budget', width: 18 },
    { header: 'Lead Source', key: 'source', width: 16 },
    { header: 'Platform', key: 'sourcePlatform', width: 14 },
    { header: 'Campaign', key: 'campaign', width: 22 },
    { header: 'Priority', key: 'priority', width: 12 },
    { header: 'Stage', key: 'stage', width: 20 },
    { header: 'Assigned Executive', key: 'assignedTo', width: 20 },
    { header: 'Follow-Up Date', key: 'followUpDate', width: 15 },
    { header: 'Notes', key: 'notes', width: 32 },
    { header: 'Created Date', key: 'createdAt', width: 16 }
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFF7F5F0' } };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E1E1B' } };
  headerRow.alignment = { vertical: 'middle', horizontal: 'left' };
  headerRow.height = 24;

  for (const l of leads) {
    sheet.addRow({
      name: l.name || '',
      email: l.email || '',
      phone: l.phone || '',
      city: l.city || '',
      propertyType: l.propertyType || 'Apartment',
      areaSqft: Number(l.areaSqft || 0),
      budget: Number(l.budget || 0),
      source: l.source || 'Website',
      sourcePlatform: l.sourcePlatform || '',
      campaign: l.campaign || '',
      priority: l.priority || 'MEDIUM',
      stage: l.stage || 'NEW',
      assignedTo: l.assignedTo || '',
      followUpDate: l.followUpDate || '',
      notes: l.notes || '',
      createdAt: l.createdAt ? new Date(l.createdAt).toISOString().slice(0, 10) : ''
    });
  }

  if (leads.length > 0) {
    const lastDataRow = leads.length + 1;
    const totalRow = sheet.addRow({
      name: 'TOTALS',
      email: { formula: `COUNTA(A2:A${lastDataRow})` },
      areaSqft: { formula: `SUM(F2:F${lastDataRow})` },
      budget: { formula: `SUM(G2:G${lastDataRow})` }
    });
    totalRow.font = { bold: true };
    totalRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F5F0' } };
  }

  sheet.getColumn('budget').numFmt = '₹#,##0';
  sheet.getColumn('areaSqft').numFmt = '#,##0';

  const summary = wb.addWorksheet('Pipeline Summary');
  summary.columns = [
    { header: 'Pipeline Stage', key: 'stage', width: 26 },
    { header: 'Lead Count', key: 'count', width: 15 },
    { header: 'Total Budget (INR)', key: 'budget', width: 22 }
  ];
  summary.getRow(1).font = { bold: true, color: { argb: 'FFF7F5F0' } };
  summary.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E1E1B' } };

  const stageStats = {};
  for (const l of leads) {
    if (!stageStats[l.stage]) stageStats[l.stage] = { count: 0, budget: 0 };
    stageStats[l.stage].count += 1;
    stageStats[l.stage].budget += Number(l.budget || 0);
  }
  for (const [stage, st] of Object.entries(stageStats)) {
    summary.addRow({ stage, count: st.count, budget: st.budget });
  }
  summary.getColumn('budget').numFmt = '₹#,##0';

  return wb.xlsx.writeBuffer();
}

export function buildLeadsCsvString(leads) {
  const cols = [
    'Full Name', 'Email', 'Phone', 'City', 'Property Type', 'Area (Sq. Ft.)',
    'Target Budget (INR)', 'Lead Source', 'Priority', 'Stage', 'Assigned Executive', 'Follow-Up Date', 'Notes'
  ];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [cols.map(esc).join(',')];
  for (const l of leads) {
    lines.push([
      l.name, l.email || '', l.phone, l.city, l.propertyType, l.areaSqft || 0,
      l.budget || 0, l.source, l.priority, l.stage, l.assignedTo, l.followUpDate, l.notes
    ].map(esc).join(','));
  }
  return lines.join('\n');
}

export async function buildBlankLeadImportTemplate() {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet('Lead Import Template');
  sheet.columns = [
    { header: 'Full Name', key: 'name', width: 24 },
    { header: 'Email', key: 'email', width: 28 },
    { header: 'Phone', key: 'phone', width: 16 },
    { header: 'City', key: 'city', width: 15 },
    { header: 'Property Type', key: 'propertyType', width: 16 },
    { header: 'Area (Sq. Ft.)', key: 'areaSqft', width: 15 },
    { header: 'Target Budget (INR)', key: 'budget', width: 18 },
    { header: 'Lead Source', key: 'source', width: 16 },
    { header: 'Priority', key: 'priority', width: 12 },
    { header: 'Stage', key: 'stage', width: 16 },
    { header: 'Assigned Executive', key: 'assignedTo', width: 20 },
    { header: 'Follow-Up Date', key: 'followUpDate', width: 15 },
    { header: 'Notes', key: 'notes', width: 32 }
  ];
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFF7F5F0' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E1E1B' } };
  sheet.addRow({
    name: 'Sample Client',
    email: 'sample.client@example.com',
    phone: '+91 98450 12345',
    city: 'Bengaluru',
    propertyType: 'Villa',
    areaSqft: 2400,
    budget: 3200000,
    source: 'Google Sheets',
    priority: 'HIGH',
    stage: 'NEW',
    assignedTo: 'Rohan Malhotra',
    followUpDate: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    notes: 'Full home turnkey interior'
  });
  return wb.xlsx.writeBuffer();
}
