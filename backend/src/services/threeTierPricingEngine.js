import { calculateProjectQuantities } from './quantityEngine.js';

export const PRICING_TIERS = [
  { key: 'Q1', packageTier: 'Standard' },
  { key: 'Q2', packageTier: 'Premium' },
  { key: 'Q3', packageTier: 'Luxury' }
];

const paiseForQuantity = (ratePaise, quantity) => Math.round(Number(ratePaise) * Number(quantity));
const sum = (values) => values.reduce((total, value) => total + value, 0);

function validatePricingConfig(config) {
  const errors = [];
  if (!['MARKUP', 'TARGET_MARGIN'].includes(config?.pricingMethod)) {
    errors.push('Configure pricingMethod as MARKUP or TARGET_MARGIN.');
  }
  const priceSetting = config?.pricingMethod === 'MARKUP' ? config.markupPct : config?.targetMarginPct;
  if (!Number.isFinite(Number(priceSetting)) || Number(priceSetting) < 0 ||
      (config?.pricingMethod === 'TARGET_MARGIN' && Number(priceSetting) >= 100)) {
    errors.push(`Configure a valid ${config?.pricingMethod === 'MARKUP' ? 'markupPct' : 'targetMarginPct'}.`);
  }
  for (const key of ['overheadPct', 'contingencyPct', 'taxPct']) {
    if (!Number.isFinite(Number(config?.[key])) || Number(config[key]) < 0) {
      errors.push(`Configure a valid ${key}.`);
    }
  }
  for (const key of ['installationCostPaise', 'transportCostPaise', 'otherDirectCostPaise']) {
    if (!Number.isSafeInteger(config?.[key]) || config[key] < 0) {
      errors.push(`Configure ${key} as a non-negative integer number of paise.`);
    }
  }
  return errors;
}

function validateGeometry(rooms, components) {
  const errors = [];
  if (!rooms.length) errors.push('Add verified room dimensions before generating estimates.');

  for (const room of rooms) {
    for (const key of ['lengthFt', 'widthFt', 'heightFt']) {
      if (!Number.isFinite(Number(room[key])) || Number(room[key]) <= 0) {
        errors.push(`${room.name || 'Room'} has an invalid ${key}.`);
      }
    }
  }

  for (const component of components) {
    if (!component || typeof component !== 'object') {
      errors.push('Design contains a malformed component.');
      continue;
    }
    const type = String(component.componentType || component.type || '').toLowerCase();
    if (['door', 'window', 'light', 'electrical', 'plumbing', 'plant'].includes(type)) continue;
    for (const [label, aliases] of [
      ['length', ['lengthFt', 'wFt']],
      ['depth', ['widthFt', 'dFt']],
      ['height', ['heightFt', 'hFt']]
    ]) {
      const key = aliases.find((alias) => component[alias] !== undefined);
      if (!key || !Number.isFinite(Number(component[key])) || Number(component[key]) <= 0) {
        errors.push(`${component.name || 'Design component'} has an invalid ${label}.`);
      }
    }
  }
  return errors;
}

function convertMaterialRates(materialRates, tier) {
  return new Map(
    materialRates
      .filter((rate) => rate.tier === tier)
      .map((rate) => [rate.sku, rate])
  );
}

function convertLabourRates(labourRates, tier) {
  return new Map(
    labourRates
      .filter((rate) => rate.tier === tier)
      .map((rate) => [rate.trade.toLowerCase(), rate])
  );
}

function distributeAmount(amount, weights) {
  const totalWeight = sum(weights);
  if (!weights.length) return [];
  if (totalWeight <= 0) return weights.map((_, index) => index === weights.length - 1 ? amount : 0);
  let allocated = 0;
  return weights.map((weight, index) => {
    const share = index === weights.length - 1
      ? amount - allocated
      : Math.floor(amount * weight / totalWeight);
    allocated += share;
    return share;
  });
}

export function calculateThreeTierEstimates({
  project,
  rooms = [],
  components = [],
  designItems = [],
  materials = [],
  materialRates = [],
  labourRates = [],
  pricingConfig,
  designVersions = [],
  config = {}
}) {
  const geometryErrors = validateGeometry(
    rooms,
    [...components, ...designItems].filter((component) => component && typeof component === 'object')
  );
  const pricingErrors = validatePricingConfig(pricingConfig);

  return PRICING_TIERS.map(({ key, packageTier }) => {
    const materialRateBySku = convertMaterialRates(materialRates, key);
    const labourRateByTrade = convertLabourRates(labourRates, key);
    const tierMaterials = materials.map((material) => {
      const rate = materialRateBySku.get(material.sku);
      return rate?.wastagePct === null || rate?.wastagePct === undefined
        ? material
        : { ...material, wastagePct: rate.wastagePct };
    });

    const quantities = calculateProjectQuantities({
      project,
      rooms,
      components,
      designItems,
      materials: tierMaterials,
      config,
      packageTier
    });
    const missingItems = [...geometryErrors, ...pricingErrors];

    const materialLines = quantities.bomRows.map((row) => {
      const rate = materialRateBySku.get(row.sku);
      if (!rate) {
        missingItems.push(`Missing ${key} material rate for ${row.sku} (${row.materialName}) in ${row.roomName}.`);
        return { ...row, priced: false, lineCostPaise: null };
      }
      if (rate.unit !== row.unit) {
        missingItems.push(`Unit mismatch for ${row.sku}: design quantity uses ${row.unit}, price list uses ${rate.unit}.`);
        return { ...row, priced: false, lineCostPaise: null };
      }
      if (!Number.isSafeInteger(rate.costRatePaise) || rate.costRatePaise <= 0) {
        missingItems.push(`Invalid purchase rate for ${row.sku} in ${key}.`);
        return { ...row, priced: false, lineCostPaise: null };
      }
      return {
        roomName: row.roomName,
        componentName: row.componentName,
        sku: row.sku,
        materialName: row.materialName,
        brand: row.brand,
        spec: row.spec,
        grade: rate.grade || null,
        quantity: row.finalQty,
        unit: row.unit,
        wastagePct: row.wastagePct,
        costRatePaise: rate.costRatePaise,
        lineCostPaise: paiseForQuantity(rate.costRatePaise, row.finalQty),
        priced: true
      };
    });

    const labourLines = quantities.labourRequirements.map((requirement) => {
      const rate = labourRateByTrade.get(requirement.trade.toLowerCase());
      if (!rate) {
        missingItems.push(`Missing ${key} labour rate for ${requirement.trade}.`);
        return { trade: requirement.trade, quantity: requirement.plannedDays, unit: 'day', ratePaise: null, lineCostPaise: null };
      }
      if (!['day', 'days'].includes(String(rate.unit).toLowerCase())) {
        missingItems.push(`Labour rate for ${requirement.trade} must use a day unit; price list uses ${rate.unit}.`);
        return { trade: requirement.trade, quantity: requirement.plannedDays, unit: rate.unit, ratePaise: null, lineCostPaise: null };
      }
      if (!Number.isSafeInteger(rate.ratePaise) || rate.ratePaise <= 0) {
        missingItems.push(`Invalid ${key} labour rate for ${requirement.trade}.`);
        return { trade: requirement.trade, quantity: requirement.plannedDays, unit: rate.unit, ratePaise: null, lineCostPaise: null };
      }
      return {
        trade: requirement.trade,
        quantity: requirement.plannedDays,
        unit: rate.unit,
        ratePaise: rate.ratePaise,
        lineCostPaise: paiseForQuantity(rate.ratePaise, requirement.plannedDays)
      };
    });

    const status = missingItems.length ? 'BLOCKED' : 'AVAILABLE';
    const materialCostPaise = status === 'AVAILABLE' ? sum(materialLines.map((line) => line.lineCostPaise)) : null;
    const labourCostPaise = status === 'AVAILABLE' ? sum(labourLines.map((line) => line.lineCostPaise)) : null;
    let totals = null;
    let customerBreakdown = [];
    if (status === 'AVAILABLE') {
      const directCostPaise = materialCostPaise + labourCostPaise +
        pricingConfig.installationCostPaise + pricingConfig.transportCostPaise + pricingConfig.otherDirectCostPaise;
      const overheadPaise = Math.round(directCostPaise * Number(pricingConfig.overheadPct) / 100);
      const contingencyPaise = Math.round(directCostPaise * Number(pricingConfig.contingencyPct) / 100);
      const internalCostPaise = directCostPaise + overheadPaise + contingencyPaise;
      const sellingPricePaise = pricingConfig.pricingMethod === 'MARKUP'
        ? Math.round(internalCostPaise * (1 + Number(pricingConfig.markupPct) / 100))
        : Math.round(internalCostPaise / (1 - Number(pricingConfig.targetMarginPct) / 100));
      const taxPaise = Math.round(sellingPricePaise * Number(pricingConfig.taxPct) / 100);
      totals = {
        directCostPaise,
        overheadPaise,
        contingencyPaise,
        internalCostPaise,
        sellingPricePaise,
        taxPaise,
        totalPaise: sellingPricePaise + taxPaise
      };

      const byRoom = new Map();
      for (const line of materialLines) {
        const name = line.roomName || 'General';
        if (!byRoom.has(name)) byRoom.set(name, { roomName: name, materialCostPaise: 0, items: [] });
        const room = byRoom.get(name);
        room.materialCostPaise += line.lineCostPaise;
        room.items.push({
          componentName: line.componentName,
          materialName: line.materialName,
          grade: line.grade,
          spec: line.spec,
          quantity: line.quantity,
          unit: line.unit,
          materialWeightPaise: line.lineCostPaise
        });
      }
      const roomsForBreakdown = [...byRoom.values()];
      const materialWeights = roomsForBreakdown.map((room) => room.materialCostPaise);
      const roomDirectAmounts = distributeAmount(
        directCostPaise,
        materialWeights
      );
      const roomInternalAmounts = distributeAmount(internalCostPaise, roomDirectAmounts);
      const roomSellAmounts = distributeAmount(sellingPricePaise, roomInternalAmounts);
      const roomTaxAmounts = distributeAmount(taxPaise, roomSellAmounts);

      customerBreakdown = roomsForBreakdown.map((room, index) => {
        const itemSellAmounts = distributeAmount(roomSellAmounts[index] + roomTaxAmounts[index], room.items.map((item) => item.materialWeightPaise));
        return {
          roomName: room.roomName,
          sellingPricePaise: roomSellAmounts[index],
          taxPaise: roomTaxAmounts[index],
          totalPaise: roomSellAmounts[index] + roomTaxAmounts[index],
          items: room.items.map(({ materialWeightPaise, ...item }, itemIndex) => ({
            ...item,
            totalPaise: itemSellAmounts[itemIndex]
          }))
        };
      });
    }

    return {
      tier: key,
      packageTier,
      status,
      materialCostPaise,
      labourCostPaise,
      totals,
      missingItems: [...new Set(missingItems)],
      calculationSnapshot: {
        design: {
          projectId: project.id,
          versions: designVersions.map(({ id, version, title, roomId }) => ({ id, version, title, roomId })),
          designItems
        },
        materialLines,
        labourLines,
        customerBreakdown,
        pricingConfig: pricingConfig || null,
        warnings: quantities.warnings
      }
    };
  });
}
