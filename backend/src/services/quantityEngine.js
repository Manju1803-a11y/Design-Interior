/**
 * DEZINE STREET STUDIO LLP — Geometry-Based 3D Quantity, BOM & BOQ Engine
 * Derives material quantities, cutting wastage, hardware, and trade labour
 * directly from saved room geometry and 2D/3D component dimensions.
 */

export const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

function pickMat(materials, preferredId, fallbackSku, defaultName, defaultUnit, defaultCost, defaultSell) {
  const found =
    (preferredId && materials.find((m) => m.id === preferredId)) ||
    materials.find((m) => m.sku === fallbackSku);
  if (found) {
    return {
      id: found.id,
      sku: found.sku || fallbackSku,
      name: found.name,
      category: found.category,
      brand: found.brand || 'Studio Select',
      spec: found.spec || `${found.thicknessMm || 18}mm ${found.finish || 'Matte'}`,
      thicknessMm: Number(found.thicknessMm || 18),
      dimensions: found.dimensions || '8ft x 4ft',
      unit: found.unit || defaultUnit,
      costPrice: Number(found.costPrice || found.unitPrice * 0.8),
      unitPrice: Number(found.unitPrice || defaultSell),
      wastagePct: Number(found.wastagePct ?? 5),
      stockQty: Number(found.stockQty || 0),
      supplierName: found.supplier?.name || 'Approved Studio Supplier'
    };
  }
  return {
    id: null,
    sku: fallbackSku,
    name: defaultName,
    category: 'General',
    brand: 'Studio Select',
    spec: 'Standard Studio Spec',
    thicknessMm: 18,
    dimensions: 'Standard',
    unit: defaultUnit,
    costPrice: defaultCost,
    unitPrice: defaultSell,
    wastagePct: 5,
    stockQty: 0,
    supplierName: 'Approved Studio Supplier'
  };
}

export const PACKAGE_TIER_PROFILES = {
  Standard: {
    code: 'Q1',
    label: 'Q1 — Standard',
    description: 'Economical materials and practical finishes',
    materialSpec: '18mm MR/HDHMR Carcass, 0.8mm Matte Laminate, Kajaria Porcelain Tile, Black Granite Countertop',
    furnitureSpec: 'Standard Hydraulic Hinges, Telescopic Drawer Channels, Powder-Coated Handles',
    boardRate: { cost: 1650, sell: 2050, name: 'Action TESA HDHMR / MR Grade (18mm)', sku: 'HDH-TESA-18' },
    finishRate: { cost: 900, sell: 1180, name: 'Standard 0.8mm Matte Laminate', sku: 'LAM-STD-01' },
    floorRate: { cost: 78, sell: 105, name: 'Kajaria Porcelain Tile', sku: 'FLR-KAJ-02', labSqft: 52 },
    counterRate: { cost: 210, sell: 280, name: 'Jet Black Granite Countertop (18mm)', sku: 'KIT-GRN-01' },
    paintRate: { cost: 22, sell: 30, name: 'Tractor Emulsion + Acrylic Putty', sku: 'PNT-STD-01', labSqft: 16 },
    ceilingRate: { cost: 78, sell: 102, name: 'Gyproc 12.5mm Standard False Ceiling', sku: 'CLG-GYP-01', labSqft: 44 },
    hingeRate: { cost: 170, sell: 230, name: 'Ebco Standard Concealed Hinge', sku: 'HDW-STD-01' },
    channelRate: { cost: 980, sell: 1320, name: 'Ebco Ball-Bearing Telescopic Channel Set', sku: 'HDW-STD-02' },
    handleRate: { cost: 180, sell: 260, name: 'Matte Aluminium Profile Handle', sku: 'HDW-STD-03' },
    boqRates: { wardrobeMat: 1080, wardrobeLab: 310, kitchenMat: 1320, kitchenLab: 360, carpentryMat: 890, carpentryLab: 240 },
    labourDaily: { Carpenter: 950, 'Modular Installer': 1000, Electrician: 1050, Plumber: 1050, Painter: 850, 'Tile Installer': 950, 'Gypsum Installer': 950, Helper: 600 }
  },
  Premium: {
    code: 'Q2',
    label: 'Q2 — Premium',
    description: 'Better-quality materials and enhanced finishes',
    materialSpec: '18mm CenturyPly BWP 710, Merino Anti-Fingerprint Matte / Acrylic Laminate, Large-Format Tile/Wood, KalingaStone Quartz',
    furnitureSpec: 'Hettich Sensys Soft-Close Hinges, Hafele Soft-Close Tandem Drawers, Brushed Bronze Handles',
    boardRate: { cost: 2150, sell: 2550, name: 'CenturyPly BWP 710 (18mm)', sku: 'PLY-BWP-710' },
    finishRate: { cost: 1380, sell: 1780, name: 'Merino Anti-Fingerprint Matte Laminate', sku: 'LAM-MER-01' },
    floorRate: { cost: 145, sell: 195, name: 'Large-Format Vitrified / Engineered Wood Flooring', sku: 'FLR-PRM-01', labSqft: 72 },
    counterRate: { cost: 380, sell: 490, name: 'KalingaStone Carrara Quartz', sku: 'KIT-QTZ-01' },
    paintRate: { cost: 28, sell: 38, name: 'Asian Paints Royale Silk Emulsion', sku: 'PNT-ROY-01', labSqft: 20 },
    ceilingRate: { cost: 92, sell: 124, name: 'Gyproc 12.5mm Acoustic Cove Ceiling', sku: 'CLG-GYP-01', labSqft: 52 },
    hingeRate: { cost: 390, sell: 495, name: 'Hettich Sensys Soft-Close Hinge', sku: 'HDW-HET-01' },
    channelRate: { cost: 2450, sell: 3100, name: 'Hafele Soft-Close Drawer Set', sku: 'HDW-HAF-02' },
    handleRate: { cost: 420, sell: 580, name: 'Brushed Bronze Cabinet Handle', sku: 'HDW-BRS-03' },
    boqRates: { wardrobeMat: 1480, wardrobeLab: 390, kitchenMat: 1850, kitchenLab: 450, carpentryMat: 1240, carpentryLab: 310 },
    labourDaily: { Carpenter: 1180, 'Modular Installer': 1250, Electrician: 1200, Plumber: 1200, Painter: 980, 'Tile Installer': 1180, 'Gypsum Installer': 1150, Helper: 680 }
  },
  Luxury: {
    code: 'Q3',
    label: 'Q3 — Luxury',
    description: 'High-end materials, premium finishes and advanced detailing',
    materialSpec: '18mm Architectural BWP 710 + Birch Core, Decowood Natural Teak Veneer + PU Polish, Italian Botticino Marble, Statuario Quartz',
    furnitureSpec: 'Blum Blumotion Concealed Hinges, Blum Legrabox Drawer Systems, Solid Brass Architectural Hardware',
    boardRate: { cost: 2850, sell: 3450, name: 'CenturyPly Architect BWP 710 Marine Grade (18mm)', sku: 'PLY-LUX-710' },
    finishRate: { cost: 2650, sell: 3350, name: 'Decowood Natural Teak Veneer + Italian PU', sku: 'VEN-TEAK-02' },
    floorRate: { cost: 360, sell: 465, name: 'Italian Botticino Marble', sku: 'FLR-BOT-01', labSqft: 125 },
    counterRate: { cost: 620, sell: 790, name: 'Imported Statuario Quartz Countertop', sku: 'KIT-LUX-QTZ' },
    paintRate: { cost: 48, sell: 68, name: 'Asian Paints Royale Play Stucco & Limewash', sku: 'PNT-LUX-01', labSqft: 32 },
    ceilingRate: { cost: 135, sell: 180, name: 'Sculptural Gypsum + Architectural Recessed Profile Ceiling', sku: 'CLG-LUX-01', labSqft: 68 },
    hingeRate: { cost: 640, sell: 820, name: 'Blum Blumotion Concealed Soft-Close Hinge', sku: 'HDW-BLM-01' },
    channelRate: { cost: 4200, sell: 5400, name: 'Blum Legrabox Pure Drawer System', sku: 'HDW-BLM-02' },
    handleRate: { cost: 780, sell: 1050, name: 'Solid Knurled Brass Architectural Handle', sku: 'HDW-LUX-03' },
    boqRates: { wardrobeMat: 2150, wardrobeLab: 520, kitchenMat: 2680, kitchenLab: 620, carpentryMat: 1780, carpentryLab: 430 },
    labourDaily: { Carpenter: 1550, 'Modular Installer': 1650, Electrician: 1450, Plumber: 1450, Painter: 1250, 'Tile Installer': 1650, 'Gypsum Installer': 1480, Helper: 780 }
  }
};

function resolveTierKey(packageTier) {
  const s = String(packageTier || 'Standard').trim().toLowerCase();
  if (s === 'q3' || s === 'luxury') return 'Luxury';
  if (s === 'q2' || s === 'premium') return 'Premium';
  return 'Standard';
}

export function calculateProjectQuantities({ project, rooms = [], components = [], designItems = [], materials = [], config = {}, packageTier = 'Standard' }) {
  const tierKey = resolveTierKey(packageTier);
  const profile = PACKAGE_TIER_PROFILES[tierKey];
  const gstPct = Number(config.defaultGstPct ?? 18);

  const effectiveRooms = rooms.length
    ? rooms
    : [{ id: 'default-room', name: 'Main Residence Space', roomType: 'Living Room', lengthFt: Math.sqrt(project?.areaSqft || 1000), widthFt: Math.sqrt(project?.areaSqft || 1000), heightFt: 10, flooringType: 'Vitrified Tile', ceilingType: 'Gypsum Cove Ceiling' }];

  const unifiedComponents = components.length
    ? components
    : designItems.map((it, idx) => ({
        id: it.id || `comp-${idx + 1}`,
        roomName: it.roomName || effectiveRooms[0].name,
        componentType: it.type || 'cabinet',
        name: it.name || 'Modular Unit',
        category: it.category || 'Carpentry',
        lengthFt: Number(it.wFt || 4),
        widthFt: Number(it.dFt || 2),
        heightFt: Number(it.hFt || 3),
        thicknessMm: Number(it.thicknessMm || 18),
        materialId: it.materialId || null,
        finishName: it.finishName || 'Matte',
        wastagePct: Number(it.wastagePct ?? 5)
      }));

  const providedPlywood = materials.find((m) =>
    m.category?.toLowerCase().includes('plywood') ||
    m.sku?.toLowerCase().includes('ply') ||
    m.name?.toLowerCase().includes('plywood')
  );
  const ply = pickMat(
    materials,
    providedPlywood?.id || null,
    profile.boardRate.sku,
    profile.boardRate.name,
    'sheet',
    profile.boardRate.cost,
    profile.boardRate.sell
  );
  const hdh = pickMat(materials, null, 'HDH-TESA-18', 'Action TESA HDHMR (18mm)', 'sheet', 1750, 2050);
  const lam = pickMat(materials, null, profile.finishRate.sku, profile.finishRate.name, 'sheet', profile.finishRate.cost, profile.finishRate.sell);
  const ven = pickMat(materials, null, 'VEN-TEAK-02', 'Decowood Natural Teak Veneer', 'sheet', 2400, 2950);
  const quartz = pickMat(materials, null, profile.counterRate.sku, profile.counterRate.name, 'sqft', profile.counterRate.cost, profile.counterRate.sell);
  const tile = pickMat(materials, null, profile.floorRate.sku, profile.floorRate.name, 'sqft', profile.floorRate.cost, profile.floorRate.sell);
  const marble = pickMat(materials, null, 'FLR-BOT-01', 'Italian Botticino Marble', 'sqft', 360, 440);
  const paint = pickMat(materials, null, profile.paintRate.sku, profile.paintRate.name, 'sqft', profile.paintRate.cost, profile.paintRate.sell);
  const ceiling = pickMat(materials, null, profile.ceilingRate.sku, profile.ceilingRate.name, 'sqft', profile.ceilingRate.cost, profile.ceilingRate.sell);
  const hinge = pickMat(materials, null, profile.hingeRate.sku, profile.hingeRate.name, 'pair', profile.hingeRate.cost, profile.hingeRate.sell);
  const channel = pickMat(materials, null, profile.channelRate.sku, profile.channelRate.name, 'set', profile.channelRate.cost, profile.channelRate.sell);
  const handle = pickMat(materials, null, profile.handleRate.sku, profile.handleRate.name, 'piece', profile.handleRate.cost, profile.handleRate.sell);
  const cob = pickMat(materials, null, 'LGT-PHL-01', 'Philips 12W Architectural COB', 'unit', 640, 850);
  const strip = pickMat(materials, null, 'LGT-PRF-02', 'Recessed 24V Linear LED Strip', 'meter', 310, 420);
  const elec = pickMat(materials, null, 'ELE-LEG-01', 'Legrand Arteor Modular Switch Point', 'point', 580, 780);

  const bomRows = [];
  const boqRows = [];
  const scheduleRows = [];
  const warnings = [];
  const remainingStockByMaterial = new Map();
  const tradeDays = { Carpenter: 0, 'Modular Installer': 0, Electrician: 0, Plumber: 0, Painter: 0, 'Tile Installer': 0, 'Gypsum Installer': 0, Helper: 0 };

  if (!rooms.length) {
    warnings.push('No verified room dimensions found; using fallback project area. Verify floor plan dimensions before final quotation.');
  }

  const addBom = (roomName, componentName, mat, baseQty, customWastage, customDesc, formula = '', sourceReference = '') => {
    const base = Math.max(0, round2(baseQty));
    if (base === 0) return;
    const wPct = Number(customWastage ?? mat.wastagePct ?? 5);
    const wastageQty = round2(base * (wPct / 100));
    const finalQty = round2(base + wastageQty);
    const costRate = round2(mat.costPrice);
    const sellingRate = round2(mat.unitPrice);
    if (sellingRate <= 0) {
      warnings.push(`Material "${mat.name}" has zero/missing rate in catalogue.`);
    }
    const availableStock = remainingStockByMaterial.has(mat.id)
      ? remainingStockByMaterial.get(mat.id)
      : Math.max(0, Number(mat.stockQty || 0));
    const requiredBuyQty = round2(Math.max(0, finalQty - availableStock));
    remainingStockByMaterial.set(mat.id, Math.max(0, availableStock - finalQty));
    const totalCost = round2(finalQty * costRate);
    bomRows.push({
      roomName,
      componentName,
      category: mat.category,
      materialId: mat.id,
      sku: mat.sku,
      materialName: customDesc || mat.name,
      brand: mat.brand,
      spec: mat.spec,
      thicknessMm: mat.thicknessMm,
      dimensions: mat.dimensions,
      baseQty: base,
      wastagePct: wPct,
      wastageQty,
      finalQty,
      availableStock: round2(availableStock),
      unit: mat.unit,
      costRate,
      sellingRate,
      totalCost,
      formula: formula || `Base(${base}) × (1 + ${wPct}% wastage) = ${finalQty} ${mat.unit}`,
      sourceReference: sourceReference || `${roomName} · ${componentName}`,
      supplierName: mat.supplierName,
      requiredBuyQty
    });
  };

  let boqSno = 1;
  const addBoq = (roomName, workCategory, description, spec, quantity, unit, matRate, labRate, equipRate = 0, transportRate = 0, dimensions = '', formula = '') => {
    const qty = Math.max(0, round2(quantity));
    if (qty === 0) return;
    const mR = round2(matRate);
    const lR = round2(labRate);
    const eR = round2(equipRate);
    const tR = round2(transportRate);
    const amount = round2(qty * (mR + lR + eR + tR));
    const totalWithGst = round2(amount * (1 + gstPct / 100));
    boqRows.push({
      itemNumber: boqSno++,
      roomName,
      workCategory,
      description,
      spec,
      dimensions: dimensions || spec,
      quantity: qty,
      unit,
      matRate: mR,
      labRate: lR,
      equipRate: eR,
      transportRate: tR,
      amount,
      gstPct,
      totalWithGst,
      formula: formula || `${qty} ${unit} × (Mat ₹${mR} + Lab ₹${lR} + Other ₹${round2(eR + tR)}) = ₹${amount}`,
      sourceReference: `${roomName} · ${workCategory}`
    });
  };

  // 1. Room-Level Surfaces (Flooring, False Ceiling, Painting, Electrical)
  for (const r of effectiveRooms) {
    const L = Math.max(1, Number(r.lengthFt || 12));
    const W = Math.max(1, Number(r.widthFt || 10));
    const H = Math.max(7, Number(r.heightFt || 10));
    const floorArea = round2(L * W);
    const perimeter = round2(2 * (L + W));
    const netWallArea = round2(perimeter * H * 0.85);
    const ceilingArea = round2(floorArea * 0.92);

    // Flooring breakdown
    const isMarble = tierKey === 'Luxury' || (r.flooringType || '').toLowerCase().includes('marble');
    const floorMat = isMarble ? marble : tile;
    addBom(r.name, 'Flooring & Skirting', floorMat, floorArea + perimeter * 0.35, 8);
    addBoq(r.name, 'Flooring', `${floorMat.name} laying with 4" skirting & epoxy grout`, `${L}ft x ${W}ft (${floorArea} sqft)`, floorArea, 'sqft', floorMat.unitPrice, profile.floorRate.labSqft, 10, 8);
    tradeDays['Tile Installer'] += round2(floorArea / 90);
    tradeDays.Helper += round2(floorArea / 180);

    // False Ceiling + LED Profiles + COB Lights
    const gyprocSheets = Math.ceil((ceilingArea * 1.07) / 32);
    addBom(r.name, 'False Ceiling', ceiling, ceilingArea, 7, `${ceiling.name} (${gyprocSheets} sheets equiv.)`);
    addBom(r.name, 'Ceiling Cove Lighting', strip, Math.round(perimeter * 0.65), 5);
    const cobCount = Math.max(4, Math.ceil(floorArea / 36));
    addBom(r.name, 'Architectural COB Lights', cob, cobCount, 0);
    addBoq(r.name, 'Ceiling', `${ceiling.name}, GI channel grid & jointing compound`, `${ceilingArea} sqft + ${cobCount} COBs`, ceilingArea, 'sqft', ceiling.unitPrice, profile.ceilingRate.labSqft, 6, 4);
    tradeDays['Gypsum Installer'] += round2(ceilingArea / 110);

    // Painting (Wall + Ceiling Primer, Putty & 2 Coats)
    const totalPaintArea = round2(netWallArea + ceilingArea);
    addBom(r.name, 'Wall & Ceiling Painting', paint, totalPaintArea, 6);
    addBoq(r.name, 'Painting', `2-coat acrylic putty, primer & ${paint.name}`, `Walls ${netWallArea} + Ceiling ${ceilingArea} sqft`, totalPaintArea, 'sqft', paint.unitPrice, profile.paintRate.labSqft, 2, 2);
    tradeDays.Painter += round2(totalPaintArea / 180);

    // Electrical Points & Conduits
    const elecPoints = Math.max(6, Math.round(floorArea / 22));
    addBom(r.name, 'Electrical & Switches', elec, elecPoints, 0);
    addBoq(r.name, 'Electrical', `Concealed PVC conduits, copper wiring & modular switch points`, `${elecPoints} power/light points`, elecPoints, 'point', elec.unitPrice, 420, 25, 15);
    tradeDays.Electrician += round2(elecPoints / 12);
  }

  // 2. Geometry-Driven 3D Component Breakdown
  for (const comp of unifiedComponents) {
    const L = Math.max(0.5, Number(comp.lengthFt || 4));
    const W = Math.max(0.4, Number(comp.widthFt || 2));
    const H = Math.max(0.5, Number(comp.heightFt || 3));
    const type = (comp.componentType || '').toLowerCase();
    const roomName = comp.roomName || effectiveRooms[0].name;
    const assignedMat = comp.materialId ? pickMat(materials, comp.materialId, 'PLY-BWP-710', 'Selected Material', 'sheet', 2150, 2550) : null;
    const finishSurface = assignedMat || (packageTier === 'Premium' || packageTier === 'Luxury' ? ven : lam);

    let surfaceSqft = round2(L * H);

    if (type.includes('wardrobe')) {
      // External panels (2 sides + top + bottom) + Internal partitions + 4 shelves + shutters + back panel
      const extPanels = 2 * (W * H) + 2 * (L * W);
      const partitions = Math.max(1, Math.floor(L / 2.5)) * (W * H);
      const shelves = Math.max(4, Math.floor(L / 2) * 3) * (2.0 * W);
      const shutters = L * H;
      const backPanel = L * H;
      const carcassSqft = round2(extPanels + partitions + shelves);
      surfaceSqft = round2(carcassSqft + shutters);
      const sheets18mm = Math.ceil((carcassSqft * 1.08) / 32);
      const laminateSheets = Math.ceil(((shutters + carcassSqft * 0.45) * 1.08) / 32);
      const hingesPairs = Math.max(4, Math.ceil(L * 2));
      const drawerSets = Math.max(2, Math.floor(L / 2.5));
      const handlesCount = Math.max(2, Math.ceil(L / 2));

      addBom(roomName, comp.name, ply, sheets18mm, comp.wastagePct ?? 8, `${ply.name} (Carcass + Shelves + Partitions)`, `ceil((${carcassSqft} sqft × 1.08 cutting allowance) / 32 sqft per sheet) = ${sheets18mm} sheets`);
      addBom(roomName, comp.name, hdh, Math.ceil((backPanel * 1.05) / 32), 5, `${hdh.name} (Shutters & Back Panel)`);
      addBom(roomName, comp.name, finishSurface, laminateSheets, 7, `${finishSurface.name} (${comp.finishName || 'Finish'} + Edge Banding)`);
      const edgeBandM = round2((2 * (L + H) + 6 * L) * 0.3048);
      const adhesiveKg = round2(Math.max(1, (sheets18mm + laminateSheets) * 0.65));
      addBom(roomName, comp.name, { ...lam, id: null, sku: 'CON-EB-2MM', name: 'PVC Edge Banding Tape (2mm)', category: 'Consumables', unit: 'meter', costPrice: 28, unitPrice: 42, stockQty: 200, wastagePct: 5 }, edgeBandM, 5, 'PVC Edge Banding Tape (2mm)', `Perimeter + shelf fronts = ${edgeBandM} m`);
      addBom(roomName, comp.name, { ...lam, id: null, sku: 'CON-ADH-SH', name: 'Synthetic Resin Wood Adhesive', category: 'Consumables', unit: 'kg', costPrice: 240, unitPrice: 310, stockQty: 50, wastagePct: 0 }, adhesiveKg, 0, 'Synthetic Resin Wood Adhesive (Fevicol SH)', `0.65 kg × (${sheets18mm} + ${laminateSheets}) sheets = ${adhesiveKg} kg`);
      addBom(roomName, comp.name, hinge, hingesPairs, 0);
      addBom(roomName, comp.name, channel, drawerSets, 0);
      addBom(roomName, comp.name, handle, handlesCount, 0);

      addBoq(roomName, 'Modular furniture', `${comp.name} (${L}ft × ${W}ft × ${H}ft) ${ply.name} carcass, ${finishSurface.name} & ${hinge.name}`, `${shutters.toFixed(1)} sqft elevation`, round2(shutters), 'sqft', profile.boqRates.wardrobeMat, profile.boqRates.wardrobeLab, 45, 35);
      tradeDays.Carpenter += round2(shutters / 18);
      tradeDays['Modular Installer'] += round2(shutters / 24);
    } else if (type.includes('kitchen')) {
      const baseCabinetSqft = round2(L * 2.8);
      const wallCabinetSqft = round2(L * 2.2 * 0.8);
      const countertopSqft = round2(L * Math.max(2.0, W));
      surfaceSqft = round2(baseCabinetSqft + wallCabinetSqft + countertopSqft);

      addBom(roomName, comp.name, ply, Math.ceil((surfaceSqft * 1.1) / 32), 8, `${ply.name} (Base & Wall Cabinets)`);
      addBom(roomName, comp.name, finishSurface, Math.ceil((surfaceSqft * 0.9) / 32), 7);
      addBom(roomName, comp.name, quartz, countertopSqft, 8, `${quartz.name} Countertop`);
      addBom(roomName, comp.name, channel, Math.max(4, Math.ceil(L * 0.75)), 0);
      addBom(roomName, comp.name, hinge, Math.max(6, Math.ceil(L * 1.5)), 0);
      addBom(roomName, comp.name, strip, round2(L * 0.3048), 5);

      addBoq(roomName, 'Kitchen installation', `${comp.name} (${L}ft run) ${ply.name} modular kitchen, ${quartz.name} & ${channel.name}`, `${round2(baseCabinetSqft + wallCabinetSqft)} sqft + counter`, round2(baseCabinetSqft + wallCabinetSqft), 'sqft', profile.boqRates.kitchenMat, profile.boqRates.kitchenLab, 60, 40);
      tradeDays['Modular Installer'] += round2(surfaceSqft / 20);
      tradeDays.Plumber += 1.5;
    } else if (!['door', 'window', 'light', 'electrical', 'plumbing', 'plant'].includes(type)) {
      const sqft = round2(Math.max(4, L * Math.max(H, W)));
      surfaceSqft = sqft;
      const matToUse = assignedMat || (type.includes('sofa') ? pickMat(materials, null, 'FRN-SOF-01', 'Designer Sofa', 'unit', 54000, 68500) : ply);
      if (matToUse.unit === 'unit') {
        addBom(roomName, comp.name, matToUse, 1, 0);
      } else {
        addBom(roomName, comp.name, matToUse, Math.ceil((sqft * 1.06) / 32), 6);
      }
      addBoq(roomName, 'Carpentry', `${comp.name} (${L}ft × ${W}ft × ${H}ft) bespoke fabrication & installation`, `${comp.finishName || finishSurface.name}`, sqft, 'sqft', profile.boqRates.carpentryMat, profile.boqRates.carpentryLab, 30, 25);
      tradeDays.Carpenter += round2(sqft / 22);
    }

    scheduleRows.push({
      componentKey: comp.componentKey || comp.id,
      roomName,
      name: comp.name,
      componentType: comp.componentType,
      dimensions: `${L}ft × ${W}ft × ${H}ft (${comp.thicknessMm || 18}mm)`,
      surfaceAreaSqft: surfaceSqft,
      materialName: assignedMat ? assignedMat.name : finishSurface.name,
      finishName: comp.finishName || finishSurface.spec || 'Matte'
    });
  }

  const labourRequirements = Object.entries(tradeDays)
    .filter(([, days]) => days > 0)
    .map(([trade, days]) => {
      const plannedDays = Math.max(1, Math.ceil(days));
      const dailyRate = profile.labourDaily[trade] ?? 1050;
      return {
        trade,
        plannedDays,
        workersNeeded: plannedDays > 10 ? 2 : 1,
        estimatedRate: dailyRate,
        estimatedCost: round2(plannedDays * dailyRate)
      };
    });

  return {
    packageProfile: {
      code: profile.code,
      label: profile.label,
      tier: tierKey,
      description: profile.description,
      materialSpec: profile.materialSpec,
      furnitureSpec: profile.furnitureSpec
    },
    bomRows,
    boqRows,
    scheduleRows,
    labourRequirements,
    warnings,
    summary: {
      roomsCount: effectiveRooms.length,
      componentsCount: unifiedComponents.length,
      totalBomCost: round2(bomRows.reduce((s, r) => s + r.totalCost, 0)),
      totalBoqSubTotal: round2(boqRows.reduce((s, r) => s + r.amount, 0)),
      totalBoqWithGst: round2(boqRows.reduce((s, r) => s + r.totalWithGst, 0)),
      totalPlannedLabourCost: round2(labourRequirements.reduce((s, r) => s + r.estimatedCost, 0))
    }
  };
}
