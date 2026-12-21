import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateProjectQuantities } from '../src/services/quantityEngine.js';

test('geometry BOM uses cost rates and consumes stock once across rows', () => {
  const plywood = {
    id: 'ply-1',
    sku: 'PLY-BWP-710',
    name: 'BWP Plywood',
    category: 'Plywood',
    unit: 'sheet',
    costPrice: 2000,
    unitPrice: 3000,
    stockQty: 1,
    wastagePct: 0
  };

  const result = calculateProjectQuantities({
    project: { areaSqft: 100 },
    rooms: [{ id: 'room-1', name: 'Bedroom', roomType: 'Bedroom', lengthFt: 10, widthFt: 10, heightFt: 9 }],
    components: [
      { id: 'wardrobe-1', roomName: 'Bedroom', componentType: 'wardrobe', name: 'Wardrobe A', lengthFt: 6, widthFt: 2, heightFt: 8 },
      { id: 'wardrobe-2', roomName: 'Bedroom', componentType: 'wardrobe', name: 'Wardrobe B', lengthFt: 6, widthFt: 2, heightFt: 8 }
    ],
    materials: [plywood]
  });

  const plywoodRows = result.bomRows.filter((row) => row.materialId === plywood.id);
  assert.ok(plywoodRows.length >= 2);
  assert.equal(plywoodRows[0].availableStock, 1);
  assert.equal(plywoodRows[0].totalCost, plywoodRows[0].finalQty * plywood.costPrice);
  const totalFinalQty = plywoodRows.reduce((sum, row) => sum + row.finalQty, 0);
  const totalRequiredBuyQty = plywoodRows.reduce((sum, row) => sum + row.requiredBuyQty, 0);
  assert.equal(totalRequiredBuyQty, Math.max(0, totalFinalQty - plywood.stockQty));
});
