import ExcelJS from 'exceljs';

const TIER_ALIASES = new Map([
  ['Q1', 'Q1'], ['STANDARD', 'Q1'],
  ['Q2', 'Q2'], ['PREMIUM', 'Q2'],
  ['Q3', 'Q3'], ['LUXURY', 'Q3']
]);

const normalizeHeader = (value) => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
const cellText = (value) => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    if ('result' in value) return cellText(value.result);
    if (Array.isArray(value.richText)) return value.richText.map((item) => item.text || '').join('');
    if ('text' in value) return String(value.text);
  }
  return String(value).trim();
};

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"' && quoted && text[i + 1] === '"') {
      cell += '"';
      i += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === ',' && !quoted) {
      row.push(cell.trim());
      cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  if (quoted) throw new Error('CSV contains an unclosed quoted field.');
  return rows;
}

function normalizeTable(rows, identifierHeaders = ['sku', 'materialsku', 'materialid'], label = 'Price list') {
  const headerIndex = rows.findIndex((row) =>
    row.some((value) => identifierHeaders.includes(normalizeHeader(value)))
  );
  if (headerIndex < 0) throw new Error(`${label} sheet is missing its required identifier header.`);
  const headers = rows[headerIndex].map(normalizeHeader);
  return rows.slice(headerIndex + 1).map((cells, index) => {
    const record = {};
    headers.forEach((header, column) => {
      if (header) record[header] = cells[column] ?? '';
    });
    return { rowNumber: headerIndex + index + 2, record };
  });
}

function positiveMoney(value, field, rowNumber, errors) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0 || !Number.isSafeInteger(Math.round(numeric * 100))) {
    errors.push(`Row ${rowNumber}: ${field} must be a positive valid rate.`);
    return null;
  }
  return Math.round(numeric * 100);
}

function optionalPercent(value, field, rowNumber, errors) {
  if (value === '' || value === null || value === undefined) return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100) {
    errors.push(`Row ${rowNumber}: ${field} must be between 0 and 100.`);
    return null;
  }
  return numeric;
}

function tierKey(value) {
  return TIER_ALIASES.get(String(value ?? '').trim().toUpperCase());
}

export async function parsePriceListUpload({ fileName, fileBase64 }) {
  const extension = String(fileName || '').toLowerCase().split('.').pop();
  if (!['csv', 'xlsx'].includes(extension)) {
    throw new Error(extension === 'xls'
      ? 'Legacy .xls files are not supported. Save the workbook as .xlsx or .csv and upload it again.'
      : 'Upload a .xlsx or .csv price list.');
  }
  if (typeof fileBase64 !== 'string' || !fileBase64) throw new Error('Price list file content is required.');

  const base64 = fileBase64.replace(/^data:[^,]*;base64,/, '');
  const buffer = Buffer.from(base64, 'base64');
  if (!buffer.length || buffer.length > 10 * 1024 * 1024) throw new Error('Price list must be between 1 byte and 10 MB.');

  let materialRows;
  let labourRows = [];
  const warnings = [];
  if (extension === 'csv') {
    materialRows = normalizeTable(parseCsv(buffer.toString('utf8')));
  } else {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const sheets = workbook.worksheets;
    const readRows = (sheet) => {
      const rows = [];
      sheet.eachRow({ includeEmpty: false }, (row) => rows.push(row.values.slice(1).map(cellText)));
      return rows;
    };
    const materialSheet = sheets.find((candidate) => normalizeHeader(candidate.name).includes('pricelist')) ||
      sheets.find((candidate) => readRows(candidate).some((row) => row.some((value) => ['sku', 'materialsku', 'materialid'].includes(normalizeHeader(value)))));
    const labourSheet = sheets.find((candidate) => normalizeHeader(candidate.name).includes('labourrate') || normalizeHeader(candidate.name).includes('laborrate'));
    if (!materialSheet) throw new Error('Workbook must contain a MATERIAL PRICE LIST sheet with SKU rates.');
    materialRows = normalizeTable(readRows(materialSheet));
    if (labourSheet) labourRows = normalizeTable(readRows(labourSheet), ['trade', 'labourcategory', 'laborcategory', 'worktype'], 'Labour rate');
    const supportedSheetNames = new Set([materialSheet.name, ...(labourSheet ? [labourSheet.name] : [])]);
    for (const sheet of sheets) {
      if (supportedSheetNames.has(sheet.name)) continue;
      warnings.push(`${sheet.name} is not processed by this price-list importer.`);
    }
  }

  const errors = [];
  const rates = [];
  const seen = new Set();
  for (const { rowNumber, record } of materialRows) {
    const sku = String(record.sku || record.materialsku || record.materialid || '').trim();
    const unit = String(record.unit || record.purchaseunit || '').trim();
    if (!sku) {
      errors.push(`Row ${rowNumber}: SKU is required.`);
      continue;
    }
    if (!unit) errors.push(`Row ${rowNumber}: Unit / Purchase Unit is required.`);

    const common = {
      sku,
      unit,
      grade: String(record.grade || '').trim() || null,
      wastagePct: optionalPercent(record.wastage || record.wastagepct, 'Wastage', rowNumber, errors),
      gstPct: optionalPercent(record.gst || record.gstpct, 'GST', rowNumber, errors)
    };
    const singleTier = tierKey(record.tier || record.grade);
    const candidates = singleTier
      ? [{ tier: singleTier, rate: record.rate ?? record.standardrate ?? record.premiumrate ?? record.luxuryrate, grade: record.grade }]
      : [
          { tier: 'Q1', rate: record.standardrate ?? record.q1rate, grade: record.standardgrade },
          { tier: 'Q2', rate: record.premiumrate ?? record.q2rate, grade: record.premiumgrade },
          { tier: 'Q3', rate: record.luxuryrate ?? record.q3rate, grade: record.luxurygrade }
        ];

    for (const candidate of candidates) {
      if (candidate.rate === '' || candidate.rate === undefined || candidate.rate === null) {
        errors.push(`Row ${rowNumber}: ${candidate.tier} rate is required.`);
        continue;
      }
      const costRatePaise = positiveMoney(candidate.rate, `${candidate.tier} rate`, rowNumber, errors);
      if (costRatePaise === null) continue;
      const duplicateKey = `${sku.toLowerCase()}|${candidate.tier}`;
      if (seen.has(duplicateKey)) {
        errors.push(`Row ${rowNumber}: Duplicate ${candidate.tier} rate for SKU ${sku}.`);
        continue;
      }
      seen.add(duplicateKey);
      rates.push({ ...common, grade: String(candidate.grade || common.grade || '').trim() || null, tier: candidate.tier, costRatePaise });
    }
  }

  const labourRates = [];
  const labourSeen = new Set();
  for (const { rowNumber, record } of labourRows) {
    const trade = String(record.trade || record.labourcategory || record.laborcategory || record.worktype || '').trim();
    const unit = String(record.unit || '').trim();
    if (!trade) {
      errors.push(`Labour row ${rowNumber}: Labour Category or Work Type is required.`);
      continue;
    }
    if (!unit) errors.push(`Labour row ${rowNumber}: Unit is required.`);
    const singleTier = tierKey(record.tier || record.grade);
    const candidates = singleTier
      ? [{ tier: singleTier, rate: record.rate ?? record.standardrate ?? record.premiumrate ?? record.luxuryrate }]
      : [
          { tier: 'Q1', rate: record.standardrate ?? record.q1rate },
          { tier: 'Q2', rate: record.premiumrate ?? record.q2rate },
          { tier: 'Q3', rate: record.luxuryrate ?? record.q3rate }
        ];
    for (const candidate of candidates) {
      if (candidate.rate === '' || candidate.rate === undefined || candidate.rate === null) {
        errors.push(`Labour row ${rowNumber}: ${candidate.tier} rate is required.`);
        continue;
      }
      const ratePaise = positiveMoney(candidate.rate, `${candidate.tier} labour rate`, rowNumber, errors);
      if (ratePaise === null) continue;
      const uniqueKey = `${trade.toLowerCase()}|${candidate.tier}`;
      if (labourSeen.has(uniqueKey)) {
        errors.push(`Labour row ${rowNumber}: Duplicate ${candidate.tier} rate for ${trade}.`);
        continue;
      }
      labourSeen.add(uniqueKey);
      labourRates.push({ trade, tier: candidate.tier, unit, ratePaise });
    }
  }
  const tiersByKey = (values, getKey, label) => {
    const tiersByIdentifier = new Map();
    for (const rate of values) {
      const identifier = getKey(rate);
      if (!tiersByIdentifier.has(identifier)) tiersByIdentifier.set(identifier, new Set());
      tiersByIdentifier.get(identifier).add(rate.tier);
    }
    for (const [identifier, tiers] of tiersByIdentifier) {
      for (const tier of ['Q1', 'Q2', 'Q3']) {
        if (!tiers.has(tier)) errors.push(`${label} ${identifier} is missing the ${tier} rate.`);
      }
    }
  };
  tiersByKey(rates, (rate) => rate.sku.toLowerCase(), 'SKU');
  tiersByKey(labourRates, (rate) => rate.trade, 'Labour trade');
  if (!labourRows.length) warnings.push('No labour rate rows were found; estimates cannot be published until tiered labour rates are imported.');
  if (!rates.length && !errors.length) errors.push('Price list contains no rate rows.');
  return { rates, labourRates, errors, warnings };
}

export function parsePriceListEffectiveDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
