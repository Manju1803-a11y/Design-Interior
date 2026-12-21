import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateProjectQuantities } from '../src/services/quantityEngine.js';
import { calculateThreeTierEstimates, PRICING_TIERS } from '../src/services/threeTierPricingEngine.js';

const project = { id: 'project-1', areaSqft: 100 };
const rooms = [{ id: 'room-1', name: 'Living', roomType: 'Living Room', lengthFt: 10, widthFt: 10, heightFt: 9 }];
const pricingConfig = {
  pricingMethod: 'MARKUP',
  markupPct: 20,
  overheadPct: 5,
  contingencyPct: 2,
  taxPct: 18,
  installationCostPaise: 10000,
  transportCostPaise: 5000,
  otherDirectCostPaise: 0
};

function fixtureRates() {
  const materials = [
    { id: 'tile', sku: 'FLR-KAJ-02', name: 'Tile', category: 'Flooring', unit: 'sqft', unitPrice: 1, costPrice: 1, wastagePct: 5 },
    { id: 'marble', sku: 'FLR-BOT-01', name: 'Marble', category: 'Flooring', unit: 'sqft', unitPrice: 1, costPrice: 1, wastagePct: 5 },
    { id: 'ceiling', sku: 'CLG-GYP-01', name: 'Ceiling', category: 'Ceiling', unit: 'sqft', unitPrice: 1, costPrice: 1, wastagePct: 5 },
    { id: 'strip', sku: 'LGT-PRF-02', name: 'Strip', category: 'Lighting', unit: 'meter', unitPrice: 1, costPrice: 1, wastagePct: 5 },
    { id: 'cob', sku: 'LGT-PHL-01', name: 'COB', category: 'Lighting', unit: 'unit', unitPrice: 1, costPrice: 1, wastagePct: 5 },
    { id: 'paint', sku: 'PNT-ROY-01', name: 'Paint', category: 'Paint', unit: 'sqft', unitPrice: 1, costPrice: 1, wastagePct: 5 },
    { id: 'switch', sku: 'ELE-LEG-01', name: 'Switch', category: 'Electrical', unit: 'point', unitPrice: 1, costPrice: 1, wastagePct: 5 }
  ];
  const materialRates = [];
  const labourRates = [];
  for (const tier of PRICING_TIERS) {
    const calculation = calculateProjectQuantities({ project, rooms, materials, packageTier: tier.packageTier });
    for (const row of calculation.bomRows) {
      if (!materialRates.some((rate) => rate.sku === row.sku && rate.tier === tier.key)) {
        materialRates.push({ sku: row.sku, tier: tier.key, unit: row.unit, costRatePaise: tier.key === 'Q1' ? 10000 : tier.key === 'Q2' ? 20000 : 30000, wastagePct: 0 });
      }
    }
    for (const labour of calculation.labourRequirements) {
      if (!labourRates.some((rate) => rate.trade === labour.trade && rate.tier === tier.key)) {
        labourRates.push({ trade: labour.trade, tier: tier.key, unit: 'day', ratePaise: tier.key === 'Q1' ? 100000 : tier.key === 'Q2' ? 200000 : 300000 });
      }
    }
  }
  return { materials, materialRates, labourRates };
}

test('three tiers use independent imported rates and paise-based markup and tax', () => {
  const { materials, materialRates, labourRates } = fixtureRates();
  const results = calculateThreeTierEstimates({ project, rooms, materials, materialRates, labourRates, pricingConfig });

  assert.deepEqual(results.map((result) => result.tier), ['Q1', 'Q2', 'Q3']);
  assert.ok(results.every((result) => result.status === 'AVAILABLE'));
  assert.ok(results[0].totals.totalPaise < results[1].totals.totalPaise);
  assert.ok(results[1].totals.totalPaise < results[2].totals.totalPaise);
  for (const result of results) {
    assert.equal(result.totals.sellingPricePaise, Math.round(result.totals.internalCostPaise * 1.2));
    assert.equal(result.totals.totalPaise, result.totals.sellingPricePaise + result.totals.taxPaise);
  }
});

test('missing material or labour rates block the tier instead of pricing them as zero', () => {
  const { materials } = fixtureRates();
  const [result] = calculateThreeTierEstimates({ project, rooms, materials, pricingConfig });
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.totals, null);
  assert.ok(result.missingItems.some((item) => item.includes('Missing Q1 material rate')));
  assert.ok(result.missingItems.some((item) => item.includes('Missing Q1 labour rate')));
});

test('target margin uses the margin formula', () => {
  const { materials, materialRates, labourRates } = fixtureRates();
  const result = calculateThreeTierEstimates({
    project,
    rooms,
    materials,
    materialRates,
    labourRates,
    pricingConfig: { ...pricingConfig, pricingMethod: 'TARGET_MARGIN', targetMarginPct: 20 }
  })[0];
  assert.equal(result.status, 'AVAILABLE');
  assert.equal(result.totals.sellingPricePaise, Math.round(result.totals.internalCostPaise / 0.8));
  assert.equal(result.calculationSnapshot.customerBreakdown.reduce((total, room) => total + room.totalPaise, 0), result.totals.totalPaise);
});

test('invalid geometry blocks approval', () => {
  const { materials, materialRates, labourRates } = fixtureRates();
  const result = calculateThreeTierEstimates({
    project,
    rooms: [{ ...rooms[0], widthFt: 0 }],
    materials,
    materialRates,
    labourRates,
    pricingConfig
  })[0];
  assert.equal(result.status, 'BLOCKED');
  assert.ok(result.missingItems.some((item) => item.includes('invalid widthFt')));
  assert.equal(result.totals, null);
});
