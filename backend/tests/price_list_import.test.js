import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { parsePriceListUpload } from '../src/services/priceListImportService.js';

const asBase64 = (value) => Buffer.from(value).toString('base64');

test('CSV price list accepts tier columns and converts rates to integer paise', async () => {
  const result = await parsePriceListUpload({
    fileName: 'rates.csv',
    fileBase64: asBase64('SKU,Unit,Standard Rate,Premium Rate,Luxury Rate,Wastage,GST\nPLY-1,sheet,100.25,150,225,5,18\n')
  });
  assert.deepEqual(result.errors, []);
  assert.ok(result.warnings.some((warning) => warning.includes('No labour rate rows were found')));
  assert.deepEqual(result.rates.map(({ tier, costRatePaise }) => [tier, costRatePaise]), [
    ['Q1', 10025], ['Q2', 15000], ['Q3', 22500]
  ]);
});

test('CSV price list accepts separate tier rows and reports duplicates and missing rates', async () => {
  const result = await parsePriceListUpload({
    fileName: 'rates.csv',
    fileBase64: asBase64('SKU,Unit,Tier,Rate\nPLY-1,sheet,Standard,100\nPLY-1,sheet,Q1,110\nPLY-1,sheet,Luxury,-5\n')
  });
  assert.ok(result.errors.some((error) => error.includes('Duplicate Q1 rate')));
  assert.ok(result.errors.some((error) => error.includes('positive valid rate')));
  assert.ok(result.errors.some((error) => error.includes('missing the Q2 rate')));
});

test('Excel workbook reads material and labour rates from separate worksheets', async () => {
  const workbook = new ExcelJS.Workbook();
  const materials = workbook.addWorksheet('Material Price List');
  materials.addRow(['SKU', 'Unit', 'Standard Rate', 'Premium Rate', 'Luxury Rate']);
  materials.addRow(['PLY-1', 'sheet', 100, 150, 225]);
  const labour = workbook.addWorksheet('Labour Rate');
  labour.addRow(['Work Type', 'Unit', 'Standard Rate', 'Premium Rate', 'Luxury Rate']);
  labour.addRow(['Carpenter', 'day', 1200, 1500, 1800]);
  const result = await parsePriceListUpload({
    fileName: 'rates.xlsx',
    fileBase64: Buffer.from(await workbook.xlsx.writeBuffer()).toString('base64')
  });
  assert.deepEqual(result.errors, []);
  assert.equal(result.rates.length, 3);
  assert.deepEqual(result.labourRates.map(({ trade, tier, ratePaise }) => [trade, tier, ratePaise]), [
    ['Carpenter', 'Q1', 120000],
    ['Carpenter', 'Q2', 150000],
    ['Carpenter', 'Q3', 180000]
  ]);
});

test('legacy XLS files fail clearly instead of being silently accepted', async () => {
  await assert.rejects(
    parsePriceListUpload({ fileName: 'rates.xls', fileBase64: asBase64('data') }),
    /\.xls files are not supported/
  );
});
