import {
  callGeminiInteraction,
  DEFAULT_GEMINI_VISION_MODEL,
  extractInteractionText,
  isGeminiConfigured
} from './geminiClient.js';

const FT_TO_MM = 304.8;

const ROOM_TYPE_MAP = [
  { pattern: /master\s*bed/i, type: 'Master Bedroom' },
  { pattern: /bed\s*room|bedroom/i, type: 'Bedroom' },
  { pattern: /kitchen/i, type: 'Kitchen' },
  { pattern: /utility/i, type: 'Utility' },
  { pattern: /living/i, type: 'Living Room' },
  { pattern: /dining/i, type: 'Dining Room' },
  { pattern: /toilet|bath|wc|wash/i, type: 'Bathroom' },
  { pattern: /walk[-\s]?in\s*wardrobe|wardrobe|dress/i, type: 'Walk-in Wardrobe' },
  { pattern: /balcony|sit[-\s]?out|deck/i, type: 'Balcony' },
  { pattern: /foyer|entry/i, type: 'Foyer' },
  { pattern: /pooja|puja/i, type: 'Pooja Room' },
  { pattern: /study|office/i, type: 'Study' }
];

function inferRoomType(name) {
  for (const r of ROOM_TYPE_MAP) {
    if (r.pattern.test(name)) return r.type;
  }
  return 'Room';
}

function parseFeetInchesToDecimal(feetStr, inchesStr) {
  const ft = Number(feetStr || 0);
  const inc = Number(inchesStr || 0);
  if (!Number.isFinite(ft) || !Number.isFinite(inc)) return null;
  return Math.round((ft + inc / 12) * 100) / 100;
}

function extractEmbeddedImageMetadata(buffer) {
  if (!buffer || buffer.length < 16) return '';
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    const texts = [];
    let offset = 8;
    while (offset + 12 <= buffer.length) {
      const length = buffer.readUInt32BE(offset);
      const type = buffer.toString('ascii', offset + 4, offset + 8);
      if (type === 'tEXt' && offset + 8 + length <= buffer.length) {
        const chunkData = buffer.subarray(offset + 8, offset + 8 + length).toString('utf8');
        const parts = chunkData.split('\0');
        if (parts.length >= 2) texts.push(parts.slice(1).join(' '));
      }
      offset += 12 + length;
      if (type === 'IEND') break;
    }
    return texts.join('\n').trim();
  }
  return '';
}

/**
 * Basic ASCII DXF text/entity extractor for CAD drawings.
 */
function extractDxfText(buffer) {
  if (!buffer) return '';
  const raw = buffer.toString('utf8');
  if (!raw.includes('SECTION') && !raw.includes('ENTITIES')) return '';
  const lines = raw.split(/\r?\n/);
  const extracted = [];
  for (let i = 0; i < lines.length - 1; i++) {
    const code = lines[i].trim();
    const val = lines[i + 1].trim();
    // DXF group code 1 = primary text value (TEXT / MTEXT)
    if (code === '1' && val && val.length > 1 && val.length < 120) {
      extracted.push(val.replace(/\\[A-Za-z0-9;]+/g, ' ').trim());
    }
  }
  return extracted.join('\n');
}

function parseFloorPlanText(rawText, fileName = '') {
  const text = String(rawText || '').trim();
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const areaMatch = text.match(/\b(\d{3,5}(?:\.\d+)?)\s*(?:sq\.?\s*ft\.?|sqft|sft)\b/i);
  const totalAreaSqft = areaMatch ? Number(areaMatch[1]) : null;
  const builtUpMatch = text.match(/built[-\s]?up\s*(?:area)?\s*[:\-]?\s*(\d{3,5}(?:\.\d+)?)/i);
  const builtUpAreaSqft = builtUpMatch ? Number(builtUpMatch[1]) : null;

  const propMatch = text.match(/\b([A-Z]-\d{2,4})\b/) || fileName.match(/\b([A-Z]-\d{2,4})\b/);
  const propertyCode = propMatch ? propMatch[1] : null;
  const titleMatch = text.match(/\b(Floor\s*Plan[^\n,;]*)/i);
  const documentTitle = titleMatch ? titleMatch[1].trim() : (propertyCode ? `Floor Plan ${propertyCode}` : fileName);
  const revMatch = text.match(/\b(\d{2}[-./]\d{2}[-./]\d{4}\s*R\d+|Rev(?:ision)?\.?\s*[A-Z0-9]+|R\d+)\b/i);
  const revision = revMatch ? revMatch[1].trim() : null;
  const custMatch = text.match(/\b(?:Customer|Client|Name)\s*[:\-]\s*([^\n,|]+)/i) || text.match(/\b((?:Mr|Mrs|Ms|Dr)\.?\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/);
  const customerName = custMatch ? custMatch[1].trim() : null;
  const locMatch = text.match(/\b(?:Location|Project|Address|Site)\s*[:\-]\s*([^\n|]+)/i);
  const location = locMatch ? locMatch[1].trim() : null;

  const rooms = [];
  const seenRoomKeys = new Set();

  // Feet-inches pattern: "Master Bedroom 12'0" x 14'6""
  const dimLineRegex = /([A-Za-z][A-Za-z0-9\s\-/]{1,34}?)\s*[:\-–]?\s*(\d{1,2})['’]\s*(\d{1,2})?["”]?\s*[xX×]\s*(\d{1,2})['’]\s*(\d{1,2})?["”]?/g;
  for (const m of text.matchAll(dimLineRegex)) {
    const rawName = m[1].trim().replace(/[-–:]+$/, '').trim();
    if (!rawName || /sq\.?\s*ft/i.test(rawName)) continue;
    const lengthFt = parseFeetInchesToDecimal(m[2], m[3]);
    const widthFt = parseFeetInchesToDecimal(m[4], m[5]);
    const approxAreaSqft = lengthFt && widthFt ? Math.round(lengthFt * widthFt * 10) / 10 : null;
    const key = `${rawName.toLowerCase()}_${lengthFt}_${widthFt}`;
    if (seenRoomKeys.has(key)) continue;
    seenRoomKeys.add(key);

    rooms.push({
      name: rawName,
      roomType: inferRoomType(rawName),
      lengthFt,
      widthFt,
      lengthMm: lengthFt ? Math.round(lengthFt * FT_TO_MM) : null,
      widthMm: widthFt ? Math.round(widthFt * FT_TO_MM) : null,
      dimensionLabel: `${m[2]}'${m[3] || '0'}" x ${m[4]}'${m[5] || '0'}"`,
      approxAreaSqft,
      doors: [],
      windows: [],
      furniture: [],
      confidence: 0.86,
      sourceType: 'DETECTED',
      isUncertain: false
    });
  }

  // Millimetre pattern: "Kitchen 3600 x 3000 mm"
  const mmRegex = /([A-Za-z][A-Za-z0-9\s\-/]{1,34}?)\s*[:\-–]?\s*(\d{3,5})\s*[xX×]\s*(\d{3,5})\s*(?:mm)?/gi;
  for (const m of text.matchAll(mmRegex)) {
    const rawName = m[1].trim().replace(/[-–:]+$/, '').trim();
    const lMm = Number(m[2]);
    const wMm = Number(m[3]);
    if (!rawName || lMm < 600 || wMm < 600 || lMm > 30000 || wMm > 30000) continue;
    const lengthFt = Math.round((lMm / FT_TO_MM) * 100) / 100;
    const widthFt = Math.round((wMm / FT_TO_MM) * 100) / 100;
    const key = `${rawName.toLowerCase()}_${lengthFt}_${widthFt}`;
    if (seenRoomKeys.has(key)) continue;
    seenRoomKeys.add(key);
    rooms.push({
      name: rawName,
      roomType: inferRoomType(rawName),
      lengthFt,
      widthFt,
      lengthMm: lMm,
      widthMm: wMm,
      dimensionLabel: `${lMm}mm x ${wMm}mm`,
      approxAreaSqft: Math.round(lengthFt * widthFt * 10) / 10,
      doors: [],
      windows: [],
      furniture: [],
      confidence: 0.88,
      sourceType: 'DETECTED',
      isUncertain: false
    });
  }

  // Named rooms without readable dimensions — NEVER invent measurements
  const namedRoomRegex = /\b(Master\s*Bedroom|Bedroom\s*0?[123]|Kitchen|Utility|Dining|Living(?:\s*Room)?|Walk[-\s]?in\s*Wardrobe|Balcony|Foyer|Sit[-\s]?out|Toilets?|Bathroom\s*\d*)\b/gi;
  for (const m of text.matchAll(namedRoomRegex)) {
    const label = m[1].trim();
    if (rooms.some((r) => r.name.toLowerCase() === label.toLowerCase())) continue;
    const lineForLabel = lines.find((l) => l.toLowerCase().includes(label.toLowerCase())) || '';
    const isUnclear = /unclear|blur|unreadable|illegible|\?/i.test(lineForLabel);
    rooms.push({
      name: label,
      roomType: inferRoomType(label),
      lengthFt: null,
      widthFt: null,
      lengthMm: null,
      widthMm: null,
      dimensionLabel: isUnclear ? 'Unreadable / Uncertain' : 'Requires manual input',
      approxAreaSqft: null,
      doors: [],
      windows: [],
      furniture: [],
      confidence: isUnclear ? 0.35 : 0.6,
      sourceType: 'DETECTED',
      isUncertain: true
    });
  }

  const doors = [...text.matchAll(/\b(main\s*door|sliding\s*door|door\s*[A-Z0-9]*|D\d)\b/gi)].map((m) => m[1]);
  const windows = [...text.matchAll(/\b(french\s*window|bay\s*window|window\s*[A-Z0-9]*|W\d|ventilator)\b/gi)].map((m) => m[1]);
  const furniture = [...text.matchAll(/\b(bed|sofa|dining\s*table|wardrobe|tv\s*unit|hob|sink|fridge|washing\s*machine|study\s*table|crockery)\b/gi)].map((m) => m[1]);

  return {
    documentTitle,
    revision,
    customerName,
    propertyCode,
    location,
    totalAreaSqft,
    builtUpAreaSqft,
    rooms,
    doors: Array.from(new Set(doors)),
    windows: Array.from(new Set(windows)),
    furniture: Array.from(new Set(furniture))
  };
}

async function analyseWithGeminiVision({ buffer, mimeType }) {
  if (!isGeminiConfigured() || !buffer || process.env.DISABLE_GEMINI_VISION === 'true') return null;
  const supported = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'application/pdf'];
  const normalizedMime = mimeType === 'image/jpg' ? 'image/jpeg' : (mimeType || 'image/png');
  if (!supported.includes(normalizedMime)) return null;

  try {
    const base64 = buffer.toString('base64');
    const mediaPart = normalizedMime === 'application/pdf'
      ? { type: 'document', data: base64, mime_type: 'application/pdf' }
      : { type: 'image', data: base64, mime_type: normalizedMime };

    const interaction = await callGeminiInteraction({
      model: DEFAULT_GEMINI_VISION_MODEL,
      systemInstruction:
        'You are a senior architectural floor-plan CAD analyst. Extract ONLY visibly printed or clearly measurable labels from the uploaded floor plan. NEVER invent missing or unreadable dimensions — set lengthFt, widthFt, lengthMm, widthMm to null and isUncertain=true when a dimension is missing or unreadable.',
      input: [
        {
          type: 'text',
          text: 'Analyze this architectural floor plan. Return valid JSON with keys: documentTitle, revision, customerName, propertyCode, location, totalAreaSqft (carpet area number or null), builtUpAreaSqft (number or null), rooms (array of {name, roomType, lengthFt, widthFt, lengthMm, widthMm, dimensionLabel, approxAreaSqft, doors (array), windows (array), furniture (array), confidence (0..1), isUncertain (boolean)}), doors (array), windows (array), furniture (array), warnings (array of strings).'
        },
        mediaPart
      ],
      responseFormat: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            documentTitle: { type: 'string' },
            revision: { type: 'string' },
            customerName: { type: 'string' },
            propertyCode: { type: 'string' },
            location: { type: 'string' },
            totalAreaSqft: { type: 'number' },
            builtUpAreaSqft: { type: 'number' },
            rooms: { type: 'array' },
            doors: { type: 'array' },
            windows: { type: 'array' },
            furniture: { type: 'array' },
            warnings: { type: 'array' }
          }
        }
      },
      temperature: 0.1
    });

    const text = extractInteractionText(interaction);
    if (!text) return null;
    return JSON.parse(text);
  } catch (err) {
    console.warn(`[FloorPlan] Gemini vision unavailable: ${err?.message || 'error'}`);
    return null;
  }
}

export async function analyseFloorPlan({
  buffer,
  fileName = 'floorplan.png',
  mimeType = 'image/png',
  extractedHintText = '',
  existingProjects = []
}) {
  const isDxf = /\.dxf$/i.test(fileName);
  const embeddedMeta = extractEmbeddedImageMetadata(buffer);
  const dxfText = isDxf ? extractDxfText(buffer) : '';
  const visionResult = !isDxf ? await analyseWithGeminiVision({ buffer, mimeType }) : null;

  let parsed;
  let analysisProvider = isDxf ? 'dxf-cad-parser' : 'local-floorplan-analyser';

  if (visionResult && Array.isArray(visionResult.rooms)) {
    analysisProvider = `gemini-vision:${DEFAULT_GEMINI_VISION_MODEL}`;
    parsed = {
      documentTitle: visionResult.documentTitle || fileName,
      revision: visionResult.revision || null,
      customerName: visionResult.customerName || null,
      propertyCode: visionResult.propertyCode || null,
      location: visionResult.location || null,
      totalAreaSqft: visionResult.totalAreaSqft ?? null,
      builtUpAreaSqft: visionResult.builtUpAreaSqft ?? null,
      rooms: visionResult.rooms.map((r) => {
        const lFt = r.lengthFt != null ? Number(r.lengthFt) : (r.lengthMm != null ? Math.round((Number(r.lengthMm) / FT_TO_MM) * 100) / 100 : null);
        const wFt = r.widthFt != null ? Number(r.widthFt) : (r.widthMm != null ? Math.round((Number(r.widthMm) / FT_TO_MM) * 100) / 100 : null);
        const lMm = r.lengthMm != null ? Math.round(Number(r.lengthMm)) : (lFt != null ? Math.round(lFt * FT_TO_MM) : null);
        const wMm = r.widthMm != null ? Math.round(Number(r.widthMm)) : (wFt != null ? Math.round(wFt * FT_TO_MM) : null);
        return {
          ...r,
          roomType: r.roomType || inferRoomType(r.name || ''),
          lengthFt: lFt,
          widthFt: wFt,
          lengthMm: lMm,
          widthMm: wMm,
          approxAreaSqft: r.approxAreaSqft ?? (lFt && wFt ? Math.round(lFt * wFt * 10) / 10 : null),
          sourceType: 'DETECTED',
          isUncertain: Boolean(r.isUncertain || lFt === null || wFt === null)
        };
      }),
      doors: visionResult.doors || [],
      windows: visionResult.windows || [],
      furniture: visionResult.furniture || []
    };
  } else {
    const combinedText = [extractedHintText, dxfText, embeddedMeta].filter(Boolean).join('\n');
    parsed = parseFloorPlanText(combinedText, fileName);
  }

  const rooms = parsed.rooms || [];
  const measuredRooms = rooms.filter((r) => r.lengthFt !== null && r.widthFt !== null && !r.isUncertain);
  const uncertainRooms = rooms.filter((r) => r.isUncertain || r.lengthFt === null || r.widthFt === null);

  let confidence = 0.4;
  if (rooms.length > 0) {
    const avg = rooms.reduce((s, r) => s + Number(r.confidence || 0.5), 0) / rooms.length;
    confidence = Math.round(avg * 100) / 100;
  }

  const computedCarpetSqft = parsed.totalAreaSqft ??
    (measuredRooms.length ? Math.round(measuredRooms.reduce((s, r) => s + Number(r.approxAreaSqft || 0), 0) * 10) / 10 : null);

  let suggestedProjectMatch = null;
  if (existingProjects.length > 0 && (parsed.customerName || parsed.propertyCode || parsed.location)) {
    const custLower = String(parsed.customerName || '').toLowerCase().replace(/\b(mr|mrs|ms|dr)\.?\s*/g, '').trim();
    const locLower = String(parsed.location || '').toLowerCase();
    const propLower = String(parsed.propertyCode || '').toLowerCase();

    const matched = existingProjects.find((p) => {
      const pName = String(p.name || '').toLowerCase();
      const pLoc = String(p.location || '').toLowerCase();
      const pCust = String(p.customer?.name || '').toLowerCase();
      return (
        (custLower && custLower.length >= 3 && (pName.includes(custLower) || pCust.includes(custLower))) ||
        (propLower && pName.includes(propLower)) ||
        (locLower && locLower.length >= 4 && (pLoc.includes(locLower.split(',')[0].trim()) || pName.includes(locLower.split(',')[0].trim())))
      );
    });

    if (matched) {
      suggestedProjectMatch = {
        projectId: matched.id,
        projectName: matched.name,
        reason: `Matched visible floor-plan label (${parsed.customerName || parsed.propertyCode || parsed.location}) with project "${matched.name}".`,
        requiresAdminConfirmation: true
      };
    }
  }

  const hasOwnerIdentity = Boolean(parsed.customerName || parsed.propertyCode);
  const warnings = [];
  if (!hasOwnerIdentity) {
    warnings.push('Customer and property identification are not visible on this floor plan. Keep unassigned until an administrator verifies ownership.');
  }
  if (uncertainRooms.length > 0) {
    warnings.push(`${uncertainRooms.length} room(s) have missing or uncertain dimensions. Do not calculate final BOQ quantities until verified.`);
  }
  if (rooms.length === 0) {
    warnings.push('No readable room dimension labels were extracted automatically. Configure GEMINI_API_KEY for Vision OCR or enter room dimensions manually.');
  }
  if (/\.dwg$/i.test(fileName)) {
    warnings.push('Binary .DWG file uploaded. Export as DXF or PDF/PNG for automated vector & OCR room boundary extraction, or enter verified room dimensions below.');
  }

  const extractedTextLines = [
    `Floor Plan: ${parsed.documentTitle || fileName}`,
    parsed.customerName ? `Customer: ${parsed.customerName}` : 'Customer: Unassigned / Not Visible',
    parsed.propertyCode ? `Property: ${parsed.propertyCode}` : null,
    parsed.location ? `Location: ${parsed.location}` : null,
    parsed.revision ? `Revision: ${parsed.revision}` : null,
    computedCarpetSqft ? `Carpet Area: ${computedCarpetSqft} sq. ft.` : null,
    parsed.builtUpAreaSqft ? `Built-up Area: ${parsed.builtUpAreaSqft} sq. ft.` : null,
    ...rooms.map(
      (r) =>
        `Room: ${r.name} (${r.roomType}) — ${r.dimensionLabel}${r.approxAreaSqft ? ` (~${r.approxAreaSqft} sq.ft)` : ''} [Confidence: ${Math.round((r.confidence || 0.5) * 100)}%]`
    )
  ].filter(Boolean);

  return {
    ...parsed,
    totalAreaSqft: computedCarpetSqft,
    carpetAreaSqft: computedCarpetSqft,
    builtUpAreaSqft: parsed.builtUpAreaSqft ?? null,
    analysisProvider,
    confidence,
    measuredRoomCount: measuredRooms.length,
    uncertainRoomCount: uncertainRooms.length,
    hasOwnerIdentity,
    suggestedProjectMatch,
    warnings,
    extractedText: extractedTextLines.join('\n'),
    boqAdvisoryNote:
      uncertainRooms.length > 0
        ? 'Some room dimensions are uncertain or unreadable; manual site verification is required before final BOQ.'
        : 'All detected dimensions require designer approval prior to final 2D/3D and BOQ generation.'
  };
}
