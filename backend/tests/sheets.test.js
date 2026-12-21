import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {
  resolveGoogleSheetExportUrl,
  parseCsvText,
  parseAnySheetBuffer,
  mapSheetRowToLead
} from '../src/services/crmSheetService.js';

const BASE = 'http://localhost:4000';

async function loginAdmin() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@example.com', password: 'Password123!', portal: 'admin' })
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  return body.token;
}

test('CRM Excel Sheets & Google Sheets Export/Import Suite', async (t) => {
  await t.test('S1. Google Sheets URL resolver & SSRF guard', () => {
    const out = resolveGoogleSheetExportUrl('https://docs.google.com/spreadsheets/d/1AbCDefGhiJkLMnOpQr/edit#gid=123');
    assert.equal(out.sheetId, '1AbCDefGhiJkLMnOpQr');
    assert.equal(out.xlsxUrl, 'https://docs.google.com/spreadsheets/d/1AbCDefGhiJkLMnOpQr/export?format=xlsx&gid=123');

    assert.throws(() => resolveGoogleSheetExportUrl('http://127.0.0.1:4000/secret'));
    assert.throws(() => resolveGoogleSheetExportUrl('https://evil.example.com/spreadsheets/d/123'));
  });

  await t.test('S2. CSV parser & flexible header alias mapping', () => {
    const parsed = parseCsvText('Client Name,Email Address,Mobile,Estimated Budget,Notes\n"Rao, Vikram",vikram.sheet@example.com,+91 98111 22334,2500000,"3BHK, Whitefield"');
    assert.equal(parsed.rawRows.length, 1);
    const mapped = mapSheetRowToLead(parsed.rawRows[0]);
    assert.equal(mapped.name, 'Rao, Vikram');
    assert.equal(mapped.email, 'vikram.sheet@example.com');
    assert.equal(mapped.normalizedPhone, '9811122334');
    assert.equal(mapped.budget, 2500000);
    assert.equal(mapped.notes, '3BHK, Whitefield');
  });

  await t.test('S2b. Multi-format laptop parser handles TSV, JSON & HTML XLS', async () => {
    const tsv = await parseAnySheetBuffer(Buffer.from('Full Name\tEmail\tCity\nAditi Rao\taditi.tsv@example.com\tMysuru'), 'leads.tsv');
    assert.equal(tsv.rawRows.length, 1);
    assert.equal(tsv.rawRows[0]['Full Name'], 'Aditi Rao');

    const jsonRes = await parseAnySheetBuffer(Buffer.from(JSON.stringify([{ name: 'Kiran J', email: 'kiran.json@example.com', budget: 1900000 }])), 'leads.json');
    assert.equal(jsonRes.rawRows.length, 1);
    assert.equal(jsonRes.rawRows[0].email, 'kiran.json@example.com');

    const htmlRes = await parseAnySheetBuffer(Buffer.from('<table><tr><th>Full Name</th><th>Email</th></tr><tr><td>Sana M</td><td>sana.xls@example.com</td></tr></table>'), 'export.xls');
    assert.equal(htmlRes.rawRows.length, 1);
    assert.equal(htmlRes.rawRows[0].Email, 'sana.xls@example.com');
  });

  await t.test('S2c. Real-world lead headers auto-map without email', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Sheet1');
    ws.addRow(['Name', 'Mobile Number', 'Assigned to', 'Remarks as on 9 DEC', 'Next Follow - p']);
    ws.addRow(['Supriya Pandey', '8768742007', 'Busy', 'Call back 11 Dec', 'Call on 10 DEC']);
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());

    const parsed = await parseAnySheetBuffer(buffer, 'Adarsh_Heights_customer_data.xlsx');
    assert.equal(parsed.classification.detectedType, 'CRM_LEADS');
    const mapped = mapSheetRowToLead(parsed.rawRows[0]);
    assert.equal(mapped.name, 'Supriya Pandey');
    assert.equal(mapped.normalizedPhone, '8768742007');
    assert.equal(mapped.assignedTo, 'Busy');
    assert.ok(mapped.notes.includes('Call back 11 Dec'));
    assert.equal(mapped.followUpDate, 'Call on 10 DEC');
  });

  const adminToken = await loginAdmin();

  await t.test('S3. Export CRM Leads as Excel (.xlsx), Google Sheets CSV & Template', async () => {
    const xlsxRes = await fetch(`${BASE}/api/crm/leads/export/excel`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(xlsxRes.status, 200);
    const buf = Buffer.from(await xlsxRes.arrayBuffer());
    assert.equal(buf.slice(0, 2).toString(), 'PK'); // Valid .xlsx zip signature

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    assert.ok(wb.getWorksheet('CRM Leads'));
    assert.ok(wb.getWorksheet('Pipeline Summary'));

    const csvRes = await fetch(`${BASE}/api/crm/leads/export/excel?format=csv`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('"Full Name"'));

    const tplRes = await fetch(`${BASE}/api/crm/leads/import-template`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(tplRes.status, 200);
  });

  await t.test('S4. Upload Excel (.xlsx) & Google Sheets CSV -> Preview -> Duplicate Detection -> Commit Import', async () => {
    const uniq = Date.now();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Leads');
    ws.addRow(['Full Name', 'Email', 'Phone', 'City', 'Property Type', 'Area (Sq. Ft.)', 'Budget', 'Priority', 'Notes']);
    ws.addRow([`Excel Import Lead ${uniq}`, `excel.${uniq}@example.com`, `97777${String(uniq).slice(-5)}`, 'Mumbai', 'Penthouse', 3200, 4800000, 'HIGH', 'Imported directly from Excel']);
    const fileBuf = await wb.xlsx.writeBuffer();

    const prevRes = await fetch(`${BASE}/api/crm/leads/import-sheet/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        fileName: 'leads_upload.xlsx',
        fileBase64: Buffer.from(fileBuf).toString('base64')
      })
    });
    assert.equal(prevRes.status, 200);
    const prev = await prevRes.json();
    assert.equal(prev.totalRows, 1);
    assert.equal(prev.rows[0].isValid, true);
    assert.equal(prev.rows[0].duplicateMatch, null);

    const commitRes = await fetch(`${BASE}/api/crm/leads/import-sheet/commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        leads: prev.rows.map((r) => ({ ...r, action: 'CREATE_NEW' }))
      })
    });
    assert.equal(commitRes.status, 201);
    const committed = await commitRes.json();
    assert.equal(committed.importedCount, 1);

    // Re-preview same Excel file -> must flag duplicateMatch and defaultAction: SKIP
    const prevDupRes = await fetch(`${BASE}/api/crm/leads/import-sheet/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        fileName: 'leads_upload.xlsx',
        fileBase64: Buffer.from(fileBuf).toString('base64')
      })
    });
    const prevDup = await prevDupRes.json();
    assert.ok(prevDup.rows[0].duplicateMatch);
    assert.equal(prevDup.rows[0].defaultAction, 'SKIP');

    // Verify imported lead appears in CRM search
    const searchRes = await fetch(`${BASE}/api/crm/leads?search=${encodeURIComponent(`excel.${uniq}`)}`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const found = await searchRes.json();
    assert.equal(found.length, 1);
    assert.equal(found[0].source, 'Excel Sheet');
  });
});
