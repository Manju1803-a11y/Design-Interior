/**
 * INTERIO360 Automated Formula-Driven BOM & BOQ Engine
 * Calculates room-wise and project-wise quantities directly from room dimensions
 * and saved 2D layout items combined with configured catalog rates & pricing rules.
 */

export function generateProjectEstimation({ project, rooms = [], designItems = [], materials = [], config = {}, packageTier = 'Standard', discount = 0 }) {
  const pkgMap = config.packages || {
    Economy: { multiplier: 0.82 },
    Standard: { multiplier: 1.0 },
    Premium: { multiplier: 1.32 },
    Luxury: { multiplier: 1.68 }
  };

  const pkgMult = pkgMap[packageTier]?.multiplier ?? 1.0;
  const gstPct = Number(config.defaultGstPct ?? 18);
  const wastagePct = Number(config.defaultWastagePct ?? 5);
  const designFeePct = Number(config.designFeePct ?? 6);
  const pmFeePct = Number(config.pmFeePct ?? 5);
  const transportPerSqft = Number(config.transportRatePerSqft ?? 12);

  const effectiveRooms = rooms.length > 0
    ? rooms
    : [{ name: 'Main Living & Utility', roomType: 'Living Room', lengthFt: Math.sqrt(project.areaSqft || 1000), widthFt: Math.sqrt(project.areaSqft || 1000), heightFt: 10, flooringType: 'Vitrified Tile' }];

  const matLookup = (sku, fallbackPrice) => {
    const m = materials.find((x) => x.sku === sku);
    return m ? { name: m.name, sku: m.sku, price: m.unitPrice, cost: m.costPrice || m.unitPrice * 0.82, unit: m.unit, brand: m.brand } : { name: sku, sku, price: fallbackPrice, cost: fallbackPrice * 0.82, unit: 'unit', brand: 'Studio Select' };
  };

  const ply = matLookup('PLY-BWP-710', 2550);
  const hdh = matLookup('HDH-TESA-18', 2050);
  const lam = matLookup('LAM-MER-01', 1450);
  const ven = matLookup('VEN-TEAK-02', 2950);
  const tile = matLookup('FLR-KAJ-02', 105);
  const marble = matLookup('FLR-BOT-01', 440);
  const paint = matLookup('PNT-ROY-01', 36);
  const ceiling = matLookup('CLG-GYP-01', 118);
  const hinge = matLookup('HDW-HET-01', 495);
  const drawer = matLookup('HDW-HAF-02', 3100);
  const cob = matLookup('LGT-PHL-01', 850);
  const strip = matLookup('LGT-PRF-02', 420);
  const elec = matLookup('ELE-LEG-01', 780);
  const quartz = matLookup('KIT-QTZ-01', 490);

  const boq = [];
  let sno = 1;
  let totalAreaSqft = 0;
  let totalWallSqft = 0;

  for (const r of effectiveRooms) {
    const l = Number(r.lengthFt || 12);
    const w = Number(r.widthFt || 10);
    const h = Number(r.heightFt || 10);
    const floorArea = Number((l * w).toFixed(2));
    const perimeter = Number((2 * (l + w)).toFixed(2));
    // Deduct ~15% for door/window openings on net wall paint area
    const netWallArea = Number((perimeter * h * 0.85).toFixed(2));

    totalAreaSqft += floorArea;
    totalWallSqft += netWallArea;

    const isLuxuryFloor = packageTier === 'Luxury' || (r.flooringType || '').toLowerCase().includes('marble');
    const floorMat = isLuxuryFloor ? marble : tile;
    const floorMatRate = Math.round(floorMat.price * (isLuxuryFloor ? 1 : pkgMult));
    const floorLabRate = isLuxuryFloor ? 110 : 55;

    // 1. Flooring BOQ row
    boq.push({
      sno: sno++,
      room: r.name,
      category: 'Flooring',
      description: `${floorMat.name} supply & laser-leveled laying`,
      spec: `${l}ft × ${w}ft (${floorMat.brand})`,
      length: l,
      width: w,
      height: 0,
      quantity: floorArea,
      unit: 'sqft',
      matRate: floorMatRate,
      labRate: floorLabRate,
      rate: floorMatRate + floorLabRate,
      amount: Math.round(floorArea * (floorMatRate + floorLabRate)),
      gstPct
    });

    // 2. False Ceiling BOQ row
    const ceilArea = Number((floorArea * 0.9).toFixed(2));
    const ceilMatRate = Math.round(ceiling.price * pkgMult);
    const ceilLabRate = 45;
    boq.push({
      sno: sno++,
      room: r.name,
      category: 'False ceiling',
      description: `${ceiling.name} with perimeter cove framing`,
      spec: `${r.ceilingType || 'Gypsum Cove'} (90% effective ceiling)`,
      length: l,
      width: w,
      height: 0,
      quantity: ceilArea,
      unit: 'sqft',
      matRate: ceilMatRate,
      labRate: ceilLabRate,
      rate: ceilMatRate + ceilLabRate,
      amount: Math.round(ceilArea * (ceilMatRate + ceilLabRate)),
      gstPct
    });

    // 3. Wall Painting BOQ row
    const paintMatRate = Math.round(paint.price * pkgMult);
    const paintLabRate = 18;
    boq.push({
      sno: sno++,
      room: r.name,
      category: 'Painting',
      description: `2 coats acrylic putty, primer & ${paint.name}`,
      spec: `Perimeter ${perimeter}ft × Height ${h}ft (-15% openings)`,
      length: perimeter,
      width: 0,
      height: h,
      quantity: netWallArea,
      unit: 'sqft',
      matRate: paintMatRate,
      labRate: paintLabRate,
      rate: paintMatRate + paintLabRate,
      amount: Math.round(netWallArea * (paintMatRate + paintLabRate)),
      gstPct
    });

    // 4. Room-specific Carpentry (Wardrobes / Kitchen / Console)
    const rt = (r.roomType || r.name || '').toLowerCase();
    if (rt.includes('kitchen')) {
      const kSqft = Number((perimeter * 2.1).toFixed(1));
      const kMatRate = Math.round(1450 * pkgMult);
      const kLabRate = 420;
      boq.push({
        sno: sno++,
        room: r.name,
        category: 'Modular kitchen',
        description: 'BWP 710 Marine Ply base & wall cabinetry with Hafele soft-close hardware',
        spec: '18mm Carcass + 1mm Laminate/Acrylic + Quartz Top allowance',
        length: Number((perimeter * 0.45).toFixed(1)),
        width: 2,
        height: 7,
        quantity: kSqft,
        unit: 'sqft',
        matRate: kMatRate,
        labRate: kLabRate,
        rate: kMatRate + kLabRate,
        amount: Math.round(kSqft * (kMatRate + kLabRate)),
        gstPct
      });
      // Quartz counter
      const qSqft = Number((perimeter * 0.85).toFixed(1));
      boq.push({
        sno: sno++,
        room: r.name,
        category: 'Modular kitchen',
        description: `${quartz.name} fabrication & edge bullnosing`,
        spec: '20mm Engineered Quartz',
        length: Number((perimeter * 0.42).toFixed(1)),
        width: 2,
        height: 0,
        quantity: qSqft,
        unit: 'sqft',
        matRate: Math.round(quartz.price * pkgMult),
        labRate: 120,
        rate: Math.round(quartz.price * pkgMult) + 120,
        amount: Math.round(qSqft * (Math.round(quartz.price * pkgMult) + 120)),
        gstPct
      });
    } else if (rt.includes('bed') || rt.includes('suite')) {
      const wSqft = Number((Math.min(10, w * 0.7) * 7.5).toFixed(1));
      const wMatRate = Math.round(1350 * pkgMult);
      const wLabRate = 380;
      boq.push({
        sno: sno++,
        room: r.name,
        category: 'Wardrobes',
        description: 'Full-height sliding/hinged wardrobe with loft & internal organizer',
        spec: 'HDHMR/BWP Carcass + Matte Laminate + Hettich Soft-Close',
        length: Number(Math.min(10, w * 0.7).toFixed(1)),
        width: 2,
        height: 7.5,
        quantity: wSqft,
        unit: 'sqft',
        matRate: wMatRate,
        labRate: wLabRate,
        rate: wMatRate + wLabRate,
        amount: Math.round(wSqft * (wMatRate + wLabRate)),
        gstPct
      });
    } else {
      // Living/Dining media unit & paneling
      const tvSqft = 38;
      const tvMatRate = Math.round(1280 * pkgMult);
      const tvLabRate = 360;
      boq.push({
        sno: sno++,
        room: r.name,
        category: 'Furniture',
        description: 'Floating media console & fluted teak veneer architectural backdrop',
        spec: 'BWP 710 + Decowood Veneer + Concealed Cable Raceway',
        length: 8,
        width: 1.5,
        height: 4.5,
        quantity: tvSqft,
        unit: 'sqft',
        matRate: tvMatRate,
        labRate: tvLabRate,
        rate: tvMatRate + tvLabRate,
        amount: Math.round(tvSqft * (tvMatRate + tvLabRate)),
        gstPct
      });
    }

    // 5. Electrical & Lighting points per room
    const points = Math.max(6, Math.round(floorArea / 25));
    boq.push({
      sno: sno++,
      room: r.name,
      category: 'Electrical',
      description: `${elec.name} & ${cob.name} fixture wiring`,
      spec: `${points} points calculated @ 1 per 25 sqft`,
      length: 0,
      width: 0,
      height: 0,
      quantity: points,
      unit: 'point',
      matRate: Math.round((elec.price + cob.price * 0.5) * pkgMult),
      labRate: 240,
      rate: Math.round((elec.price + cob.price * 0.5) * pkgMult) + 240,
      amount: Math.round(points * (Math.round((elec.price + cob.price * 0.5) * pkgMult) + 240)),
      gstPct
    });
  }

  // Add design-canvas furniture items if explicitly placed in 2D Studio
  const furnitureItems = (designItems || []).filter((i) => !['door', 'window'].includes(i.type));
  if (furnitureItems.length > 0) {
    boq.push({
      sno: sno++,
      room: '2D Studio Layout',
      category: 'Furniture',
      description: `Curated Loose Furniture & Decor (${furnitureItems.length} placed objects in 2D/3D)`,
      spec: furnitureItems.map((i) => i.name).slice(0, 4).join(', '),
      length: 0,
      width: 0,
      height: 0,
      quantity: furnitureItems.length,
      unit: 'items',
      matRate: Math.round(18500 * pkgMult),
      labRate: 1500,
      rate: Math.round(18500 * pkgMult) + 1500,
      amount: furnitureItems.length * (Math.round(18500 * pkgMult) + 1500),
      gstPct
    });
  }

  // Derive Formula-Driven Bill of Materials (BOM) with Wastage
  const plySheets = Math.ceil((totalAreaSqft * 0.35) / 32 * (1 + wastagePct / 100));
  const hdhSheets = Math.ceil((totalAreaSqft * 0.25) / 32 * (1 + wastagePct / 100));
  const lamSheets = Math.ceil((plySheets + hdhSheets) * 1.15);
  const venSheets = Math.ceil(effectiveRooms.length * 2.5);
  const cobUnits = Math.max(8, Math.round(totalAreaSqft / 65));
  const stripMeters = Math.round(totalAreaSqft * 0.14);
  const hingePairs = Math.max(12, Math.round(totalAreaSqft / 45));
  const drawerSets = Math.max(6, Math.round(totalAreaSqft / 160));

  const bom = [
    { sno: 1, room: 'All Rooms', category: ply.category, sku: ply.sku, item: ply.name, spec: '18mm Carcass Sheets', baseQty: Math.round(plySheets / (1 + wastagePct / 100)), wastagePct, totalQty: plySheets, unit: ply.unit, unitCost: Math.round(ply.price * pkgMult), totalCost: plySheets * Math.round(ply.price * pkgMult), brand: ply.brand },
    { sno: 2, room: 'Bedrooms', category: hdh.category, sku: hdh.sku, item: hdh.name, spec: 'Shutters & CNC Paneling', baseQty: Math.round(hdhSheets / (1 + wastagePct / 100)), wastagePct, totalQty: hdhSheets, unit: hdh.unit, unitCost: Math.round(hdh.price * pkgMult), totalCost: hdhSheets * Math.round(hdh.price * pkgMult), brand: hdh.brand },
    { sno: 3, room: 'All Rooms', category: lam.category, sku: lam.sku, item: lam.name, spec: '1.0mm Exterior & Inner Laminates', baseQty: Math.round(lamSheets * 0.95), wastagePct: 5, totalQty: lamSheets, unit: lam.unit, unitCost: Math.round(lam.price * pkgMult), totalCost: lamSheets * Math.round(lam.price * pkgMult), brand: lam.brand },
    { sno: 4, room: 'Living Lounge', category: ven.category, sku: ven.sku, item: ven.name, spec: 'Architectural Focal Backdrop', baseQty: venSheets, wastagePct: 0, totalQty: venSheets, unit: ven.unit, unitCost: Math.round(ven.price * pkgMult), totalCost: venSheets * Math.round(ven.price * pkgMult), brand: ven.brand },
    { sno: 5, room: 'All Rooms', category: ceiling.category, sku: ceiling.sku, item: ceiling.name, spec: '90% Ceiling Coverage', baseQty: Math.round(totalAreaSqft * 0.9), wastagePct: 5, totalQty: Math.round(totalAreaSqft * 0.945), unit: 'sqft', unitCost: Math.round(ceiling.price * pkgMult), totalCost: Math.round(totalAreaSqft * 0.945) * Math.round(ceiling.price * pkgMult), brand: ceiling.brand },
    { sno: 6, room: 'All Rooms', category: paint.category, sku: paint.sku, item: paint.name, spec: 'Net Wall Area Coverage', baseQty: Math.round(totalWallSqft), wastagePct: 5, totalQty: Math.round(totalWallSqft * 1.05), unit: 'sqft', unitCost: Math.round(paint.price * pkgMult), totalCost: Math.round(totalWallSqft * 1.05) * Math.round(paint.price * pkgMult), brand: paint.brand },
    { sno: 7, room: 'Wardrobes & Kitchen', category: hinge.category, sku: hinge.sku, item: hinge.name, spec: 'Soft-Close Hinges', baseQty: hingePairs, wastagePct: 0, totalQty: hingePairs, unit: hinge.unit, unitCost: hinge.price, totalCost: hingePairs * hinge.price, brand: hinge.brand },
    { sno: 8, room: 'Kitchen', category: drawer.category, sku: drawer.sku, item: drawer.name, spec: 'Tandem Box Drawers', baseQty: drawerSets, wastagePct: 0, totalQty: drawerSets, unit: drawer.unit, unitCost: drawer.price, totalCost: drawerSets * drawer.price, brand: drawer.brand },
    { sno: 9, room: 'All Rooms', category: cob.category, sku: cob.sku, item: cob.name, spec: '3000K Recessed Downlights', baseQty: cobUnits, wastagePct: 0, totalQty: cobUnits, unit: cob.unit, unitCost: Math.round(cob.price * pkgMult), totalCost: cobUnits * Math.round(cob.price * pkgMult), brand: cob.brand },
    { sno: 10, room: 'Living & Master', category: strip.category, sku: strip.sku, item: strip.name, spec: 'Cove LED Profile', baseQty: stripMeters, wastagePct: 5, totalQty: Math.ceil(stripMeters * 1.05), unit: strip.unit, unitCost: Math.round(strip.price * pkgMult), totalCost: Math.ceil(stripMeters * 1.05) * Math.round(strip.price * pkgMult), brand: strip.brand }
  ];

  const materialCost = boq.reduce((s, r) => s + Math.round(r.quantity * r.matRate), 0);
  const labourCost = boq.reduce((s, r) => s + Math.round(r.quantity * r.labRate), 0);
  const baseWorkCost = materialCost + labourCost;
  const designFee = Math.round(baseWorkCost * (designFeePct / 100));
  const pmFee = Math.round(baseWorkCost * (pmFeePct / 100));
  const transportCost = Math.round(totalAreaSqft * transportPerSqft);

  const subtotalBeforeDiscount = baseWorkCost + designFee + pmFee + transportCost;
  const appliedDiscount = Math.min(subtotalBeforeDiscount, Number(discount || 0));
  const subtotal = subtotalBeforeDiscount - appliedDiscount;
  const tax = Math.round(subtotal * (gstPct / 100));
  const total = subtotal + tax;

  return {
    packageType: packageTier,
    totalAreaSqft: Number(totalAreaSqft.toFixed(1)),
    materialCost,
    labourCost,
    designFee,
    pmFee,
    transportCost,
    discount: appliedDiscount,
    wastagePct,
    subtotal,
    tax,
    total,
    bom,
    boq
  };
}
