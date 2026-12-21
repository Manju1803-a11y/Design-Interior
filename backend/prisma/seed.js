import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'url';

const prisma = new PrismaClient();

export async function seedDatabase() {
  const passwordHash = await bcrypt.hash('Password123!', 12);

  // 1. Seed Users across Customer & Admin/Staff Roles
  const userSpecs = [
    { name: 'Vikramaditya Rao', email: 'admin@example.com', role: 'SUPER_ADMIN', phone: '+91 98450 11223', city: 'Bengaluru', company: 'Aura Interiors Studio', department: 'Executive', designation: 'Managing Director', employeeCode: 'EMP-001', joinDate: '2024-01-10' },
    { name: 'Priya Sharma', email: 'customer@example.com', role: 'CUSTOMER', phone: '+91 98801 44556', city: 'Bengaluru', company: 'Homeowner' },
    { name: 'Rahul Mehta', email: 'rahul.customer@example.com', role: 'CUSTOMER', phone: '+91 99002 77889', city: 'Bengaluru', company: 'Homeowner' },
    { name: 'Ananya Roy', email: 'designer@example.com', role: 'DESIGNER', phone: '+91 98451 33445', city: 'Bengaluru', company: 'Aura Interiors Studio', department: 'Design Studio', designation: 'Lead Interior Architect', employeeCode: 'EMP-002', joinDate: '2024-03-15' },
    { name: 'Karthik Nair', email: 'pm@example.com', role: 'PROJECT_MANAGER', phone: '+91 98452 55667', city: 'Bengaluru', company: 'Aura Interiors Studio', department: 'Project Operations', designation: 'Senior Project Manager', employeeCode: 'EMP-003', joinDate: '2024-04-01' },
    { name: 'Meera Iyer', email: 'estimator@example.com', role: 'ESTIMATOR', phone: '+91 98453 66778', city: 'Bengaluru', company: 'Aura Interiors Studio', department: 'Commercial', designation: 'Lead QS & Estimator', employeeCode: 'EMP-004', joinDate: '2024-05-12' },
    { name: 'Suresh Menon', email: 'finance@example.com', role: 'FINANCE', phone: '+91 98454 88990', city: 'Bengaluru', company: 'Aura Interiors Studio', department: 'Finance & Accounts', designation: 'Finance Controller', employeeCode: 'EMP-005', joinDate: '2024-06-01' },
    { name: 'Rohan Malhotra', email: 'sales@example.com', role: 'SALES_EXECUTIVE', phone: '+91 98455 77112', city: 'Bengaluru', company: 'Aura Interiors Studio', department: 'CRM & Sales', designation: 'Senior Sales Advisor', employeeCode: 'EMP-006', joinDate: '2024-07-10' },
    { name: 'Prakash Gowda', email: 'supervisor@example.com', role: 'SITE_SUPERVISOR', phone: '+91 98456 88223', city: 'Bengaluru', company: 'Aura Interiors Studio', department: 'Site Execution', designation: 'Site Execution Supervisor', employeeCode: 'EMP-007', joinDate: '2024-08-01' },
    { name: 'Divya Krishnan', email: 'procurement@example.com', role: 'PROCUREMENT_MANAGER', phone: '+91 98457 99334', city: 'Bengaluru', company: 'Aura Interiors Studio', department: 'Procurement & Stores', designation: 'Procurement Head', employeeCode: 'EMP-008', joinDate: '2024-09-05' },
    { name: 'Mahesh Yadav', email: 'labour@example.com', role: 'LABOUR_MANAGER', phone: '+91 98458 11445', city: 'Bengaluru', company: 'Aura Interiors Studio', department: 'Workforce Ops', designation: 'Workforce Coordinator', employeeCode: 'EMP-009', joinDate: '2024-10-01' },
    { name: 'Rajesh Buildcraft', email: 'contractor@example.com', role: 'CONTRACTOR', phone: '+91 97400 11220', city: 'Bengaluru', company: 'Buildcraft Civil Works' },
    { name: 'Apex Interiors Supply', email: 'vendor@example.com', role: 'VENDOR', phone: '+91 97401 33440', city: 'Bengaluru', company: 'Apex Timber & Hardware' }
  ];

  const usersByEmail = {};
  for (const u of userSpecs) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: {
        name: u.name,
        role: u.role,
        phone: u.phone,
        city: u.city,
        company: u.company,
        department: u.department || null,
        designation: u.designation || null,
        employeeCode: u.employeeCode || null,
        joinDate: u.joinDate || null
      },
      create: { ...u, passwordHash }
    });
    usersByEmail[u.email] = user;
  }

  const priya = usersByEmail['customer@example.com'];
  const rahul = usersByEmail['rahul.customer@example.com'];
  const designer = usersByEmail['designer@example.com'];
  const pm = usersByEmail['pm@example.com'];
  const admin = usersByEmail['admin@example.com'];

  // 2. System Settings (Configurable Estimation & Company Profile)
  await prisma.systemSetting.upsert({
    where: { key: 'estimation_config' },
    update: {},
    create: {
      key: 'estimation_config',
      value: {
        companyName: 'Aura Interiors Design & Turnkey Pvt. Ltd.',
        gstin: '29AAACI3601F1Z5',
        address: 'Level 4, 100 Feet Road, Indiranagar, Bengaluru 560038',
        phone: '+91 80 4123 8900',
        email: 'concierge@aurainteriors.in',
        defaultGstPct: 18,
        defaultWastagePct: 5,
        designFeePct: 6,
        pmFeePct: 5,
        transportRatePerSqft: 12,
        packages: {
          Economy: { multiplier: 0.82, label: 'Essential Matte & Commercial Ply' },
          Standard: { multiplier: 1.0, label: 'Signature BWP & High-Pressure Laminate' },
          Premium: { multiplier: 1.32, label: 'Bespoke Veneer, Quartz & Profile Lighting' },
          Luxury: { multiplier: 1.68, label: 'Italian Marble, PU Lacquer & Automation' }
        }
      }
    }
  });

  // 3. Suppliers (Material Wholesale) & Execution Vendors (Service Contractors)
  const partnerSpecs = [
    { partnerType: 'SUPPLIER', name: 'Apex Timber & Plywood Mart', category: 'Plywood & Laminates', specialization: 'BWP Plywood, Veneers & Merino Laminates', contactPerson: 'Arvind Jain', email: 'sales@apextimber.in', phone: '+91 98455 10010', city: 'Bengaluru', serviceLocations: 'Bengaluru, Mysuru', gstin: '29AABCA1234D1Z1', paymentTerms: '30 Days Net', leadTimeDays: 3, rating: 4.8 },
    { partnerType: 'SUPPLIER', name: 'Hettich & Hafele Studio Hub', category: 'Hardware & Fittings', specialization: 'Soft-Close Hinges, Channels & Wardrobe Organizers', contactPerson: 'Nikhil Rao', email: 'orders@hettichhub.in', phone: '+91 98455 20020', city: 'Bengaluru', serviceLocations: 'Pan Karnataka', gstin: '29AABCH5678E1Z2', paymentTerms: '15 Days Net', leadTimeDays: 2, rating: 4.9 },
    { partnerType: 'SUPPLIER', name: 'Lumina Architectural Lighting', category: 'Lighting & Electrical', specialization: 'Architectural COBs, Track & Profile Systems', contactPerson: 'Divya Kapoor', email: 'projects@luminalight.in', phone: '+91 98455 30030', city: 'Mumbai', serviceLocations: 'Bengaluru, Mumbai, Pune', gstin: '27AABCL9012F1Z3', paymentTerms: '30 Days Net', leadTimeDays: 5, rating: 4.7 },
    { partnerType: 'SUPPLIER', name: 'Deccan Marble & Stone Works', category: 'Marble, Quartz & Tiles', specialization: 'Italian Slabs, Engineered Quartz & Porcelain', contactPerson: 'Imran Pasha', email: 'dispatch@deccanstone.in', phone: '+91 98455 40040', city: 'Bengaluru', serviceLocations: 'Bengaluru', gstin: '29AABCD3456G1Z4', paymentTerms: '50% Advance / 50% Delivery', leadTimeDays: 6, rating: 4.6 },
    {
      partnerType: 'VENDOR',
      name: 'Buildcraft Modular Carpentry Crew',
      category: 'Carpentry Contractor',
      specialization: 'Modular Kitchens, Wardrobes & Solid Wood Panelling',
      contactPerson: 'Rajesh Sharma',
      email: 'ops@buildcraftcrew.in',
      phone: '+91 97400 11220',
      city: 'Bengaluru',
      serviceLocations: 'Whitefield, Indiranagar, Sarjapur, North Bengaluru',
      gstin: '29AABCB7890H1Z5',
      paymentTerms: 'Milestone Based (30/40/30)',
      leadTimeDays: 2,
      contractsSummary: 'Annual Turnkey Rate Contract — 10-Yr Structural SLA',
      rateCard: [
        { item: 'Carcass & Shutter Modular Carpentry', unit: 'sqft', rate: 320 },
        { item: 'Fluted Veneer Panel Installation', unit: 'sqft', rate: 260 },
        { item: 'Kitchen Countertop Cutting & Fitting', unit: 'job', rate: 8500 }
      ],
      rating: 4.8
    },
    {
      partnerType: 'VENDOR',
      name: 'SparkGrid MEP & Smart Wiring',
      category: 'Electrical Contractor',
      specialization: 'Concealed Wiring, DB Dressing, Automation & COB Fixing',
      contactPerson: 'Sandeep Nair',
      email: 'billing@sparkgrid.in',
      phone: '+91 97401 44556',
      city: 'Bengaluru',
      serviceLocations: 'All Bengaluru Zones',
      gstin: '29AABCS4321K1Z8',
      paymentTerms: '15 Days from Inspection',
      leadTimeDays: 1,
      contractsSummary: 'Certified Class-A Electrical & Home Automation Contractor',
      rateCard: [
        { item: 'Light / Socket Point Chasing & Wiring', unit: 'point', rate: 480 },
        { item: 'Profile LED Driver & Strip Installation', unit: 'meter', rate: 160 }
      ],
      rating: 4.7
    },
    {
      partnerType: 'VENDOR',
      name: 'Kaveri Gypsum & Surface Finishers',
      category: 'Ceiling & Painting Contractor',
      specialization: 'Saint-Gobain False Ceiling, Royal Silk & PU Polish',
      contactPerson: 'Venkatesh Murthy',
      email: 'kaverifinish@gmail.com',
      phone: '+91 97402 66778',
      city: 'Bengaluru',
      serviceLocations: 'Bengaluru South & East',
      gstin: '29AABCK6543L1Z2',
      paymentTerms: 'Weekly Progress Billing',
      leadTimeDays: 2,
      contractsSummary: 'Dustless Sanding & Italian PU Booth Specialists',
      rateCard: [
        { item: 'Gyproc False Ceiling Labour + Channeling', unit: 'sqft', rate: 48 },
        { item: '2 Coat Putty + 2 Coat Royale Emulsion', unit: 'sqft', rate: 18 }
      ],
      rating: 4.9
    }
  ];

  const vendors = [];
  for (const v of partnerSpecs) {
    const existing = await prisma.vendor.findFirst({ where: { name: v.name } });
    if (existing) {
      vendors.push(await prisma.vendor.update({ where: { id: existing.id }, data: v }));
    } else {
      vendors.push(await prisma.vendor.create({ data: v }));
    }
  }

  // 4. Comprehensive Material & Furniture Catalogue
  const materialSpecs = [
    { sku: 'PLY-BWP-710', name: 'CenturyPly Club Prime BWP 710 (18mm)', category: 'Plywood', brand: 'CenturyPly', spec: 'IS:710 Marine Boiling Water Proof', dimensions: '8ft x 4ft x 18mm', unit: 'sheet', costPrice: 2150, unitPrice: 2550, gstPct: 18, stockQty: 140, minStock: 30, swatchColor: '#C59B6D', supplierId: vendors[0].id },
    { sku: 'HDH-TESA-18', name: 'Action TESA HDHMR Moisture Guard Board', category: 'HDHMR', brand: 'Action TESA', spec: 'High Density 850+ kg/m3', dimensions: '8ft x 4ft x 18mm', unit: 'sheet', costPrice: 1750, unitPrice: 2050, gstPct: 18, stockQty: 95, minStock: 25, swatchColor: '#8B9A82', supplierId: vendors[0].id },
    { sku: 'LAM-MER-01', name: 'Merino Anti-Fingerprint Matte Laminate', category: 'Laminates', brand: 'Merino', spec: '1.0mm Warm Ivory Silk Finish', dimensions: '8ft x 4ft x 1mm', unit: 'sheet', costPrice: 1150, unitPrice: 1450, gstPct: 18, stockQty: 180, minStock: 40, swatchColor: '#EAE4D7', supplierId: vendors[0].id },
    { sku: 'VEN-TEAK-02', name: 'Decowood Fluted Natural Burma Teak Veneer', category: 'Veneers', brand: 'Greenlam', spec: '0.5mm Quarter-Cut Architectural Veneer', dimensions: '8ft x 4ft', unit: 'sheet', costPrice: 2400, unitPrice: 2950, gstPct: 18, stockQty: 42, minStock: 15, swatchColor: '#9C734B', supplierId: vendors[0].id },
    { sku: 'ACR-GLS-03', name: 'Rehau High-Gloss Acrylic Kitchen Shutter Sheet', category: 'Acrylic', brand: 'Rehau', spec: '1.5mm Scratch Resistant Polymer', dimensions: '8ft x 4ft', unit: 'sheet', costPrice: 3100, unitPrice: 3750, gstPct: 18, stockQty: 16, minStock: 20, swatchColor: '#D8D3C8', supplierId: vendors[0].id },
    { sku: 'FLR-BOT-01', name: 'Italian Botticino Classico Marble Slab', category: 'Marble', brand: 'Deccan Import', spec: '18mm Honed & Pre-Polished', dimensions: 'Slab Sqft', unit: 'sqft', costPrice: 360, unitPrice: 440, gstPct: 18, stockQty: 950, minStock: 200, swatchColor: '#E5DEC9', supplierId: vendors[3].id },
    { sku: 'FLR-KAJ-02', name: 'Kajaria Eternity 800x1600 Porcelain Tile', category: 'Tiles', brand: 'Kajaria', spec: 'Matte Limestone Look Vitrified', dimensions: '800 x 1600 mm', unit: 'sqft', costPrice: 78, unitPrice: 105, gstPct: 18, stockQty: 1400, minStock: 300, swatchColor: '#CBC4B6', supplierId: vendors[3].id },
    { sku: 'PNT-ROY-01', name: 'Asian Paints Royale Aspira Luxury Emulsion', category: 'Paint', brand: 'Asian Paints', spec: 'Zero VOC Washable Silk Sheen', dimensions: 'Coverage per sqft', unit: 'sqft', costPrice: 26, unitPrice: 36, gstPct: 18, stockQty: 3200, minStock: 500, swatchColor: '#F7F5F0', supplierId: vendors[0].id },
    { sku: 'CLG-GYP-01', name: 'Saint-Gobain Gyproc 12.5mm False Ceiling', category: 'False ceiling', brand: 'Saint-Gobain', spec: 'GI Channel Frame + Moisture Board', dimensions: 'Sqft Installed', unit: 'sqft', costPrice: 88, unitPrice: 118, gstPct: 18, stockQty: 1800, minStock: 400, swatchColor: '#F1F0EC', supplierId: vendors[0].id },
    { sku: 'HDW-HET-01', name: 'Hettich Sensys 110° Soft-Close Concealed Hinge', category: 'Hinges', brand: 'Hettich', spec: 'Integrated Silent System', dimensions: 'Pair', unit: 'pair', costPrice: 390, unitPrice: 495, gstPct: 18, stockQty: 310, minStock: 60, swatchColor: '#6D6D68', supplierId: vendors[1].id },
    { sku: 'HDW-HAF-02', name: 'Hafele Matrix Box P Soft-Close Drawer Set', category: 'Channels', brand: 'Hafele', spec: '40kg Load Capacity Anthracite', dimensions: '500mm Depth', unit: 'set', costPrice: 2450, unitPrice: 3100, gstPct: 18, stockQty: 75, minStock: 20, swatchColor: '#3A3A36', supplierId: vendors[1].id },
    { sku: 'HDW-BRS-03', name: 'Brushed Bronze Knurled Cabinet Profile Pull', category: 'Handles', brand: 'Studio Brass', spec: 'Solid Anodized Aluminium / Bronze', dimensions: '200mm CC', unit: 'piece', costPrice: 420, unitPrice: 580, gstPct: 18, stockQty: 220, minStock: 40, swatchColor: '#A88A63', supplierId: vendors[1].id },
    { sku: 'LGT-PHL-01', name: 'Philips 12W Architectural Deep Recessed COB', category: 'Lighting', brand: 'Philips', spec: '3000K Warm White CRI>90 Anti-Glare', dimensions: '90mm Cutout', unit: 'unit', costPrice: 640, unitPrice: 850, gstPct: 18, stockQty: 180, minStock: 30, swatchColor: '#F3D299', supplierId: vendors[2].id },
    { sku: 'LGT-PRF-02', name: 'Recessed 24V Linear LED Cove Profile Strip', category: 'Lighting', brand: 'Lumina', spec: 'IP20 14W/m + Aluminium Diffuser', dimensions: 'Running Meter', unit: 'meter', costPrice: 310, unitPrice: 420, gstPct: 18, stockQty: 420, minStock: 80, swatchColor: '#E8C58E', supplierId: vendors[2].id },
    { sku: 'ELE-LEG-01', name: 'Legrand Arteor Charcoal Modular Switch Point', category: 'Electrical accessories', brand: 'Legrand', spec: 'Concealed Copper + Plate', dimensions: 'Per Point', unit: 'point', costPrice: 580, unitPrice: 780, gstPct: 18, stockQty: 260, minStock: 50, swatchColor: '#252522', supplierId: vendors[2].id },
    { sku: 'KIT-QTZ-01', name: 'KalingaStone Carrara White Quartz Countertop', category: 'Kitchen accessories', brand: 'KalingaStone', spec: '20mm Engineered Non-Porous Quartz', dimensions: 'Sqft Cut-to-Size', unit: 'sqft', costPrice: 380, unitPrice: 490, gstPct: 18, stockQty: 240, minStock: 50, swatchColor: '#F5F4F0', supplierId: vendors[3].id },
    { sku: 'FRN-SOF-01', name: 'INTERIO360 Boucle 3-Seater Architectural Sofa', category: 'Furniture', brand: 'Atelier Living', spec: 'Kiln-Dried Teak Frame + Belgian Boucle', dimensions: '2200 x 920 mm', unit: 'unit', costPrice: 54000, unitPrice: 68500, gstPct: 18, stockQty: 12, minStock: 3, swatchColor: '#D6CEC0', supplierId: vendors[0].id }
  ];

  const materials = [];
  for (const m of materialSpecs) {
    const mat = await prisma.material.upsert({
      where: { companyId_sku: { companyId: 'default', sku: m.sku } },
      update: m,
      create: m
    });
    materials.push(mat);
  }

  // 5-9. Core CRM Leads, Properties, Projects & Financials (idempotent guard)
  let p1 = await prisma.project.findFirst({ where: { projectNumber: 'INT-2026-101' }, include: { rooms: true } });
  let p2 = await prisma.project.findFirst({ where: { projectNumber: 'INT-2026-094' }, include: { rooms: true } });
  let prop1 = await prisma.property.findFirst({ where: { customerId: priya.id } });
  let prop2 = await prisma.property.findFirst({ where: { name: { contains: 'Palm Meadows' } } });

  if (!p1) {
    // 5. CRM Leads
    await prisma.lead.createMany({
      data: [
        {
          name: 'Siddharth & Kavya Reddy',
          email: 'siddharth.r@example.com',
          phone: '+91 98860 55112',
          city: 'Bengaluru',
          propertyType: 'Villa',
          propertyAddress: 'Adarsh Palm Retreat Phase 3, Bellandur',
          areaSqft: 3400,
          budget: 3200000,
          source: 'Website Consultation',
          campaign: 'Luxury Villa Turnkey Q4',
          stage: 'SITE_VISIT_SCHEDULED',
          priority: 'HIGH',
          score: 86,
          expectedTimeline: 'Jan 2027 Handover',
          assignedTo: 'Rohan Malhotra',
          followUpDate: '2026-12-03',
          notes: 'Looking for warm minimalist Japanese-Scandinavian villa interior with bespoke fluted oak paneling.'
        },
        {
          name: 'Dr. Neha Kulkarni',
          email: 'neha.k@example.com',
          phone: '+91 99011 22334',
          city: 'Bengaluru',
          propertyType: 'Apartment',
          propertyAddress: 'Prestige Shantiniketan Tower B, Whitefield',
          areaSqft: 1650,
          budget: 1450000,
          source: 'Instagram Portfolio',
          campaign: 'Modular Kitchens Bengaluru',
          stage: 'QUALIFIED',
          priority: 'HIGH',
          score: 82,
          expectedTimeline: '60 Days',
          assignedTo: 'Rohan Malhotra',
          followUpDate: '2026-12-02',
          notes: '3BHK at Prestige Shantiniketan, handover received. Wants quick modular kitchen + wardrobes.'
        },
        {
          name: 'Arjun Kapoor (Studio Workspace)',
          email: 'arjun.kapoor@example.com',
          phone: '+91 98111 78901',
          city: 'Mumbai',
          propertyType: 'Commercial',
          propertyAddress: 'One BKC Annex, Bandra East',
          areaSqft: 2200,
          budget: 2400000,
          source: 'Referral',
          campaign: 'Executive Offices',
          stage: 'NEW',
          priority: 'MEDIUM',
          score: 68,
          expectedTimeline: 'Q1 2027',
          assignedTo: 'Ananya Roy',
          followUpDate: '2026-12-04',
          notes: 'Boutique fintech office with acoustic meeting pods and warm bronze reception.'
        }
      ]
    });

    // 6. Customer Properties
    prop1 = await prisma.property.create({
    data: {
      customerId: priya.id,
      name: 'Prestige Lakeside Habitat — Tower 4, 1204',
      propertyType: 'Apartment',
      address: 'Varthur Main Road, Whitefield',
      city: 'Bengaluru',
      state: 'Karnataka',
      pinCode: '560066',
      builtUpArea: 1480,
      carpetArea: 1120,
      floorNumber: 12,
      bedrooms: 2,
      bathrooms: 2,
      hasKitchen: true,
      hasBalcony: true,
      hasUtility: true,
      notes: 'East-facing corner apartment with abundant morning sunlight.'
    }
  });

  prop2 = await prisma.property.create({
    data: {
      customerId: priya.id,
      name: 'Palm Meadows Courtyard Villa #42',
      propertyType: 'Villa',
      address: 'Ramagondanahalli, Whitefield',
      city: 'Bengaluru',
      state: 'Karnataka',
      pinCode: '560066',
      builtUpArea: 3600,
      carpetArea: 2950,
      floorNumber: 2,
      bedrooms: 4,
      bathrooms: 4,
      hasKitchen: true,
      hasBalcony: true,
      hasUtility: true,
      notes: 'Duplex residence with double-height living room and courtyard deck.'
    }
  });

  const prop3 = await prisma.property.create({
    data: {
      customerId: rahul.id,
      name: 'Indiranagar Loft 202',
      propertyType: 'Apartment',
      address: '12th Main, HAL 2nd Stage, Indiranagar',
      city: 'Bengaluru',
      state: 'Karnataka',
      pinCode: '560038',
      builtUpArea: 920,
      carpetArea: 740,
      floorNumber: 2,
      bedrooms: 1,
      bathrooms: 1,
      hasKitchen: true,
      hasBalcony: true,
      hasUtility: false
    }
  });

  // 7. Projects + Rooms + DesignLayouts + Estimates + Proposals + Tasks + Invoices + Documents
  const defaultLivingLayout = {
    roomLengthFt: 18,
    roomWidthFt: 14,
    wallHeightFt: 10,
    wallColor: '#F7F5F0',
    floorColor: '#C89D66',
    floorType: 'Hardwood Oak',
    items: [
      { id: 'obj-1', type: 'sofa', name: 'Boucle 3-Seater Sofa', category: 'Furniture', xFt: 5.5, yFt: 8.5, wFt: 7.2, dFt: 3.0, hFt: 2.8, rot: 0, color: '#89917D', materialSku: 'FRN-SOF-01' },
      { id: 'obj-2', type: 'table', name: 'Bronze & Travertine Coffee Table', category: 'Furniture', xFt: 7.0, yFt: 5.2, wFt: 4.2, dFt: 2.2, hFt: 1.4, rot: 0, color: '#A88A63', materialSku: 'FLR-BOT-01' },
      { id: 'obj-3', type: 'tv', name: 'Fluted Teak Media Console', category: 'Carpentry', xFt: 5.0, yFt: 0.6, wFt: 8.0, dFt: 1.5, hFt: 1.8, rot: 0, color: '#252522', materialSku: 'VEN-TEAK-02' },
      { id: 'obj-4', type: 'wardrobe', name: 'Tall Crockery & Display Cabinet', category: 'Carpentry', xFt: 0.5, yFt: 2.5, wFt: 2.0, dFt: 5.5, hFt: 7.5, rot: 0, color: '#B8A995', materialSku: 'PLY-BWP-710' },
      { id: 'obj-5', type: 'door', name: 'Main Entrance Teak Door', category: 'Opening', xFt: 14.5, yFt: 0.1, wFt: 3.2, dFt: 0.5, hFt: 7.5, rot: 0, color: '#7A5C3E' },
      { id: 'obj-6', type: 'window', name: 'Balcony French Sliding Glazing', category: 'Opening', xFt: 17.6, yFt: 4.0, wFt: 0.4, dFt: 6.5, hFt: 7.0, rot: 0, color: '#93C5FD' },
      { id: 'obj-7', type: 'light', name: 'Arc Architectural Floor Lamp', category: 'Lighting', xFt: 13.8, yFt: 9.2, wFt: 1.5, dFt: 1.5, hFt: 6.2, rot: 0, color: '#A88A63', materialSku: 'LGT-PHL-01' },
      { id: 'obj-8', type: 'plant', name: 'Fiddle Leaf Fig Planter', category: 'Decor', xFt: 15.2, yFt: 11.2, wFt: 1.8, dFt: 1.8, hFt: 5.0, rot: 0, color: '#5A7258' }
    ]
  };

  p1 = await prisma.project.create({
    data: {
      projectNumber: 'INT-2026-101',
      name: 'Prestige Habitat Warm Minimalist 2BHK',
      propertyType: 'Apartment',
      location: 'Whitefield, Bengaluru',
      areaSqft: 1120,
      status: 'DESIGN_IN_PROGRESS',
      designStyle: 'Modern Indian Minimalist',
      packageTier: 'Premium',
      budget: 1150000,
      progressPct: 38,
      customerId: priya.id,
      propertyId: prop1.id,
      assignedDesignerId: designer.id,
      assignedPmId: pm.id,
      startDate: '2026-11-12',
      targetEndDate: '2027-01-15',
      rooms: {
        create: [
          { name: 'Living & Dining Lounge', roomType: 'Living Room', lengthFt: 18, widthFt: 14, heightFt: 10, flooringType: 'Porcelain Matte Tile', ceilingType: 'Gypsum Cove Ceiling', wallColor: '#F7F5F0', floorColor: '#C89D66' },
          { name: 'Master Bedroom Suite', roomType: 'Bedroom', lengthFt: 14, widthFt: 12, heightFt: 10, flooringType: 'Engineered Wood', ceilingType: 'Perimeter Strip Ceiling', wallColor: '#F1EFE9', floorColor: '#B89060' },
          { name: 'Parallel Modular Kitchen', roomType: 'Kitchen', lengthFt: 11, widthFt: 8, heightFt: 10, flooringType: 'Anti-Skid Matte Tile', ceilingType: 'Plain Gypsum', wallColor: '#FFFFFF', floorColor: '#D4CFC5' },
          { name: 'Guest Study & Bedroom', roomType: 'Bedroom', lengthFt: 12, widthFt: 10, heightFt: 10, flooringType: 'Porcelain Matte Tile', ceilingType: 'Plain Gypsum', wallColor: '#F7F5F0', floorColor: '#C89D66' }
        ]
      }
    },
    include: { rooms: true }
  });

  await prisma.projectRequirement.create({
    data: {
      projectId: p1.id,
      designStyle: 'Modern Minimalist',
      materialPref: 'Century BWP 710 + Fluted Teak Veneer + Matte Ivory Laminate',
      colourPref: 'Warm Ivory, Charcoal Slate & Brushed Bronze',
      furnitureReq: 'Floating media console, boucle 3-seater sofa, 4-seater travertine dining',
      storageReq: 'Floor-to-ceiling sliding wardrobes with concealed loft storage in both bedrooms',
      kitchenReq: 'Parallel modular kitchen with Carrara quartz countertop and Hafele tandem drawers',
      lightingReq: '3000K warm COB recessed lights and cove profile strips',
      ceilingReq: 'Minimalist perimeter false ceiling without heavy drops',
      civilWork: false,
      electricalWork: true,
      plumbingWork: true,
      timelineWeeks: 8,
      specialNotes: 'Keep living room passage clear for natural cross-ventilation.'
    }
  });

  await prisma.designVersion.create({
    data: {
      projectId: p1.id,
      roomId: p1.rooms[0].id,
      version: 1,
      title: 'Living & Dining Concept v1 — Warm Ivory & Bronze',
      status: 'SUBMITTED',
      canvasData: defaultLivingLayout,
      notes: 'Designed around east balcony light with floating walnut/teak console.',
      createdBy: designer.name
    }
  });

  const p1Prop = await prisma.proposal.create({
    data: {
      proposalNumber: 'PROP-2026-101-V1',
      projectId: p1.id,
      title: 'Prestige Habitat 2BHK — Premium Turnkey Proposal',
      description: 'End-to-end design, modular kitchen, sliding wardrobes, gypsum ceiling, COB lighting & painting.',
      scopeSummary: 'Covers Living & Dining, Master Suite, Modular Kitchen & Guest Study (1,120 sq.ft carpet area).',
      timelineWeeks: 8,
      amount: 1128450,
      status: 'SENT',
      version: 1
    }
  });

  await prisma.task.createMany({
    data: [
      { projectId: p1.id, title: 'Laser Site Measurement & Structural Audit', phase: 'Discovery', category: 'Site Survey', assignee: pm.name, status: 'COMPLETED', progressPct: 100, startDay: 1, durationDay: 3, dueDate: '2026-11-15' },
      { projectId: p1.id, title: '2D Space Planning & Furniture Zoning', phase: 'Design', category: 'Design', assignee: designer.name, status: 'COMPLETED', progressPct: 100, startDay: 4, durationDay: 5, dueDate: '2026-11-20' },
      { projectId: p1.id, title: '3D Photorealistic & Material Signoff', phase: 'Design', category: '3D Visualization', assignee: designer.name, status: 'IN_PROGRESS', progressPct: 75, startDay: 9, durationDay: 6, dueDate: '2026-12-03' },
      { projectId: p1.id, title: 'Proposal Approval & Production Release', phase: 'Commercial', category: 'Approvals', assignee: admin.name, status: 'PENDING', progressPct: 0, startDay: 15, durationDay: 3, dueDate: '2026-12-06' },
      { projectId: p1.id, title: 'Electrical Chasing & Concealed Conduit Work', phase: 'Execution', category: 'Electrical', assignee: 'Rajesh Buildcraft', status: 'PENDING', progressPct: 0, startDay: 18, durationDay: 7, dueDate: '2026-12-13' },
      { projectId: p1.id, title: 'Factory Modular Kitchen & Wardrobe Dispatch', phase: 'Execution', category: 'Carpentry', assignee: 'Apex Interiors Supply', status: 'PENDING', progressPct: 0, startDay: 25, durationDay: 14, dueDate: '2026-12-27' }
    ]
  });

  await prisma.invoice.createMany({
    data: [
      { invoiceNumber: 'INV-2026-001', projectId: p1.id, milestone: 'Design & Booking Retainer (10%)', invoiceType: 'TAX_INVOICE', baseAmount: 95631, gstAmount: 17214, totalAmount: 112845, status: 'PAID', dueDate: '2026-11-14', paidAt: new Date('2026-11-14'), paymentMode: 'Razorpay UPI', transactionRef: 'pay_RZP_9928174A' },
      { invoiceNumber: 'INV-2026-002', projectId: p1.id, milestone: 'Design Signoff & Factory Release (40%)', invoiceType: 'PROFORMA', baseAmount: 382525, gstAmount: 68855, totalAmount: 451380, status: 'DUE', dueDate: '2026-12-06' }
    ]
  });

  await prisma.document.createMany({
    data: [
      { projectId: p1.id, title: 'Builder Floor Plan — Unit 1204 (Measured)', category: 'Floor Plan', fileType: 'PDF', fileUrl: '#floorplan-1204', version: 1, uploadedBy: priya.name },
      { projectId: p1.id, title: 'Site Inspection Photos — Living & Kitchen', category: 'Property Photo', fileType: 'IMAGE', fileUrl: '#site-photos', version: 1, uploadedBy: pm.name }
    ]
  });

  // Project 2 (Approved & In Execution)
  p2 = await prisma.project.create({
    data: {
      projectNumber: 'INT-2026-094',
      name: 'Palm Meadows Courtyard Villa #42',
      propertyType: 'Villa',
      location: 'Whitefield, Bengaluru',
      areaSqft: 2950,
      status: 'EXECUTION',
      designStyle: 'Luxury Contemporary',
      packageTier: 'Luxury',
      budget: 3450000,
      progressPct: 68,
      customerId: priya.id,
      propertyId: prop2.id,
      assignedDesignerId: designer.id,
      assignedPmId: pm.id,
      startDate: '2026-10-05',
      targetEndDate: '2026-12-28',
      rooms: {
        create: [
          { name: 'Double-Height Living Atrium', roomType: 'Living Room', lengthFt: 24, widthFt: 18, heightFt: 14, flooringType: 'Italian Botticino Marble', ceilingType: 'Architectural Cove', wallColor: '#F7F5F0', floorColor: '#E5DEC9' },
          { name: 'Italian Island Kitchen', roomType: 'Kitchen', lengthFt: 16, widthFt: 14, heightFt: 10, flooringType: 'Italian Marble', ceilingType: 'Gypsum Recessed', wallColor: '#FAF9F5', floorColor: '#E5DEC9' },
          { name: 'Master Suite & Walk-In Closet', roomType: 'Bedroom', lengthFt: 22, widthFt: 16, heightFt: 10, flooringType: 'Natural Oak Wood', ceilingType: 'Profile LED Ceiling', wallColor: '#EFECE4', floorColor: '#B89060' }
        ]
      }
    },
    include: { rooms: true }
  });

  await prisma.designVersion.create({
    data: {
      projectId: p2.id,
      roomId: p2.rooms[0].id,
      version: 2,
      title: 'Villa Atrium Final Locked Layout v2',
      status: 'LOCKED',
      canvasData: { ...defaultLivingLayout, roomLengthFt: 24, roomWidthFt: 18, wallHeightFt: 14, floorColor: '#E5DEC9' },
      notes: 'Customer approved final marble & teak finish.',
      createdBy: designer.name
    }
  });

  await prisma.proposal.create({
    data: {
      proposalNumber: 'PROP-2026-094-V2',
      projectId: p2.id,
      title: 'Palm Meadows Villa — Luxury Turnkey Execution',
      description: 'Complete Italian marble flooring, Rehau acrylic island kitchen, walk-in closets, smart automation.',
      scopeSummary: 'Full 4BHK Villa turnkey scope across 2,950 sq.ft carpet area.',
      timelineWeeks: 12,
      amount: 3420000,
      status: 'APPROVED',
      version: 2,
      approvedAt: new Date('2026-10-12')
    }
  });

  await prisma.invoice.createMany({
    data: [
      { invoiceNumber: 'INV-2026-081', projectId: p2.id, milestone: 'Booking & Design Advance (10%)', invoiceType: 'TAX_INVOICE', baseAmount: 289831, gstAmount: 52169, totalAmount: 342000, status: 'PAID', dueDate: '2026-10-12', paidAt: new Date('2026-10-12'), paymentMode: 'NEFT / RTGS', transactionRef: 'UTR202610128819' },
      { invoiceNumber: 'INV-2026-082', projectId: p2.id, milestone: 'Design Signoff & Procurement (40%)', invoiceType: 'TAX_INVOICE', baseAmount: 1159322, gstAmount: 208678, totalAmount: 1368000, status: 'PAID', dueDate: '2026-10-25', paidAt: new Date('2026-10-25'), paymentMode: 'Razorpay Corporate', transactionRef: 'pay_RZP_7741209B' },
      { invoiceNumber: 'INV-2026-083', projectId: p2.id, milestone: 'Site Installation & Marble Laying (30%)', invoiceType: 'TAX_INVOICE', baseAmount: 869492, gstAmount: 156508, totalAmount: 1026000, status: 'DUE', dueDate: '2026-12-05' },
      { invoiceNumber: 'INV-2026-084', projectId: p2.id, milestone: 'Final Quality Check & Handover (20%)', invoiceType: 'PROFORMA', baseAmount: 579661, gstAmount: 104339, totalAmount: 684000, status: 'UPCOMING', dueDate: '2026-12-28' }
    ]
  });

  await prisma.task.createMany({
    data: [
      { projectId: p2.id, title: 'Italian Botticino Marble Laying & Mirror Polish', phase: 'Civil', category: 'Flooring', assignee: 'Rajesh Buildcraft', status: 'COMPLETED', progressPct: 100, startDay: 1, durationDay: 14, dueDate: '2026-11-10' },
      { projectId: p2.id, title: 'Gyproc False Ceiling & Recessed Linear Lighting', phase: 'Ceiling', category: 'Ceiling', assignee: 'Apex Interiors Supply', status: 'COMPLETED', progressPct: 100, startDay: 15, durationDay: 10, dueDate: '2026-11-22' },
      { projectId: p2.id, title: 'Island Kitchen & Walk-in Wardrobe Carcass Installation', phase: 'Installation', category: 'Carpentry', assignee: 'Apex Interiors Supply', status: 'IN_PROGRESS', progressPct: 72, startDay: 25, durationDay: 16, dueDate: '2026-12-10' },
      { projectId: p2.id, title: 'Final Deep Cleaning, Snag Checklist & Handover', phase: 'Handover', category: 'Quality', assignee: pm.name, status: 'PENDING', progressPct: 0, startDay: 41, durationDay: 5, dueDate: '2026-12-28' }
    ]
  });

  // Project 3 (Rahul)
  await prisma.project.create({
    data: {
      projectNumber: 'INT-2026-108',
      name: 'Indiranagar Nordic Studio Loft',
      propertyType: 'Apartment',
      location: 'Indiranagar, Bengaluru',
      areaSqft: 740,
      status: 'ESTIMATION',
      designStyle: 'Scandinavian',
      packageTier: 'Standard',
      budget: 680000,
      progressPct: 25,
      customerId: rahul.id,
      propertyId: prop3.id,
      assignedDesignerId: designer.id,
      assignedPmId: pm.id,
      startDate: '2026-11-20',
      targetEndDate: '2027-01-10',
      rooms: {
        create: [
          { name: 'Open Loft Living & Bedroom', roomType: 'Living Room', lengthFt: 22, widthFt: 16, heightFt: 10, flooringType: 'Vitrified Tile', ceilingType: 'Minimal Strip', wallColor: '#F7F5F0', floorColor: '#C89D66' },
          { name: 'Compact Straight Kitchen', roomType: 'Kitchen', lengthFt: 10, widthFt: 7, heightFt: 10, flooringType: 'Matte Tile', ceilingType: 'Plain Gypsum', wallColor: '#FFFFFF', floorColor: '#D4CFC5' }
        ]
      }
    }
  });

  // 8. Purchase Orders & Expenses
  await prisma.purchaseOrder.create({
    data: {
      poNumber: 'PO-2026-401',
      projectId: p2.id,
      vendorId: vendors[0].id,
      items: [
        { sku: 'PLY-BWP-710', name: 'CenturyPly Club Prime BWP 710 (18mm)', qty: 65, unit: 'sheet', rate: 2150, amount: 139750 },
        { sku: 'LAM-MER-01', name: 'Merino Anti-Fingerprint Matte Laminate', qty: 70, unit: 'sheet', rate: 1150, amount: 80500 }
      ],
      totalAmount: 220250,
      status: 'RECEIVED',
      expectedDate: '2026-11-18',
      receivedAt: new Date('2026-11-18')
    }
  });

  await prisma.purchaseOrder.create({
    data: {
      poNumber: 'PO-2026-409',
      projectId: p1.id,
      vendorId: vendors[1].id,
      items: [
        { sku: 'HDW-HET-01', name: 'Hettich Sensys 110° Soft-Close Hinge', qty: 48, unit: 'pair', rate: 390, amount: 18720 },
        { sku: 'HDW-HAF-02', name: 'Hafele Matrix Box P Drawer Set', qty: 14, unit: 'set', rate: 2450, amount: 34300 }
      ],
      totalAmount: 53020,
      status: 'ISSUED',
      expectedDate: '2026-12-08'
    }
  });

  await prisma.expense.createMany({
    data: [
      { projectId: p2.id, title: 'Marble Slab Unloading & Site Shifting Labour', category: 'Labour', amount: 18500, paidTo: 'Rajesh Buildcraft', expenseDate: '2026-11-02' },
      { projectId: p2.id, title: 'Whitefield Factory Dispatch Freight', category: 'Transport', amount: 9200, paidTo: 'Metro Logistics', expenseDate: '2026-11-19' },
      { projectId: p1.id, title: '3D Laser Scanning & Site Survey Allowance', category: 'Survey', amount: 4500, paidTo: 'Site Ops Team', expenseDate: '2026-11-13' }
    ]
  });

  // 9. Support Tickets, Notifications, Audit Logs
  await prisma.supportTicket.create({
    data: {
      projectId: p1.id,
      customerId: priya.id,
      subject: 'Requesting warm brass option for kitchen profile handles',
      category: 'Material Change',
      priority: 'NORMAL',
      status: 'OPEN',
      messages: [
        { sender: priya.name, role: 'CUSTOMER', text: 'Can we swap standard matte black handles in the kitchen with brushed bronze knurled pulls?', time: '2026-11-29 11:20' },
        { sender: designer.name, role: 'DESIGNER', text: 'Yes, we have HDW-BRS-03 Brushed Bronze Pulls in stock. I will update the BOM estimate for your review.', time: '2026-11-29 14:05' }
      ]
    }
  });

  await prisma.notification.createMany({
    data: [
      { userId: priya.id, title: 'New Proposal Ready for Review', message: `${p1Prop.title} (v1) has been published for your approval.`, type: 'PROPOSAL' },
      { userId: priya.id, title: 'Invoice INV-2026-083 Due', message: 'Milestone payment for Palm Meadows Villa is scheduled for Dec 5.', type: 'FINANCE' },
      { userId: admin.id, title: 'Low Stock Alert: ACR-GLS-03', message: 'Rehau High-Gloss Acrylic sheets (16 left) are below minimum threshold (20).', type: 'INVENTORY' },
      { userId: admin.id, title: 'New Qualified Lead', message: 'Dr. Neha Kulkarni (3BHK Prestige Shantiniketan) is ready for estimation.', type: 'CRM' }
    ]
  });

  await prisma.auditLog.createMany({
    data: [
      { userId: admin.id, action: 'SYSTEM_SEED', entity: 'System', details: 'Initialized INTERIO360 relational workspace & catalog.' },
      { userId: designer.id, action: 'DESIGN_SUBMITTED', entity: 'DesignVersion', entityId: p1.id, details: 'Submitted Living & Dining Concept v1 for client review.' },
      { userId: priya.id, action: 'PAYMENT_VERIFIED', entity: 'Invoice', entityId: 'INV-2026-001', details: 'Verified ₹1,12,845 retainer payment via Razorpay UPI.' }
    ]
  });
  } // end initial core seed guard

  // 10. Enterprise Turnkey ERP Modules (CRM Activities, Site Visits, Work Orders, Workforce, DPR, Quality, PR/GRN, Inventory)
  const salesExec = usersByEmail['sales@example.com'];
  const supervisor = usersByEmail['supervisor@example.com'];
  const procurementMgr = usersByEmail['procurement@example.com'];
  const allLeads = await prisma.lead.findMany({ orderBy: { createdAt: 'asc' } });
  const executionVendor = vendors.find((v) => v.partnerType === 'VENDOR') || vendors[0];
  const mepVendor = vendors.find((v) => v.name.includes('SparkGrid')) || executionVendor;
  const ceilingVendor = vendors.find((v) => v.name.includes('Kaveri')) || executionVendor;
  const timberSupplier = vendors.find((v) => v.partnerType === 'SUPPLIER') || vendors[0];

  if (allLeads.length && (await prisma.leadActivity.count()) === 0) {
    await prisma.leadActivity.createMany({
      data: [
        {
          leadId: allLeads[0].id,
          userId: salesExec?.id || admin.id,
          activityType: 'CALL',
          subject: 'Initial Discovery & Style Brief Call',
          notes: 'Clients prefer warm oak fluted panels and Japandi lighting; confirmed floor plan PDF available.',
          nextFollowUpDate: '2026-12-03',
          outcome: 'Interested — Site visit booked'
        },
        {
          leadId: allLeads[1]?.id || allLeads[0].id,
          userId: salesExec?.id || admin.id,
          activityType: 'WHATSAPP',
          subject: 'Shared Modular Kitchen Portfolio & Estimate Range',
          notes: 'Sent Acrylic vs Matte Laminate comparison brochure and indicative ₹14.5L budget band.',
          nextFollowUpDate: '2026-12-05',
          outcome: 'Requested 2D kitchen layout option'
        }
      ]
    });
  }

  if (p1 && (await prisma.siteVisit.count()) === 0) {
    await prisma.siteVisit.createMany({
      data: [
        {
          visitNumber: 'SV-2026-101',
          leadId: allLeads[0]?.id || null,
          assignedToId: supervisor?.id || pm.id,
          scheduledAt: '2026-12-03 11:00',
          status: 'SCHEDULED',
          address: 'Adarsh Palm Retreat Phase 3, Villa 88, Bellandur, Bengaluru',
          requirementsSummary: 'Laser survey of 3,400 sqft villa ground + first floor + staircase foyer.',
          siteConditions: 'Possession handed over; lifts operational.',
          notes: 'Carry Bosch laser measurer and sample veneer box.'
        },
        {
          visitNumber: 'SV-2026-098',
          customerId: priya.id,
          propertyId: prop1?.id || null,
          projectId: p1.id,
          assignedToId: supervisor?.id || pm.id,
          scheduledAt: '2026-11-12 10:30',
          status: 'COMPLETED',
          address: 'Prestige Lakeside Habitat Tower 4, 1204, Whitefield',
          measurementsJson: { livingFt: '18 x 14 x 10', masterFt: '14 x 12 x 10', kitchenFt: '11 x 8 x 10', ceilingDropMaxIn: 6 },
          requirementsSummary: 'Parallel kitchen with chimney ducting to east shaft; AC copper piping concealed.',
          siteConditions: 'Wall plaster cured, wet points verified, 3-phase DB active.',
          notes: 'Measurement sheet signed off by Priya Sharma on site.'
        }
      ]
    });
  }

  // Enrich Proposals with CGST/SGST & Quotation Numbers
  const proposals = await prisma.proposal.findMany();
  for (const prop of proposals) {
    if (!prop.quotationNumber) {
      const subtotal = Math.round((prop.amount / 1.18) * 100) / 100;
      const gstAmount = Math.round((prop.amount - subtotal) * 100) / 100;
      await prisma.proposal.update({
        where: { id: prop.id },
        data: {
          quotationNumber: prop.proposalNumber.replace('PROP-', 'QTN-'),
          subtotal,
          cgstPct: 9,
          sgstPct: 9,
          igstPct: 0,
          gstAmount,
          validUntil: '2026-12-31',
          status: prop.status === 'APPROVED' ? 'ACCEPTED' : prop.status,
          lineItems: [
            { itemName: 'Modular Kitchen & Island Countertop Fabrication', room: 'Kitchen', unit: 'sqft', qty: 185, rate: 2150, amount: 397750 },
            { itemName: 'Floor-to-Ceiling Wardrobes & Walk-in Carcass', room: 'Master Suite', unit: 'sqft', qty: 240, rate: 1850, amount: 444000 },
            { itemName: 'Gypsum False Ceiling, Cove Lighting & Surface Paint', room: 'Whole Home', unit: 'sqft', qty: 980, rate: 145, amount: 142100 }
          ]
        }
      });
    }
  }

  if (p2 && (await prisma.workOrder.count()) === 0) {
    const p2Prop = await prisma.proposal.findFirst({ where: { projectId: p2.id } });
    await prisma.workOrder.create({
      data: {
        workOrderNumber: 'WO-2026-094-01',
        projectId: p2.id,
        proposalId: p2Prop?.id || null,
        vendorId: executionVendor.id,
        title: 'Palm Meadows Villa — Island Kitchen, Walk-In Closets & Fluted Wall Execution',
        scopeOfWork: 'Supply & site installation of Rehau acrylic island kitchen, walk-in closets, and fluted Burma teak feature wall per locked V2 drawings.',
        startDate: '2026-10-15',
        targetEndDate: '2026-12-20',
        subtotal: 2898305,
        taxAmount: 521695,
        totalAmount: 3420000,
        status: 'IN_PROGRESS',
        terms: 'Weekly quality sign-off by Site Supervisor; 5% retention held for 30 days post handover.',
        assignedSupervisor: supervisor?.name || pm.name,
        approvedBy: admin.name,
        customerVisible: true,
        lineItems: {
          create: [
            { itemName: 'Italian Marble Atrium Flooring & Mirror Polish', category: 'Flooring', roomName: 'Living Atrium', unit: 'sqft', quantity: 620, unitRate: 680, amount: 421600, status: 'COMPLETED' },
            { itemName: 'Rehau High-Gloss Acrylic Island Kitchen & Quartz', category: 'Carpentry', roomName: 'Island Kitchen', unit: 'sqft', quantity: 260, unitRate: 2850, amount: 741000, status: 'IN_PROGRESS' },
            { itemName: 'Master Walk-In Wardrobe with Glass Shutters & LED', category: 'Carpentry', roomName: 'Master Suite', unit: 'sqft', quantity: 320, unitRate: 2450, amount: 784000, status: 'IN_PROGRESS' },
            { itemName: 'Gyproc Architectural Cove Ceiling & COB Lighting', category: 'Ceiling', roomName: 'All Rooms', unit: 'sqft', quantity: 1450, unitRate: 215, amount: 311750, status: 'COMPLETED' }
          ]
        },
        milestones: {
          create: [
            { title: 'Civil, Marble Laying & Electrical Rough-In', percentage: 30, amount: 1026000, dueDate: '2026-11-10', status: 'COMPLETED', completedAt: new Date('2026-11-10') },
            { title: 'Gypsum False Ceiling & Factory Carcass Dispatch', percentage: 40, amount: 1368000, dueDate: '2026-12-08', status: 'IN_PROGRESS' },
            { title: 'Hardware Fitting, Polish & Final Snag Closure', percentage: 30, amount: 1026000, dueDate: '2026-12-24', status: 'PENDING' }
          ]
        }
      }
    });
  }

  if (p2 && (await prisma.labourWorker.count()) === 0) {
    const w1 = await prisma.labourWorker.create({
      data: { workerCode: 'LBR-001', name: 'Ramesh Vishwakarma', phone: '+91 98450 31001', skillType: 'Carpenter', skillLevel: 'SKILLED', dailyWage: 1200, overtimeRate: 180, aadhaarLast4: '4821', vendorId: executionVendor.id, advanceBalance: 2000 }
    });
    const w2 = await prisma.labourWorker.create({
      data: { workerCode: 'LBR-002', name: 'Salim Khan', phone: '+91 98450 31002', skillType: 'Modular Installer', skillLevel: 'SKILLED', dailyWage: 1150, overtimeRate: 170, aadhaarLast4: '7390', vendorId: executionVendor.id, advanceBalance: 0 }
    });
    const w3 = await prisma.labourWorker.create({
      data: { workerCode: 'LBR-003', name: 'Manjunath Reddy', phone: '+91 98450 31003', skillType: 'Electrician', skillLevel: 'SKILLED', dailyWage: 1100, overtimeRate: 165, aadhaarLast4: '1954', vendorId: mepVendor.id, advanceBalance: 1500 }
    });
    const w4 = await prisma.labourWorker.create({
      data: { workerCode: 'LBR-004', name: 'Babu Rao', phone: '+91 98450 31004', skillType: 'Painter', skillLevel: 'SEMI_SKILLED', dailyWage: 900, overtimeRate: 140, aadhaarLast4: '6012', vendorId: ceilingVendor.id, advanceBalance: 500 }
    });
    const w5 = await prisma.labourWorker.create({
      data: { workerCode: 'LBR-005', name: 'Dinesh Kumar', phone: '+91 98450 31005', skillType: 'Helper', skillLevel: 'HELPER', dailyWage: 650, overtimeRate: 100, aadhaarLast4: '8834', advanceBalance: 0 }
    });

    await prisma.labourAssignment.createMany({
      data: [
        { workerId: w1.id, projectId: p2.id, roleOnSite: 'Master Kitchen Lead Carpenter', startDate: '2026-11-15', status: 'ACTIVE' },
        { workerId: w2.id, projectId: p2.id, roleOnSite: 'Walk-in Closet Carcass Fitting', startDate: '2026-11-18', status: 'ACTIVE' },
        { workerId: w3.id, projectId: p2.id, roleOnSite: 'Cove LED & Smart Switch Termination', startDate: '2026-11-20', status: 'ACTIVE' },
        { workerId: w4.id, projectId: p1.id, roleOnSite: 'Ceiling Primer & Wall Putty Prep', startDate: '2026-11-28', status: 'ACTIVE' }
      ]
    });

    await prisma.labourAttendance.createMany({
      data: [
        { workerId: w1.id, projectId: p2.id, attendanceDate: '2026-12-01', status: 'PRESENT', hoursWorked: 8, overtimeHours: 2, recordedBy: supervisor?.name || pm.name },
        { workerId: w2.id, projectId: p2.id, attendanceDate: '2026-12-01', status: 'PRESENT', hoursWorked: 8, overtimeHours: 1, recordedBy: supervisor?.name || pm.name },
        { workerId: w3.id, projectId: p2.id, attendanceDate: '2026-12-01', status: 'PRESENT', hoursWorked: 8, overtimeHours: 0, recordedBy: supervisor?.name || pm.name },
        { workerId: w4.id, projectId: p1.id, attendanceDate: '2026-12-01', status: 'HALF_DAY', hoursWorked: 4, overtimeHours: 0, recordedBy: supervisor?.name || pm.name },
        { workerId: w5.id, projectId: p2.id, attendanceDate: '2026-12-01', status: 'PRESENT', hoursWorked: 8, overtimeHours: 0, recordedBy: supervisor?.name || pm.name }
      ]
    });

    await prisma.labourPayment.createMany({
      data: [
        { workerId: w1.id, projectId: p2.id, periodStart: '2026-11-15', periodEnd: '2026-11-30', daysWorked: 14, overtimeHours: 8, grossWage: 18240, advanceDeducted: 1000, netPaid: 17240, paymentType: 'WAGE', paymentMode: 'UPI', paidDate: '2026-11-30', notes: 'Fortnightly site payout settled.' },
        { workerId: w2.id, projectId: p2.id, periodStart: '2026-11-15', periodEnd: '2026-11-30', daysWorked: 14, overtimeHours: 4, grossWage: 16780, advanceDeducted: 0, netPaid: 16780, paymentType: 'WAGE', paymentMode: 'Bank Transfer', paidDate: '2026-11-30' }
      ]
    });
  }

  if (p2 && (await prisma.siteDailyReport.count()) === 0) {
    await prisma.siteDailyReport.createMany({
      data: [
        {
          reportNumber: 'DPR-2026-094-012',
          projectId: p2.id,
          reportDate: '2026-12-01',
          supervisorName: supervisor?.name || pm.name,
          summary: 'Island kitchen carcass aligned & walk-in wardrobe loft framing 80% complete.',
          workCompleted: 'Fixed Hafele drawer runners in kitchen base units; completed master bedroom sliding track alignment.',
          workforceCount: 5,
          weatherOrAccess: 'Clear site access; service elevator operational 9 AM - 6 PM',
          issuesAndDelays: 'Awaiting 4 remaining Rehau High-Gloss Acrylic sheets for tall pantry unit.',
          nextDayPlan: 'Complete pantry shutter installation and start LED profile testing.',
          progressPct: 68
        },
        {
          reportNumber: 'DPR-2026-101-004',
          projectId: p1.id,
          reportDate: '2026-12-01',
          supervisorName: supervisor?.name || pm.name,
          summary: 'Site marking & electrical conduit layout completed for Living and Master Suite.',
          workCompleted: 'Chalk-line marking verified against V1 2D drawing; recessed wall boxes chased.',
          workforceCount: 3,
          weatherOrAccess: 'Society permit approved till Jan 15',
          issuesAndDelays: 'None',
          nextDayPlan: 'Pressure test concealed plumbing line before tile/putty.',
          progressPct: 38
        }
      ]
    });
  }

  if (p2 && (await prisma.qualityInspection.count()) === 0) {
    await prisma.qualityInspection.createMany({
      data: [
        {
          inspectionNumber: 'QC-2026-094-01',
          projectId: p2.id,
          stageName: 'Flooring & False Ceiling Framing Check',
          inspectorName: pm.name,
          inspectionDate: '2026-11-24',
          score: 96,
          status: 'PASSED',
          checklistJson: [
            { item: 'Marble joint epoxy levelness within 0.5mm', passed: true },
            { item: 'Gyproc perimeter GI channel spacing 450mm c/c', passed: true },
            { item: 'Concealed wire continuity & earthing resistance', passed: true }
          ],
          snagNotes: 'All spirit-level and electrical insulation tests cleared with 96% quality score.'
        },
        {
          inspectionNumber: 'QC-2026-094-02',
          projectId: p2.id,
          stageName: 'Kitchen Carcass Plumb & Edge-Banding Audit',
          inspectorName: supervisor?.name || pm.name,
          inspectionDate: '2026-12-01',
          score: 88,
          status: 'RECTIFICATION_REQUIRED',
          checklistJson: [
            { item: 'Base cabinet spirit level tolerance', passed: true },
            { item: '2mm PVC edge-banding finish on sink unit', passed: false },
            { item: 'Soft-close hinge alignment', passed: true }
          ],
          snagNotes: 'Re-seal bottom edge-band near dishwasher cutout before quartz placement.'
        }
      ]
    });
  }

  if (p1 && (await prisma.purchaseRequest.count()) === 0) {
    await prisma.purchaseRequest.createMany({
      data: [
        {
          prNumber: 'PR-2026-101-01',
          projectId: p1.id,
          requestedBy: designer.name,
          supplierId: timberSupplier.id,
          items: [
            { sku: 'ACR-GLS-03', name: 'Rehau High-Gloss Acrylic Kitchen Shutter Sheet', qty: 18, unit: 'sheet', estRate: 3100 }
          ],
          estimatedTotal: 55800,
          neededByDate: '2026-12-10',
          priority: 'HIGH',
          status: 'APPROVED',
          approvedBy: procurementMgr?.name || admin.name,
          notes: 'Replenish acrylic stock below min threshold (16/20) + reserve 12 sheets for Prestige 2BHK.'
        },
        {
          prNumber: 'PR-2026-094-05',
          projectId: p2.id,
          requestedBy: supervisor?.name || pm.name,
          supplierId: vendors.find((v) => v.name.includes('Lumina'))?.id || timberSupplier.id,
          items: [
            { sku: 'LGT-PRF-02', name: 'Recessed 24V Linear LED Cove Profile Strip', qty: 45, unit: 'meter', estRate: 310 }
          ],
          estimatedTotal: 13950,
          neededByDate: '2026-12-07',
          priority: 'MEDIUM',
          status: 'PENDING',
          notes: 'Additional cove length for master walk-in wardrobe.'
        }
      ]
    });
  }

  const receivedPo = await prisma.purchaseOrder.findFirst({ where: { status: 'RECEIVED' } });
  if (receivedPo && (await prisma.goodsReceiptNote.count()) === 0) {
    await prisma.goodsReceiptNote.create({
      data: {
        grnNumber: 'GRN-2026-401-01',
        purchaseOrderId: receivedPo.id,
        receivedBy: supervisor?.name || pm.name,
        receivedDate: '2026-11-18',
        itemsReceived: receivedPo.items,
        qualityStatus: 'ACCEPTED',
        notes: 'All 65 BWP sheets & 70 laminate sheets inspected with zero moisture damage.'
      }
    });
  }

  if ((await prisma.inventoryTransaction.count()) === 0 && materials.length > 0) {
    await prisma.inventoryTransaction.createMany({
      data: [
        { materialId: materials[0].id, projectId: p2?.id || null, txType: 'INWARD_GRN', quantity: 65, balanceAfter: materials[0].stockQty, referenceNo: 'GRN-2026-401-01', notes: 'Received against PO-2026-401', createdBy: procurementMgr?.name || admin.name },
        { materialId: materials[0].id, projectId: p2?.id || null, txType: 'ISSUE_TO_SITE', quantity: -42, balanceAfter: materials[0].stockQty, referenceNo: 'ISS-2026-094-01', notes: 'Issued for Villa Walk-in & Kitchen carcass', createdBy: supervisor?.name || pm.name }
      ]
    });

    if (p2) {
      await prisma.materialIssue.create({
        data: {
          issueNumber: 'ISS-2026-094-01',
          projectId: p2.id,
          materialId: materials[0].id,
          quantity: 42,
          issuedTo: 'Ramesh Vishwakarma (Buildcraft)',
          issueDate: '2026-11-20',
          purpose: 'Walk-in Closet & Island Kitchen Carcass Fabrication',
          returnedQty: 2,
          wastageQty: 1.5
        }
      });
    }
  }

  if (p2 && (await prisma.vendorPayment.count()) === 0) {
    await prisma.vendorPayment.createMany({
      data: [
        {
          paymentNumber: 'VP-2026-001',
          vendorId: timberSupplier.id,
          projectId: p2.id,
          referenceType: 'PURCHASE_ORDER',
          referenceId: 'PO-2026-401',
          amount: 220250,
          paymentMode: 'NEFT',
          transactionRef: 'UTR202611209901',
          paymentDate: '2026-11-20',
          status: 'PAID',
          notes: 'Settled supplier invoice for BWP Plywood & Merino Laminates.'
        },
        {
          paymentNumber: 'VP-2026-002',
          vendorId: executionVendor.id,
          projectId: p2.id,
          referenceType: 'WORK_ORDER',
          referenceId: 'WO-2026-094-01',
          amount: 380000,
          paymentMode: 'RTGS',
          transactionRef: 'UTR202611254412',
          paymentDate: '2026-11-25',
          status: 'PAID',
          notes: 'Milestone 1 carpentry mobilization & ceiling execution payout.'
        }
      ]
    });
  }

  if (p2 && (await prisma.projectChangeOrder.count()) === 0) {
    await prisma.projectChangeOrder.create({
      data: {
        changeNumber: 'CO-2026-094-01',
        projectId: p2.id,
        title: 'Add Motorised Curtain Pelmet & Lutron Dimmer Scenes in Living Atrium',
        description: 'Client requested Somfy motorised drape tracks integrated into double-height cove ceiling.',
        costDelta: 84000,
        timelineDeltaDays: 4,
        status: 'APPROVED',
        requestedBy: priya.name,
        approvedBy: admin.name
      }
    });
  }

  // 11. Labour Rate Cards & Material PBR Texture Profiles
  const rateCards = [
    { trade: 'Carpenter', skillLevel: 'SKILLED', dailyRate: 1200, overtimeRate: 180, unitOutput: '18 sqft/day' },
    { trade: 'Modular Installer', skillLevel: 'SKILLED', dailyRate: 1150, overtimeRate: 170, unitOutput: '22 sqft/day' },
    { trade: 'Electrician', skillLevel: 'SKILLED', dailyRate: 1100, overtimeRate: 165, unitOutput: '12 points/day' },
    { trade: 'Plumber', skillLevel: 'SKILLED', dailyRate: 1100, overtimeRate: 165, unitOutput: '4 points/day' },
    { trade: 'Painter', skillLevel: 'SEMI_SKILLED', dailyRate: 900, overtimeRate: 140, unitOutput: '180 sqft/day' },
    { trade: 'Civil Mason', skillLevel: 'SKILLED', dailyRate: 1050, overtimeRate: 155, unitOutput: '80 sqft/day' },
    { trade: 'Tile Installer', skillLevel: 'SKILLED', dailyRate: 1150, overtimeRate: 170, unitOutput: '90 sqft/day' },
    { trade: 'Gypsum Installer', skillLevel: 'SKILLED', dailyRate: 1050, overtimeRate: 155, unitOutput: '110 sqft/day' },
    { trade: 'Fabricator', skillLevel: 'SKILLED', dailyRate: 1150, overtimeRate: 170, unitOutput: '40 kg/day' },
    { trade: 'Helper', skillLevel: 'HELPER', dailyRate: 650, overtimeRate: 100, unitOutput: 'Support' },
    { trade: 'Supervisor', skillLevel: 'SKILLED', dailyRate: 1450, overtimeRate: 200, unitOutput: 'Site Ops' },
    { trade: 'Site Cleaner', skillLevel: 'HELPER', dailyRate: 600, overtimeRate: 90, unitOutput: 'Snag Prep' }
  ];
  for (const rc of rateCards) {
    await prisma.labourRateCard.upsert({ where: { trade: rc.trade }, update: rc, create: rc });
  }

  const textureByCategory = {
    Plywood: { textureType: 'wood', finish: 'Marine BWP', thicknessMm: 18 },
    HDHMR: { textureType: 'wood', finish: 'High Density Matte', thicknessMm: 18 },
    Laminates: { textureType: 'laminate', finish: 'Anti-Fingerprint Matte', thicknessMm: 1 },
    Veneers: { textureType: 'wood', finish: 'Natural Fluted Teak', thicknessMm: 0.5 },
    Acrylic: { textureType: 'glass', finish: 'High Gloss Polymer', thicknessMm: 1.5 },
    Marble: { textureType: 'marble', finish: 'Honed Italian Marble', thicknessMm: 18 },
    Tiles: { textureType: 'tile', finish: 'Matte Porcelain', thicknessMm: 10 },
    Paint: { textureType: 'paint', finish: 'Silk Emulsion', thicknessMm: 0.2 },
    'False ceiling': { textureType: 'paint', finish: 'Gypsum Matte', thicknessMm: 12.5 },
    'Kitchen accessories': { textureType: 'quartz', finish: 'Polished Quartz', thicknessMm: 20 },
    Furniture: { textureType: 'fabric', finish: 'Belgian Boucle & Teak', thicknessMm: 25 },
    Lighting: { textureType: 'metal', finish: 'Anodized Aluminium', thicknessMm: 12 },
    Hinges: { textureType: 'metal', finish: 'Brushed Steel', thicknessMm: 2 },
    Channels: { textureType: 'metal', finish: 'Anthracite Steel', thicknessMm: 2 },
    Handles: { textureType: 'metal', finish: 'Brushed Bronze', thicknessMm: 4 },
    'Electrical accessories': { textureType: 'metal', finish: 'Matte Charcoal', thicknessMm: 8 }
  };
  for (const m of materials) {
    const prof = textureByCategory[m.category] || { textureType: 'laminate', finish: 'Matte', thicknessMm: 18 };
    await prisma.material.update({ where: { id: m.id }, data: prof });
  }

  console.log('DEZINE STREET Enterprise ERP database seeded completely!');
}

export async function seedIfEmpty() {
  const count = await prisma.user.count();
  if (count === 0) {
    console.log('[seed] Empty database detected and demo seeding is enabled; running initial idempotent demo seed...');
    await seedDatabase();
    console.log('[seed] Demo seed completed successfully.');
    return { status: 'completed', seeded: true };
  }
  console.log(`[seed] Existing records detected (${count} users); skipping demo seed to preserve existing data.`);
  return { status: 'skipped', seeded: false, reason: 'existing_data', userCount: count };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedDatabase()
    .then(() => prisma.$disconnect())
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
