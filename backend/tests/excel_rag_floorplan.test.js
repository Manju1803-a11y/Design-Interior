import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';

const BASE = process.env.TEST_API_URL || 'http://localhost:4000';

async function req(path, options = {}, token = null) {
  const headers = { ...(options.headers || {}) };
  if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, headers: res.headers, body };
}

async function login(email, portal = 'admin') {
  const res = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'Password123!', portal })
  });
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body;
}

/**
 * Generates a realistic 4-worksheet Excel fixture matching
 * "QUOTE- Mr. Vikram- Udbhav Gokulam - 3BHK- V5.xlsx"
 */
async function buildVikramQuotationFixture() {
  const wb = new ExcelJS.Workbook();

  // Worksheet 1: Master Data (Key-Value layout + split mobile number across adjacent cells)
  const ws1 = wb.addWorksheet('Master Data');
  ws1.addRow(['DEZINE STREET STUDIO LLP — QUOTATION MASTER DATA']);
  ws1.addRow(['Customer Name', 'Mr. Vikram Tota']);
  ws1.addRow(['Address', 'Udbhav Gokulam, Bangalore']);
  ws1.addRow(['Mobile', '+91-', '8050085205']);
  ws1.addRow(['Quotation Number', 'DSS/2026-27/0885']);
  ws1.addRow(['Quotation Date', '05.12.2026']);
  ws1.addRow(['Revision', 5]);
  ws1.addRow(['Enquiry Number', 885]);
  ws1.addRow(['Enquiry Date', '13.10.2026']);
  ws1.addRow(['Category', 'Interior']);
  ws1.addRow(['Location', 'On Site']);

  // Worksheet 2: Table 1 (Headers at Row 12!)
  const ws2 = wb.addWorksheet('Table 1');
  for (let i = 1; i <= 11; i++) {
    ws2.addRow(i === 1 ? ['DEZINE STREET STUDIO LLP'] : i === 2 ? ['QUOTATION: DSS/2026-27/0885'] : []);
  }
  // Row 12: Actual Table Headers
  ws2.addRow(['Sl No', 'Item Description', 'HSN Code', 'Length (Ft)', 'Height (Ft)', 'Quantity (Sqft)', 'Rate (INR)', 'Amount (INR)']);

  // Section 1: KITCHEN (Subtotal = 540,660)
  ws2.addRow(['', 'KITCHEN']);
  ws2.addRow([1, 'Modular Base Cabinets (BWP 710)', '9403', 18, 2.75, 49.5, 2200, { formula: 'F14*G14', result: 240660 }]);
  ws2.addRow([2, 'Modular Wall & Tall Units + Pantry', '9403', 18, 5, 90, 2000, 300000]);
  ws2.addRow([3, 'Kitchen Countertop Stone Provision', '6802', '', '', '', 'On Actuals', 'On Actuals']);
  ws2.addRow(['', 'Sub Total - KITCHEN', '', '', '', '', '', { formula: 'SUM(H14:H16)', result: 540660 }]);

  // Section 2: UTILITY AREA (Subtotal = 93,300)
  ws2.addRow(['', 'UTILITY AREA']);
  ws2.addRow([1, 'Utility Storage & Sink Base Unit', '9403', 8, 7, 56, 1666, 93300]);
  ws2.addRow(['', 'Sub Total - UTILITY AREA', '', '', '', '', '', 93300]);

  // Section 3: LIVING AREA (Subtotal = 279,025)
  ws2.addRow(['', 'LIVING AREA']);
  ws2.addRow([1, 'TV Unit & Fluted Back Panelling', '9403', 12, 9, 108, 1850, 199800]);
  ws2.addRow([2, 'Foyer Shoe Rack & Crockery Unit', '9403', 6, 7, 42, 1886, 79225]);
  ws2.addRow([3, 'Decorative Wall Art Frame', '9403', '', '', '', 'Lumsum', 'Lumsum']);
  ws2.addRow(['', 'Sub Total - LIVING AREA', '', '', '', '', '', 279025]);

  // Section 4: MASTER BEDROOM - 1 (Subtotal = 183,816)
  ws2.addRow(['', 'MASTER BEDROOM - 1']);
  ws2.addRow([1, 'Master Wardrobe with Loft (HDHMR)', '9403', 10, 9.5, 95, 1935, 183816]);
  ws2.addRow([2, 'Dresser Mirror & Vanity', '9403', '', '', '', 'TBD', 'TBD']);
  ws2.addRow(['', 'Sub Total - MASTER BEDROOM - 1', '', '', '', '', '', 183816]);

  // Section 5: BEDROOM - 2 (Subtotal = 136,350)
  ws2.addRow(['', 'BEDROOM - 2']);
  ws2.addRow([1, 'Sliding Wardrobe with Study Unit', '9403', 8, 9, 72, 1893, 136350]);
  ws2.addRow(['', 'Sub Total - BEDROOM - 2', '', '', '', '', '', 136350]);

  // Section 6: BEDROOM - 3 (Subtotal = 143,940)
  ws2.addRow(['', 'BEDROOM - 3']);
  ws2.addRow([1, 'Hinged Wardrobe & Loft', '9403', 8.5, 9, 76.5, 1881, 143940]);
  ws2.addRow([2, 'Complimentary Curtain Pelmet', '9403', '', '', '', 'Complimentary', 'Complimentary']);
  ws2.addRow(['', 'Sub Total - BEDROOM - 3', '', '', '', '', '', 143940]);

  // Totals & Payment Terms
  ws2.addRow(['', 'Subtotal', '', '', '', '', '', { formula: 'SUM(H17,H20,H24,H28,H31,H35)', result: 1377091 }]);
  ws2.addRow(['', 'Discount', '', '', '', '', '', 41000]);
  ws2.addRow(['', 'Final Quotation Before GST', '', '', '', '', '', { formula: 'H36-H37', result: 1336091 }]);
  ws2.addRow(['', 'GST 18% Extra as applicable']);
  ws2.addRow(['', 'Payment Terms: 10% Booking, 40% Design Freeze, 40% Before Dispatch, 10% On Handover']);

  // Worksheet 3: Sheet1 (Additional items + unlabeled numeric cell)
  const ws3 = wb.addWorksheet('Sheet1');
  ws3.addRow(['Item', 'Status']);
  ws3.addRow(['Owen open close oven provision', 'Added']);
  ws3.addRow(['Tandem Drawers and Tandem Bottle Pull Out', 'Added']);
  ws3.addRow(['Rolling shutter', 'Added']);
  ws3.addRow(['Rolling shutter mechanism', 'Added']);
  ws3.addRow(['Dining additional false ceiling', 'Added']);
  ws3.addRow(['Jhoola in balcony', 'Complimentary']);
  ws3.addRow([45000]); // Unlabeled numeric cell -> MUST be flagged NEEDS_REVIEW

  // Worksheet 4: Add Ons
  const ws4 = wb.addWorksheet('Add Ons');
  ws4.addRow(['Item', 'Status']);
  ws4.addRow(['Acrylic in Kitchen instead of Laminate', 'As per Actuals']);
  ws4.addRow(['PU / Deco in Hall', 'As per Actuals']);
  ws4.addRow(['Utility Granite, Sink and Tap', 'As per Actuals']);
  ws4.addRow(['Utility Base Unit, Center Unit and Loft', 'Added']);
  ws4.addRow(['Utility Janitor Unit', 'Added']);
  ws4.addRow(['Foyer False Ceiling', 'As per Actuals']);
  ws4.addRow(['Foyer Area Covering', 'As per Actuals']);
  ws4.addRow(['Kitchen Granite, Sink and Tap', 'As per Actuals']);
  ws4.addRow(['Kitchen Dado Tiles', 'As per Actuals']);
  ws4.addRow(['False Ceiling in Hall, Dining and Bedrooms', 'As per Actuals']);
  ws4.addRow(['Utility Area Design', 'Added']);

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/**
 * Generates a valid 27-page PDF buffer matching
 * "Mr Sanjay - Design Document - Dezine Street.pdf"
 */
function buildSanjay27PagePdfFixture() {
  const pageContents = [
    'Mr. Sanjay - Interior Design Proposal - Dezine Street Studio LLP',
    'TV Unit 3D View - Living Room with Warm Ivory and Muted Bronze Profile Lighting',
    'TV Unit Render Option 1 - Fluted Panel with UL 695 Sepia Beige Laminate',
    'TV Unit Render Option 2 - Matte Charcoal Back Panel with Cove Lighting',
    'Sofa Back Wall 3D View - Living Room Feature Panel',
    'Sofa Back Wall Render - Warm Ivory and Bronze Trim',
    'Shoe Rack with Wall Partition 3D View - Foyer Entry',
    'Shoe Rack with Wall Partition Render - DC 635 Off White Laminate',
    'Kitchen 3D View - Modular L-Shaped Kitchen Layout',
    'Kitchen Render Option 1 - 5156 FU Pastel Green Shutters with Quartz Countertop',
    'Kitchen Render Option 2 - DC 635 Off White and Warm Wood Tall Unit',
    'Kitchen Render Option 3 - Overhead Cabinets with Under-Cabinet Strip Lighting',
    'Master Bedroom 3D View - King Bed and Cove Ceiling',
    'Master Bedroom Wardrobe 3D View - Full Height Loft',
    'Master Bedroom Wardrobe Render Option 1 - UL 695 Sepia Beige and Bronze Handles',
    'Master Bedroom Wardrobe Render Option 2 - DC 635 Off White Fluted Shutters',
    'Bedroom 2 3D View - Guest Bedroom Layout',
    'Bedroom 2 Wardrobe Render Option 1 - 5156 FU Pastel Green Matte Finish',
    'Bedroom 2 Study & Bed Wall 3D',
    'Bedroom 2 Lighting Layout - 3000K Warm White Cove Light',
    'Vanity Option 1 - Master Bathroom Mirror and Storage',
    'Vanity Option 2 - Floating Quartz Vanity Counter',
    'Bedroom 2 Wardrobe Alternative 3D View',
    'Bedroom 2 Wardrobe Render Option 2 - UL 695 Sepia Beige with Profile Lighting',
    'Vanity Render Option 3 - Common Bathroom Wash Basin Unit',
    'Vanity Render Option 4 - Compact Mirror Cabinet',
    'Thank You - Dezine Street Studio LLP'
  ];

  // Construct valid minimal PDF with 27 /Page objects + 27 content stream objects
  const objects = [];
  const pageCount = pageContents.length;
  // Obj 1: Catalog, Obj 2: Pages
  const pageObjNums = [];
  for (let i = 0; i < pageCount; i++) {
    pageObjNums.push(3 + i * 2);
  }
  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageCount} >>\nendobj\n`);

  for (let i = 0; i < pageCount; i++) {
    const pageObj = 3 + i * 2;
    const contentObj = 4 + i * 2;
    const escaped = pageContents[i].replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    const stream = `BT /F1 12 Tf 40 720 Td (${escaped}) Tj ET`;
    objects.push(`${pageObj} 0 obj\n<< /Type /Page /Parent 2 0 R /Contents ${contentObj} 0 R >>\nendobj\n`);
    objects.push(`${contentObj} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`);
  }

  return Buffer.from(`%PDF-1.4\n${objects.join('\n')}%%EOF\n`, 'latin1');
}

/**
 * Generates a valid minimal PNG buffer with an embedded tEXt metadata chunk
 * containing visible floor plan labels for deterministic offline testing.
 */
function buildPngWithTextChunk(labelText) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const makeChunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4); // simplified CRC placeholder for test buffer
    return Buffer.concat([len, typeBuf, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const textData = Buffer.from(`Description\0${labelText}`, 'utf8');
  return Buffer.concat([sig, makeChunk('IHDR', ihdr), makeChunk('tEXt', textData), makeChunk('IEND', Buffer.alloc(0))]);
}

test('DEZINE STREET Master Suite — Excel Quotation Fix, PDF RAG, Floor Plan Analysis & Data Isolation', async (t) => {
  const admin = await login('admin@example.com', 'admin');
  const custA = await login('customer@example.com', 'customer');
  const custB = await login('rahul.customer@example.com', 'customer');

  const custAProjects = (await req('/api/projects', {}, custA.token)).body;
  const custBProjects = (await req('/api/projects', {}, custB.token)).body;
  assert.ok(custAProjects.length >= 1);
  assert.ok(custBProjects.length >= 1);
  const vikramTargetProject = custAProjects[0];
  const sanjayTargetProject = custBProjects[0];

  const vikramBuf = await buildVikramQuotationFixture();
  const sanjayPdfBuf = buildSanjay27PagePdfFixture();
  const floorPlanABuf = buildPngWithTextChunk(
    `1278 sq. ft.\nKitchen: 8'0" x 7'3"\nBedroom: 10'0" x 10'6"\nMaster Bedroom: 11'6" x 12'6"\nDining: 15'9" x 9'6"\nLiving Room: 16'9" x 12'3"\nBedroom: 11'0" x 11'0"\nToilets\nSit-out`
  );
  const floorPlanBBuf = buildPngWithTextChunk(
    `Floor Plan C-222\nCustomer: Mr. Vikram\nLocation: Udbhav Gokulam, Varthur, Bengaluru\nRevision: 18-09-2026 R1\nBedroom 01: 12'0" x 11'0"\nBedroom 02: 10'6" x 10'0"\nBedroom 03 (unclear dimension)\nKitchen: 9'0" x 8'0"\nUtility\nDining: 14'0" x 10'0"\nLiving: 16'0" x 12'0"\nWalk-in Wardrobe\nBalcony\nFoyer\nToilets`
  );

  // ── PART A: EXCEL IMPORT TESTS ──────────────────────────────────────────────
  let quotationPreview = null;

  await t.test('EX-01 to EX-17: Vikram Quotation Workbook Multi-Sheet Parse, Reconciliation & Zero-Fake-Lead Guard', async () => {
    const res = await req(
      '/api/crm/leads/import-sheet/preview',
      {
        method: 'POST',
        body: JSON.stringify({
          fileName: 'QUOTE- Mr. Vikram- Udbhav Gokulam - 3BHK- V5.xlsx',
          fileBase64: vikramBuf.toString('base64')
        })
      },
      admin.token
    );

    assert.equal(res.status, 200);
    // EX-02: Detect all 4 worksheets
    assert.equal(res.body.worksheetCount, 4);
    const wsNames = res.body.worksheets.map((w) => w.name);
    assert.deepEqual(wsNames, ['Master Data', 'Table 1', 'Sheet1', 'Add Ons']);

    // EX-03: Master Data detected as KEY_VALUE
    const masterWs = res.body.worksheets.find((w) => w.name === 'Master Data');
    assert.equal(masterWs.layoutType, 'KEY_VALUE');

    // EX-15: Classified as QUOTATION, never treated as 7 CRM leads
    assert.equal(res.body.classification.detectedType, 'QUOTATION');
    assert.equal(res.body.rows.length, 0);

    const q = res.body.quotation;
    assert.ok(q, 'Quotation preview payload must exist');
    quotationPreview = q;

    // EX-04: Table 1 header row detected at row 12
    assert.equal(q.table.headerRowNumber, 12);

    // EX-05, EX-06, EX-07: Master Data extraction including split mobile number & no fake email
    assert.equal(q.masterData.customerName, 'Mr. Vikram Tota');
    assert.equal(q.masterData.address, 'Udbhav Gokulam, Bangalore');
    assert.equal(q.masterData.mobile, '+91- 8050085205');
    assert.equal(q.masterData.quotationNumber, 'DSS/2026-27/0885');
    assert.equal(q.masterData.quotationDate, '05.12.2026');
    assert.equal(String(q.masterData.revision), '5');
    assert.equal(String(q.masterData.enquiryNumber), '885');
    assert.equal(q.masterData.enquiryDate, '13.10.2026');
    assert.equal(q.masterData.email, '');

    // EX-08: All 6 section subtotals match
    assert.equal(q.table.sections.length, 6);
    const bySec = Object.fromEntries(q.table.sections.map((s) => [s.name, s.effectiveSubtotal]));
    assert.equal(bySec['KITCHEN'], 540660);
    assert.equal(bySec['UTILITY AREA'], 93300);
    assert.equal(bySec['LIVING AREA'], 279025);
    assert.equal(bySec['MASTER BEDROOM - 1'], 183816);
    assert.equal(bySec['BEDROOM - 2'], 136350);
    assert.equal(bySec['BEDROOM - 3'], 143940);

    // EX-12: Special values preserved (not converted to 0)
    const onActualsItem = q.table.items.find((i) => i.itemDescription.includes('Countertop'));
    const lumsumItem = q.table.items.find((i) => i.itemDescription.includes('Wall Art'));
    const tbdItem = q.table.items.find((i) => i.itemDescription.includes('Dresser Mirror'));
    const compItem = q.table.items.find((i) => i.itemDescription.includes('Curtain Pelmet'));
    assert.equal(onActualsItem.amount, 'On Actuals');
    assert.equal(lumsumItem.amount, 'Lumsum');
    assert.equal(tbdItem.amount, 'TBD');
    assert.equal(compItem.amount, 'Complimentary');

    // EX-13 & EX-14: Totals, Discount, Pre-GST & Reconciliation
    assert.equal(q.summary.subtotal, 1377091);
    assert.equal(q.summary.discount, 41000);
    assert.equal(q.summary.finalBeforeGst, 1336091);
    assert.equal(q.summary.reconciliationPassed, true);
    assert.match(q.summary.gstNote, /18%/i);

    // EX-10: Sheet1 additional items + unlabeled numeric cell flagged NEEDS_REVIEW
    assert.equal(q.additionalItems.length, 6);
    assert.ok(q.additionalItems.some((a) => a.item.includes('Jhoola') && a.status === 'Complimentary'));
    assert.equal(q.reviewItems.length, 1);
    assert.equal(q.reviewItems[0].value, 45000);
    assert.equal(q.reviewItems[0].reviewStatus, 'NEEDS_REVIEW');

    // EX-11: Add Ons extracted & kept separate from final quotation total
    assert.equal(q.addOns.length, 11);
    assert.ok(q.addOns.some((a) => a.item.includes('Acrylic') && a.status === 'As per Actuals'));

    // EX-16: Importing as CRM Lead does NOT invent fake email; Customer creation rejects missing email
    const leadRes = await req(
      '/api/crm/leads/import-quotation/commit',
      {
        method: 'POST',
        body: JSON.stringify({ actionType: 'CRM_LEAD', quotation: quotationPreview })
      },
      admin.token
    );
    assert.equal(leadRes.status, 201);
    assert.equal(leadRes.body.lead.email, null);
    assert.equal(leadRes.body.lead.name, 'Mr. Vikram Tota');

    const custNoEmail = await req(
      '/api/crm/leads/import-quotation/commit',
      {
        method: 'POST',
        body: JSON.stringify({ actionType: 'CUSTOMER', quotation: quotationPreview })
      },
      admin.token
    );
    assert.equal(custNoEmail.status, 400);
  });

  // ── PART B: PDF EXTRACTION & DATA ISOLATION TESTS ───────────────────────────
  let sanjayDocId = null;
  let vikramQuoteDocId = null;

  await t.test('PDF-01 to PDF-07: Ingest 27-page Mr. Sanjay PDF, separate options, extract laminate codes, isolate from Vikram', async () => {
    const upRes = await req(
      '/api/ai/documents/upload',
      {
        method: 'POST',
        body: JSON.stringify({
          fileName: 'Mr Sanjay - Design Document - Dezine Street.pdf',
          base64Data: sanjayPdfBuf.toString('base64'),
          mimeType: 'application/pdf',
          projectId: sanjayTargetProject.id
        })
      },
      admin.token
    );
    assert.equal(upRes.status, 201);
    sanjayDocId = upRes.body.id;
    assert.equal(upRes.body.pageCount, 27);
    assert.equal(upRes.body.category, 'DESIGN_PDF');

    const preview = await req(`/api/ai/documents/${sanjayDocId}/preview`, {}, admin.token);
    assert.equal(preview.status, 200);
    assert.equal(preview.body.pageCount, 27);
    const sd = preview.body.structuredData;
    assert.ok(sd.designCategories.includes('TV Unit'));
    assert.ok(sd.designCategories.includes('Kitchen'));
    assert.ok(sd.designCategories.includes('Master Bedroom'));
    assert.ok(sd.designCategories.includes('Bedroom 2'));
    assert.ok(sd.designCategories.includes('Vanity'));
    assert.ok(sd.materialCodes.some((c) => c.includes('UL 695')));
    assert.ok(sd.materialCodes.some((c) => c.includes('DC 635')));
    assert.ok(sd.materialCodes.some((c) => c.includes('5156 FU')));
    // Separate render options preserved
    assert.ok(sd.renderOptions.length >= 6);
    assert.ok(preview.body.chunks.some((c) => c.pageNumber === 24 && c.content.includes('Option 2')));
  });

  // ── PART C: FLOOR PLAN ANALYSIS TESTS ───────────────────────────────────────
  let fpADocId = null;
  let fpBDocId = null;

  await t.test('FP-01 to FP-09: Floor Plan A unassigned (1278 sq.ft) & Floor Plan B (C-222, Mr. Vikram) requires confirmation', async () => {
    const upA = await req(
      '/api/ai/documents/upload',
      {
        method: 'POST',
        body: JSON.stringify({
          fileName: 'Floor_Plan_A.png',
          base64Data: floorPlanABuf.toString('base64'),
          mimeType: 'image/png'
        })
      },
      admin.token
    );
    assert.equal(upA.status, 201);
    fpADocId = upA.body.id;
    assert.equal(upA.body.projectId, null);
    assert.equal(upA.body.status, 'NEEDS_REVIEW');

    const prevA = await req(`/api/ai/documents/${fpADocId}/preview`, {}, admin.token);
    assert.equal(prevA.body.structuredData.totalAreaSqft, 1278);
    assert.equal(prevA.body.structuredData.hasOwnerIdentity, false);
    assert.ok(prevA.body.structuredData.rooms.some((r) => r.name === 'Kitchen' && r.lengthFt === 8));
    assert.ok(prevA.body.structuredData.rooms.some((r) => r.name === 'Master Bedroom' && r.lengthFt === 11.5));

    const upB = await req(
      '/api/ai/documents/upload',
      {
        method: 'POST',
        body: JSON.stringify({
          fileName: 'Floor_Plan_C-222_Vikram.png',
          base64Data: floorPlanBBuf.toString('base64'),
          mimeType: 'image/png'
        })
      },
      admin.token
    );
    assert.equal(upB.status, 201);
    fpBDocId = upB.body.id;
    // Must stay unassigned until admin confirms
    assert.equal(upB.body.projectId, null);
    assert.equal(upB.body.status, 'NEEDS_REVIEW');

    const prevB = await req(`/api/ai/documents/${fpBDocId}/preview`, {}, admin.token);
    assert.equal(prevB.body.structuredData.propertyCode, 'C-222');
    assert.match(prevB.body.structuredData.customerName, /Vikram/i);
    const uncertainRoom = prevB.body.structuredData.rooms.find((r) => r.name.includes('Bedroom 03'));
    assert.ok(uncertainRoom && uncertainRoom.isUncertain === true && uncertainRoom.lengthFt === null);

    // Admin confirms Floor Plan B association with Vikram's project
    const confB = await req(
      `/api/ai/documents/${fpBDocId}/confirm-project`,
      {
        method: 'POST',
        body: JSON.stringify({ projectId: vikramTargetProject.id, markIndexed: true })
      },
      admin.token
    );
    assert.equal(confB.status, 200);
    assert.equal(confB.body.projectId, vikramTargetProject.id);
    assert.equal(confB.body.status, 'INDEXED');
  });

  // ── PART D: RAG AI QUERIES, SOURCE CITATIONS & ISOLATION TESTS ──────────────
  await t.test('RAG-01 to RAG-13: Upload Vikram Quote to Knowledge Base, Verify Citations, Isolation & No Fabrication', async () => {
    const upQuote = await req(
      '/api/ai/documents/upload',
      {
        method: 'POST',
        body: JSON.stringify({
          fileName: 'QUOTE- Mr. Vikram- Udbhav Gokulam - 3BHK- V5.xlsx',
          base64Data: vikramBuf.toString('base64'),
          projectId: vikramTargetProject.id
        })
      },
      admin.token
    );
    assert.equal(upQuote.status, 201);
    vikramQuoteDocId = upQuote.body.id;

    // Confirm & index Vikram's quotation document
    const confQ = await req(
      `/api/ai/documents/${vikramQuoteDocId}/confirm-project`,
      { method: 'POST', body: JSON.stringify({ projectId: vikramTargetProject.id, markIndexed: true }) },
      admin.token
    );
    assert.equal(confQ.status, 200);
    assert.equal(confQ.body.status, 'INDEXED');

    // RAG-01: Ask about Vikram's quotation total
    const qTotal = await req(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ message: 'What is the total quotation amount for Mr. Vikram?', projectId: vikramTargetProject.id }) },
      custA.token
    );
    assert.equal(qTotal.status, 200);
    assert.match(qTotal.body.reply, /13,36,091/);
    assert.ok(qTotal.body.sources.some((s) => s.fileName.includes('Vikram')));

    // RAG-02: Ask for kitchen subtotal
    const qKitchen = await req(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ message: 'Explain the kitchen quotation subtotal', projectId: vikramTargetProject.id }) },
      custA.token
    );
    assert.equal(qKitchen.status, 200);
    assert.match(qKitchen.body.reply, /5,40,660/);

    // RAG-03: Ask about Sheet1 additional items
    const qSheet1 = await req(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ message: 'What additional items are included in Sheet1?', projectId: vikramTargetProject.id }) },
      custA.token
    );
    assert.equal(qSheet1.status, 200);
    assert.match(qSheet1.body.reply, /Jhoola|Rolling shutter|Tandem/i);

    // RAG-04: Ask about payment terms
    const qPay = await req(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ message: 'Explain the payment terms in the quotation', projectId: vikramTargetProject.id }) },
      custA.token
    );
    assert.equal(qPay.status, 200);
    assert.match(qPay.body.reply, /10% Booking|Design Freeze/i);

    // RAG-05: Ask for C-222 room dimensions
    const qFloor = await req(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ message: 'What are the dimensions of Bedroom 01 in C-222?', projectId: vikramTargetProject.id }) },
      custA.token
    );
    assert.equal(qFloor.status, 200);
    assert.match(qFloor.body.reply, /Bedroom 01|12'0"/i);
    assert.ok(qFloor.body.sources.some((s) => s.fileName.includes('C-222')));

    // RAG-06 & RAG-07: Ask about Sanjay's bedroom design & laminate codes on Sanjay's project
    const qSanjay = await req(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ message: 'Which laminate is used in Mr. Sanjay master bedroom wardrobe?', projectId: sanjayTargetProject.id }) },
      custB.token
    );
    assert.equal(qSanjay.status, 200);
    assert.match(qSanjay.body.reply, /UL 695|DC 635/i);
    assert.ok(qSanjay.body.sources.some((s) => s.fileName.includes('Mr Sanjay')));

    // RAG-09: Strict isolation — Vikram's project MUST NOT retrieve Sanjay's private PDF!
    const crossCheck = await req(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ message: 'Which laminate is used in Mr. Sanjay master bedroom wardrobe?', projectId: vikramTargetProject.id }) },
      custA.token
    );
    assert.equal(crossCheck.status, 200);
    assert.ok(!crossCheck.body.sources.some((s) => s.fileName.includes('Mr Sanjay')));
    assert.ok(!crossCheck.body.reply.includes('UL 695 Sepia Beige'));

    // RAG-10: Role-based document access — Customer A cannot preview Sanjay's document or unassigned Floor Plan A
    const unauthPreview = await req(`/api/ai/documents/${sanjayDocId}/preview`, {}, custA.token);
    assert.equal(unauthPreview.status, 403);
    const unauthFpA = await req(`/api/ai/documents/${fpADocId}/preview`, {}, custA.token);
    assert.equal(unauthFpA.status, 403);

    // Admin retrieval test endpoint
    const retTest = await req(
      '/api/ai/knowledge/test',
      { method: 'POST', body: JSON.stringify({ query: 'kitchen subtotal 540660', projectId: vikramTargetProject.id }) },
      admin.token
    );
    assert.equal(retTest.status, 200);
    assert.ok(retTest.body.matchCount >= 1);
  });

  // Cleanup test knowledge documents so repeated runs stay clean
  await t.test('Cleanup: Delete temporary test knowledge documents', async () => {
    for (const id of [sanjayDocId, vikramQuoteDocId, fpADocId, fpBDocId].filter(Boolean)) {
      const del = await req(`/api/ai/documents/${id}`, { method: 'DELETE' }, admin.token);
      assert.equal(del.status, 200);
    }
  });
});
