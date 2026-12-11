import { getDb } from './database';
import { hashPassword } from '../services/auth';
import { calculateDeliveryFinancials, ensureSettlementPeriodExists } from '../services/commission';
import { haversineDistanceKm } from '../services/dispatch';
import { ensureDistancePricingSeeded } from '../services/pricing';

export const NAIROBI_AREAS: Record<string, { lat: number; lng: number; sampleAddress: string }> = {
  'Nairobi - Westlands': { lat: -1.2648, lng: 36.8047, sampleAddress: 'Westgate / Sarit Precinct, Westlands' },
  'Nairobi - Kilimani': { lat: -1.2892, lng: 36.7879, sampleAddress: 'Yaya Centre / Argwings Kodhek Rd, Kilimani' },
  'Nairobi - CBD': { lat: -1.2864, lng: 36.8219, sampleAddress: 'Kenyatta Avenue / Kimathi St, CBD' },
  'Nairobi - Karen': { lat: -1.3197, lng: 36.7073, sampleAddress: 'Karen Hardy / Galleria Mall, Karen' },
  'Nairobi - Eastlands': { lat: -1.2856, lng: 36.8835, sampleAddress: 'Buruburu Phase 3 / Mumias South Rd, Eastlands' },
  'Nairobi - Thika Road': { lat: -1.2195, lng: 36.8891, sampleAddress: 'TRM Drive / Roysambu, Thika Road' },
  'Nairobi - Embakasi': { lat: -1.3192, lng: 36.8981, sampleAddress: 'Nyayo Estate Gate B, Embakasi' },
  'Nairobi - Lavington': { lat: -1.2797, lng: 36.7681, sampleAddress: 'Lavington Mall, James Gichuru Rd' },
  'Nairobi - Upper Hill': { lat: -1.2988, lng: 36.8142, sampleAddress: 'Britam Tower / Hospital Rd, Upper Hill' },
};

// Generates a crisp previewable SVG document image for seeded KYC / registration certificates
function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function makeSampleDocSvg(title: string, subtitle: string, lines: string[]): string {
  const lineEls = lines
    .map((l, i) => `<text x="36" y="${138 + i * 28}" fill="#1e293b" font-family="Arial,sans-serif" font-size="14">${escapeXml(l)}</text>`)
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="320" viewBox="0 0 560 320">
    <rect width="560" height="320" rx="14" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
    <rect width="560" height="68" rx="14" fill="#6d28d9"/>
    <rect y="54" width="560" height="14" fill="#6d28d9"/>
    <rect y="68" width="560" height="5" fill="#f97316"/>
    <text x="36" y="34" fill="#ffffff" font-family="Arial,sans-serif" font-size="18" font-weight="bold">${escapeXml(title)}</text>
    <text x="36" y="54" fill="#ede9fe" font-family="Arial,sans-serif" font-size="12">${escapeXml(subtitle)}</text>
    <text x="36" y="102" fill="#6d28d9" font-family="Arial,sans-serif" font-size="12" font-weight="bold">OFFICIAL DOCUMENT PREVIEW (SUBMITTED TO COURA DELIVERIES)</text>
    ${lineEls}
    <rect x="380" y="242" width="144" height="44" rx="8" fill="#fff7ed" stroke="#f97316" stroke-width="1.5"/>
    <text x="452" y="269" text-anchor="middle" fill="#c2410c" font-family="Arial,sans-serif" font-size="12" font-weight="bold">REPUBLIC OF KENYA</text>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf-8').toString('base64')}`;
}

const COURA_HQ_STAFF = [
  {
    username: 'bianca',
    email: 'bianca@couradeliveries.co.ke',
    role: 'ADMIN',
    fullName: 'Bianca',
    entityId: 'HQ-BIANCA',
    department: 'Executive & Technical Admin',
    jobTitle: 'Founder, Super Admin & Technical Lead',
  },
  {
    username: 'branham',
    email: 'branham@couradeliveries.co.ke',
    role: 'STAFF_BRANHAM',
    fullName: 'Branham',
    entityId: 'HQ-BRANHAM',
    department: 'Marketing, Research & Finance',
    jobTitle: 'Head of Marketing, Research & Detailed Financials',
  },
  {
    username: 'patricia',
    email: 'patricia@couradeliveries.co.ke',
    role: 'STAFF_PATRICIA',
    fullName: 'Patricia',
    entityId: 'HQ-PATRICIA',
    department: 'Social Media, Sales & Onboarding',
    jobTitle: 'Social Media, Marketing & Business Onboarding Lead',
  },
];

// Lean, realistic rider roster: 4 Approved Riders + 1 Pending (John Doe) for onboarding workflow testing
const COURA_RIDERS = [
  {
    riderId: 'RID-001',
    email: 'samuel.k@riders.couradeliveries.co.ke',
    name: 'Samuel K.',
    serviceArea: 'Nairobi - Westlands',
    status: 'Approved',
    availability: 'Busy',
    verified: 1,
    rating: 4.9,
    override: 0.12,
    cycle: 'Weekly',
    phone: '+254712345001',
    nationalId: '29841201',
    licence: 'DL-KE-8841201',
    licenceExpiry: '2028-09-15',
    kinName: 'Mary Kamau',
    kinPhone: '+254722110001',
    vehicleType: 'Motorcycle',
    vehiclePlate: 'KMEB 412A',
    lat: -1.2639,
    lng: 36.8034,
  },
  {
    riderId: 'RID-002',
    email: 'grace.w@riders.couradeliveries.co.ke',
    name: 'Grace W.',
    serviceArea: 'Nairobi - Kilimani',
    status: 'Approved',
    availability: 'Busy',
    verified: 1,
    rating: 4.8,
    override: 0.15,
    cycle: 'Weekly',
    phone: '+254712345002',
    nationalId: '31420988',
    licence: 'DL-KE-9120411',
    licenceExpiry: '2029-03-20',
    kinName: 'Peter Wanjiru',
    kinPhone: '+254722110002',
    vehicleType: 'Motorcycle',
    vehiclePlate: 'KMFC 889K',
    lat: -1.2904,
    lng: 36.7868,
  },
  {
    riderId: 'RID-003',
    email: 'kelvin.o@riders.couradeliveries.co.ke',
    name: 'Kelvin O.',
    serviceArea: 'Nairobi - CBD',
    status: 'Approved',
    availability: 'Available',
    verified: 1,
    rating: 4.6,
    override: 0.15,
    cycle: 'Monthly',
    phone: '+254712345003',
    nationalId: '28710443',
    licence: 'DL-KE-7731902',
    licenceExpiry: '2027-11-10',
    kinName: 'Rose Otieno',
    kinPhone: '+254722110003',
    vehicleType: 'Motorcycle',
    vehiclePlate: 'KMDX 205M',
    lat: -1.2849,
    lng: 36.8231,
  },
  {
    riderId: 'RID-004',
    email: 'amina.h@riders.couradeliveries.co.ke',
    name: 'Amina H.',
    serviceArea: 'Nairobi - Eastlands',
    status: 'Approved',
    availability: 'Available',
    verified: 1,
    rating: 4.7,
    override: 0.1,
    cycle: 'Weekly',
    phone: '+254712345004',
    nationalId: '34112093',
    licence: 'DL-KE-9508214',
    licenceExpiry: '2029-07-01',
    kinName: 'Hassan Ali',
    kinPhone: '+254722110004',
    vehicleType: 'Motorcycle',
    vehiclePlate: 'KMGJ 309E',
    lat: -1.2861,
    lng: 36.8812,
  },
  {
    riderId: 'RID-005',
    email: 'johndoe@riders.couradeliveries.co.ke',
    name: 'John Doe',
    serviceArea: 'Nairobi - Karen',
    status: 'Pending',
    availability: 'Offline',
    verified: 0,
    rating: null,
    override: null,
    cycle: 'Weekly',
    phone: '+254712345005',
    nationalId: '36721044',
    licence: 'DL-KE-9823401',
    licenceExpiry: '2029-05-30',
    kinName: 'Jane Doe',
    kinPhone: '+254722110005',
    vehicleType: 'Motorcycle',
    vehiclePlate: 'KMHL 902P',
    lat: -1.3188,
    lng: 36.7095,
  },
];

// Lean, focused business list: Glow by Bee, Naicomm, Savannah Roasters + Pending Jane Doe Essentials
const COURA_BUSINESSES = [
  {
    businessId: 'BUS-001',
    email: 'orders@glowbybee.co.ke',
    name: 'Glow by Bee',
    category: 'Beauty & Cosmetics',
    area: 'Nairobi - Kilimani',
    status: 'Approved',
    override: 0.15,
    contactPerson: 'Beatrice Wanjiku',
    phone: '+254720100001',
    regNo: 'PVT-KE-2024-10421',
    kraPin: 'P051842910B',
    estWeekly: '25 - 50 orders/week',
    address: 'Adlife Plaza, Ring Rd Kilimani',
    lat: -1.2889,
    lng: 36.7871,
  },
  {
    businessId: 'BUS-002',
    email: 'dispatch@naicomm.co.ke',
    name: 'Naicomm',
    category: 'Electronics & Tech',
    area: 'Nairobi - CBD',
    status: 'Approved',
    override: 0.12,
    contactPerson: 'Daniel Ochieng',
    phone: '+254720100002',
    regNo: 'PVT-KE-2022-88412',
    kraPin: 'P051392044N',
    estWeekly: '30 - 60 orders/week',
    address: 'Bazaar Plaza Suite 6A, Moi Avenue, CBD',
    lat: -1.2837,
    lng: 36.8219,
  },
  {
    businessId: 'BUS-003',
    email: 'hello@savannahroasters.co.ke',
    name: 'Savannah Roasters',
    category: 'Food & Coffee',
    area: 'Nairobi - Westlands',
    status: 'Approved',
    override: null,
    contactPerson: 'Nadia Kamau',
    phone: '+254720100003',
    regNo: 'PVT-KE-2023-51904',
    kraPin: 'P051672109S',
    estWeekly: '15 - 30 orders/week',
    address: 'Woodvale Grove, Westlands',
    lat: -1.2644,
    lng: 36.8041,
  },
  {
    businessId: 'BUS-004',
    email: 'janedoe@essentials.co.ke',
    name: 'Jane Doe Essentials',
    category: 'Fashion & Lifestyle',
    area: 'Nairobi - Lavington',
    status: 'Pending',
    override: null,
    contactPerson: 'Jane Doe',
    phone: '+254720100004',
    regNo: 'BN-KE-2026-99104',
    kraPin: 'P052110482J',
    estWeekly: '10 - 25 orders/week',
    address: 'Lavington Curve Mall, James Gichuru Rd',
    lat: -1.2797,
    lng: 36.7681,
  },
];

// Clean, lean 12-delivery dataset covering every workflow status & all 3 approved businesses
const COURA_DELIVERIES: Array<[string, string, string, string | null, string, string, number]> = [
  ['2026-11-18', 'DEL-0001', 'BUS-003', 'RID-002', 'Business-selected', 'Delivered', 350],
  ['2026-11-19', 'DEL-0002', 'BUS-001', 'RID-001', 'Business-selected', 'Delivered', 300],
  ['2026-11-20', 'DEL-0003', 'BUS-002', 'RID-003', 'Auto-allocated', 'Delivered', 250],
  ['2026-11-21', 'DEL-0004', 'BUS-001', 'RID-002', 'Business-selected', 'Delivered', 420],
  ['2026-11-22', 'DEL-0005', 'BUS-002', 'RID-004', 'Auto-allocated', 'Delivered', 280],
  ['2026-11-24', 'DEL-0006', 'BUS-003', 'RID-001', 'Auto-allocated', 'Delivered', 500],
  ['2026-11-25', 'DEL-0007', 'BUS-001', 'RID-003', 'Business-selected', 'Delivered', 220],
  ['2026-11-26', 'DEL-0008', 'BUS-002', 'RID-004', 'Auto-allocated', 'Delivered', 380],
  ['2026-11-27', 'DEL-0009', 'BUS-002', 'RID-003', 'Auto-allocated', 'Failed', 250],
  ['2026-11-28', 'DEL-0010', 'BUS-001', 'RID-004', 'Admin-assigned', 'Cancelled', 200],
  ['2026-12-02', 'DEL-0011', 'BUS-001', 'RID-002', 'Auto-allocated', 'Order Assigned', 280],
  ['2026-12-03', 'DEL-0012', 'BUS-003', 'RID-001', 'Business-selected', 'In Transit', 320],
];

const DROPOFF_POOL = [
  'Nairobi - Westlands',
  'Nairobi - Kilimani',
  'Nairobi - CBD',
  'Nairobi - Karen',
  'Nairobi - Eastlands',
  'Nairobi - Lavington',
  'Nairobi - Upper Hill',
];

const PACKAGES: Record<string, string[]> = {
  'BUS-001': ['Glow by Bee Skincare Gift Box', 'Organic Body Butter & Serum Set', 'Beauty Care Express Parcel'],
  'BUS-002': ['Naicomm Fiber Router & Kit', 'Smartphone Sealed Order', 'Enterprise Network Hardware'],
  'BUS-003': ['Savannah Roasters Coffee Beans (2kg)', 'Cold Brew & Pastry Box', 'Office Espresso Subscription Pack'],
};

export function seedDatabase(force = false): void {
  const db = getDb();
  ensureDistancePricingSeeded();
  const hasDocs = (db.prepare('SELECT COUNT(*) as cnt FROM onboarding_documents').get() as { cnt: number }).cnt;
  const hasBianca = db.prepare("SELECT id FROM users WHERE email = 'bianca@couradeliveries.co.ke'").get();
  if (hasBianca && hasDocs > 0 && !force) {
    ensureInsightsSeeded();
    return;
  }

  db.exec(`
    DELETE FROM rider_wallet_transactions;
    DELETE FROM distance_pricing_tiers;
    DELETE FROM distance_pricing_model;
    DELETE FROM onboarding_documents;
    DELETE FROM marketing_seo_items;
    DELETE FROM social_media_posts;
    DELETE FROM engagement_events;
    DELETE FROM audit_logs;
    DELETE FROM support_tickets;
    DELETE FROM notifications;
    DELETE FROM masked_messages;
    DELETE FROM financial_adjustments;
    DELETE FROM settlement_payments;
    DELETE FROM settlement_periods;
    DELETE FROM delivery_offers;
    DELETE FROM deliveries;
    DELETE FROM business_saved_addresses;
    DELETE FROM riders;
    DELETE FROM businesses;
    DELETE FROM system_config;
    DELETE FROM users;
  `);

  const defaultPassHash = hashPassword('password123');
  ensureDistancePricingSeeded();

  // 1. System Config
  const defaultScenarios = {
    Conservative: { ridersAtLaunch: 20, monthlyRiderGrowth: 0.05, deliveriesPerRiderPerDay: 8, avgEarningsPerDelivery: 200, completionRate: 0.9 },
    Base: { ridersAtLaunch: 40, monthlyRiderGrowth: 0.08, deliveriesPerRiderPerDay: 12, avgEarningsPerDelivery: 250, completionRate: 0.93 },
    Optimistic: { ridersAtLaunch: 80, monthlyRiderGrowth: 0.1, deliveriesPerRiderPerDay: 15, avgEarningsPerDelivery: 300, completionRate: 0.95 },
  };

  db.prepare(
    `INSERT OR REPLACE INTO system_config (
      id, commission_model, commission_model_status,
      settlement_cycle_policy, settlement_cycle_status, company_cycle_choice,
      hosting_decision, hosting_status,
      commission_collection, commission_collection_status,
      default_commission_rate, currency, launch_city, working_days_per_month,
      active_scenario, scenarios_json, updated_by
    ) VALUES (1, ?, 'Open', ?, 'Open', 'Weekly', ?, 'Open', ?, 'Open', 0.15, 'KES', 'Nairobi', 26, 'Base', ?, 'HQ-BIANCA')`
  ).run(
    'Same percentage for all riders',
    'Company chooses weekly or monthly',
    'Company cloud with on-premises backup',
    'Deduct from rider earnings and settle with company',
    JSON.stringify(defaultScenarios)
  );

  // 2. Coura HQ Staff
  const insertHqUser = db.prepare(
    `INSERT INTO users (username, email, password_hash, role, full_name, entity_id, department, job_title) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const s of COURA_HQ_STAFF) {
    insertHqUser.run(s.username, s.email, defaultPassHash, s.role, s.fullName, s.entityId, s.department, s.jobTitle);
  }
  const insertUser = db.prepare(
    `INSERT INTO users (email, password_hash, role, full_name, entity_id, department, job_title) VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  // 3. Riders + KYC Documents
  const insertRider = db.prepare(
    `INSERT INTO riders (
      rider_id, user_id, name, service_area, status, availability, verified, rating,
      commission_rate_override, preferred_cycle, phone_private, mpesa_phone_private,
      national_id_number, licence_number, licence_expiry, next_of_kin_name, next_of_kin_phone,
      vehicle_type, vehicle_plate, lat, lng
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertDoc = db.prepare(
    `INSERT INTO onboarding_documents (entity_type, entity_id, doc_type, file_name, mime_type, file_size_bytes, data_url, verification_status, verified_by, verified_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const r of COURA_RIDERS) {
    const uRes = insertUser.run(r.email, defaultPassHash, 'RIDER', r.name, r.riderId, 'Fleet Operations', 'Coura Rider');
    insertRider.run(
      r.riderId,
      Number(uRes.lastInsertRowid),
      r.name,
      r.serviceArea,
      r.status,
      r.availability,
      r.verified,
      r.rating,
      r.override,
      r.cycle,
      r.phone,
      r.phone,
      r.nationalId,
      r.licence,
      r.licenceExpiry,
      r.kinName,
      r.kinPhone,
      r.vehicleType,
      r.vehiclePlate,
      r.lat,
      r.lng
    );

    const dlSvg = makeSampleDocSvg('NTSA DRIVING LICENCE', `Licence No: ${r.licence}`, [
      `Holder Name: ${r.name}`,
      `National ID: ${r.nationalId}`,
      `Vehicle Class: A2 (${r.vehicleType}) - Plate ${r.vehiclePlate}`,
      `Valid Until: ${r.licenceExpiry}`,
    ]);
    const idSvg = makeSampleDocSvg('KENYA NATIONAL IDENTITY CARD', `ID Number: ${r.nationalId}`, [
      `Full Legal Name: ${r.name}`,
      `Operating Zone: ${r.serviceArea}`,
      `Next of Kin: ${r.kinName} (${r.kinPhone})`,
    ]);
    const docStatus = r.status === 'Approved' ? 'Verified' : 'Pending';
    const vBy = r.status === 'Approved' ? 'HQ-BIANCA' : null;
    const vAt = r.status === 'Approved' ? '2026-11-15 10:00:00' : null;
    insertDoc.run('RIDER', r.riderId, 'Driving Licence', `${r.riderId}_driving_licence.svg`, 'image/svg+xml', dlSvg.length, dlSvg, docStatus, vBy, vAt);
    insertDoc.run('RIDER', r.riderId, 'National ID', `${r.riderId}_national_id.svg`, 'image/svg+xml', idSvg.length, idSvg, docStatus, vBy, vAt);
  }

  // 4. Businesses + Saved Addresses + Business Registration Certificates
  const insertBiz = db.prepare(
    `INSERT INTO businesses (
      business_id, user_id, name, category, area, status, commission_rate_override,
      contact_person, phone_private, business_reg_no, kra_pin, estimated_weekly_orders,
      default_pickup_address, default_lat, default_lng
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertAddr = db.prepare(
    `INSERT INTO business_saved_addresses (business_id, label, area, address, lat, lng, contact_name)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  const bizMap = new Map(COURA_BUSINESSES.map((b) => [b.businessId, b]));
  const riderMap = new Map(COURA_RIDERS.map((r) => [r.riderId, r]));

  for (const b of COURA_BUSINESSES) {
    const uRes = insertUser.run(b.email, defaultPassHash, 'BUSINESS', b.name, b.businessId, 'Business Partner', 'Partner Account');
    insertBiz.run(
      b.businessId,
      Number(uRes.lastInsertRowid),
      b.name,
      b.category,
      b.area,
      b.status,
      b.override,
      b.contactPerson,
      b.phone,
      b.regNo,
      b.kraPin,
      b.estWeekly,
      b.address,
      b.lat,
      b.lng
    );
    insertAddr.run(b.businessId, 'Primary Dispatch Store', b.area, b.address, b.lat, b.lng, b.contactPerson);

    const certSvg = makeSampleDocSvg('CERTIFICATE OF BUSINESS REGISTRATION', `Registration No: ${b.regNo}`, [
      `Business Name: ${b.name}`,
      `Sector / Category: ${b.category}`,
      `Director / Contact: ${b.contactPerson}`,
      `KRA PIN: ${b.kraPin} - Location: ${b.area}`,
    ]);
    const kraSvg = makeSampleDocSvg('KRA PIN CERTIFICATE', `PIN: ${b.kraPin}`, [
      `Taxpayer Name: ${b.name}`,
      `Primary Address: ${b.address}`,
      `Status: Active & Compliant`,
    ]);
    const docStatus = b.status === 'Approved' ? 'Verified' : 'Pending';
    const vBy = b.status === 'Approved' ? 'HQ-PATRICIA' : null;
    const vAt = b.status === 'Approved' ? '2026-11-15 11:00:00' : null;
    insertDoc.run('BUSINESS', b.businessId, 'Business Registration Certificate', `${b.businessId}_reg_certificate.svg`, 'image/svg+xml', certSvg.length, certSvg, docStatus, vBy, vAt);
    insertDoc.run('BUSINESS', b.businessId, 'KRA PIN Certificate', `${b.businessId}_kra_pin.svg`, 'image/svg+xml', kraSvg.length, kraSvg, docStatus, vBy, vAt);
  }

  // 5. Settlement Periods
  const periods: Array<[string, 'Weekly' | 'Monthly']> = [
    ['2026-W47', 'Weekly'],
    ['2026-W48', 'Weekly'],
    ['2026-W49', 'Weekly'],
    ['2026-11', 'Monthly'],
    ['2026-12', 'Monthly'],
  ];
  const insertPeriod = db.prepare(`INSERT OR IGNORE INTO settlement_periods (period_code, period_type, status) VALUES (?, ?, 'Pending')`);
  for (const [code, type] of periods) {
    insertPeriod.run(code, type);
  }

  // 6. Lean 12 Deliveries
  const insertDelivery = db.prepare(
    `INSERT INTO deliveries (
      delivery_id, delivery_date, created_at, business_id, rider_id, allocation_mode, status,
      pickup_area, pickup_address, pickup_lat, pickup_lng,
      dropoff_area, dropoff_address, dropoff_lat, dropoff_lng,
      distance_km, pricing_summary,
      package_description, package_weight_kg, recipient_name, recipient_phone_masked, pod_pin,
      rider_earnings, eligible_earnings, commission_rate_snapshot, company_commission, rider_net,
      iso_week, month_key, settlement_period,
      pickup_confirmed_at, delivered_at, pod_recipient_signed_by, pod_notes, exception_reason,
      payment_mode, payment_status, business_payment_confirmed, business_payment_confirmed_at,
      business_payment_ref, rider_payment_confirmed, rider_payment_confirmed_at, commission_remitted
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertWalletTx = db.prepare(
    `INSERT INTO rider_wallet_transactions (rider_id, tx_type, delivery_id, amount_kes, mpesa_phone, mpesa_reference, status, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'Completed', ?, ?)`
  );
  const insertOffer = db.prepare(
    `INSERT INTO delivery_offers (delivery_id, rider_id, offered_by_role, offered_by_id, offer_type, status, response_time_seconds, created_at, responded_at)
     VALUES (?, ?, ?, ?, ?, 'Accepted', ?, ?, ?)`
  );

  const RIDER_BASE_RESPONSE_SEC: Record<string, number> = {
    'RID-001': 66,
    'RID-002': 52,
    'RID-003': 108,
    'RID-004': 84,
  };

  COURA_DELIVERIES.forEach((row, idx) => {
    const [dateStr, delId, bizId, riderId, allocMode, status, earnings] = row;
    const biz = bizMap.get(bizId)!;
    const rider = riderId ? riderMap.get(riderId) : undefined;
    const dropArea = DROPOFF_POOL[(idx + 2) % DROPOFF_POOL.length];
    const dropGeo = NAIROBI_AREAS[dropArea];
    const pkgList = PACKAGES[bizId] || ['Standard Business Parcel'];
    const pkgDesc = pkgList[idx % pkgList.length];

    const fin = calculateDeliveryFinancials({
      status,
      riderEarnings: earnings,
      deliveryDate: dateStr,
      riderOverride: rider?.override,
      businessOverride: biz.override,
      riderPreferredCycle: rider?.cycle,
    });
    ensureSettlementPeriodExists(fin.settlementPeriod);

    const createdAt = `${dateStr} 09:${String(10 + idx * 3).padStart(2, '0')}:00`;
    const pickupAt = ['Order Picked', 'In Transit', 'Delivered', 'Failed'].includes(status) ? `${dateStr} 09:32:00` : null;
    const deliveredAt = status === 'Delivered' ? `${dateStr} 10:18:00` : null;
    const podSigned = status === 'Delivered' ? `Confirmed at ${dropArea}` : null;
    const podNotes = status === 'Delivered' ? 'Delivered safely and archived on Coura Deliveries' : null;
    const exceptionReason =
      status === 'Failed'
        ? 'Dropoff location closed during delivery window'
        : status === 'Cancelled'
          ? 'Business cancelled request prior to pickup'
          : null;

    const seededDistKm = Math.max(2.0, Math.round(haversineDistanceKm(biz.lat, biz.lng, dropGeo.lat, dropGeo.lng) * 1.25 * 10) / 10);
    const isDelivered = status === 'Delivered';
    const paymentMode = idx % 3 === 2 ? 'DIRECT_SEPARATE' : 'ON_APP_WALLET';
    const payStatus = isDelivered ? 'Paid & Confirmed' : 'Unpaid';
    const payRef = isDelivered ? `MPESA-${delId.replace('-', '')}` : null;
    insertDelivery.run(
      delId,
      dateStr,
      createdAt,
      bizId,
      riderId,
      allocMode,
      status,
      biz.area,
      biz.address,
      biz.lat,
      biz.lng,
      dropArea,
      dropGeo.sampleAddress,
      dropGeo.lat,
      dropGeo.lng,
      seededDistKm,
      `${seededDistKm} km | Coura Distance Pricing`,
      pkgDesc,
      1.5 + (idx % 3) * 0.5,
      'Business Dropoff',
      'Business-to-Rider Only',
      '0000',
      earnings,
      fin.eligibleEarnings,
      fin.commissionRate,
      fin.companyCommission,
      fin.riderNet,
      fin.isoWeek,
      fin.monthKey,
      fin.settlementPeriod,
      pickupAt,
      deliveredAt,
      podSigned,
      podNotes,
      exceptionReason,
      paymentMode,
      payStatus,
      isDelivered ? 1 : 0,
      deliveredAt,
      payRef,
      isDelivered ? 1 : 0,
      deliveredAt,
      isDelivered && paymentMode === 'ON_APP_WALLET' ? 1 : 0
    );

    if (isDelivered && riderId && paymentMode === 'ON_APP_WALLET') {
      insertWalletTx.run(
        riderId,
        'EARNING_CREDIT',
        delId,
        fin.riderNet,
        rider?.phone || null,
        payRef,
        `Net payout credited upon confirmed delivery ${delId}`,
        deliveredAt || createdAt
      );
    }

    if (riderId) {
      const respSec = Math.max(28, (RIDER_BASE_RESPONSE_SEC[riderId] || 95) + ((idx * 13) % 24) - 8);
      insertOffer.run(
        delId,
        riderId,
        allocMode === 'Admin-assigned' ? 'ADMIN' : 'BUSINESS',
        allocMode === 'Admin-assigned' ? 'HQ-BIANCA' : bizId,
        allocMode,
        respSec,
        createdAt,
        createdAt
      );
    }
  });

  // 7. Live Chat (DEL-0012 In Transit) & Archived Read-Only Chat (DEL-0001 Delivered)
  db.prepare(
    `INSERT INTO masked_messages (delivery_id, sender_role, sender_id, sender_alias, body, created_at)
     VALUES
     ('DEL-0012', 'BUSINESS', 'BUS-003', 'Savannah Roasters (Relay #BUS-003)', 'Hi Samuel, the espresso parcel is sealed and ready.', '2026-12-03 09:20:00'),
     ('DEL-0012', 'RIDER', 'RID-001', 'Samuel K. (RID-001)', 'Picked up and secured in my Coura box. In transit along Waiyaki Way now!', '2026-12-03 09:28:00'),
     ('DEL-0001', 'BUSINESS', 'BUS-003', 'Savannah Roasters (Relay #BUS-003)', 'Please keep the pastry box level during transit.', '2026-11-18 09:14:00'),
     ('DEL-0001', 'RIDER', 'RID-002', 'Grace W. (RID-002)', 'Delivered safely! Marking order as Delivered now.', '2026-11-18 10:15:00')`
  ).run();

  // 8. Notifications
  db.prepare(
    `INSERT INTO notifications (target_role, target_entity_id, event_type, title, message, delivery_id)
     VALUES
     ('ADMIN', 'HQ-BIANCA', 'KYC_PENDING', 'Onboarding Review Queue: 2 Applications', 'Jane Doe Essentials (BUS-004) and John Doe (RID-005) uploaded documents for review.', NULL),
     ('BUSINESS', 'BUS-003', 'IN_TRANSIT', 'Delivery DEL-0012 In Transit', 'Samuel K. (RID-001) is en route to dropoff.', 'DEL-0012'),
     ('RIDER', 'RID-002', 'ASSIGNED', 'Order Assigned: DEL-0011 Ready for Pickup', 'Pickup at Glow by Bee (Kilimani). Gross KES 280.', 'DEL-0011')`
  ).run();

  // 9. Audit Trail
  const insertAudit = db.prepare(
    `INSERT INTO audit_logs (timestamp, actor_role, actor_id, actor_name, action, entity_type, entity_id, details_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertAudit.run('2026-11-15 08:00:00', 'ADMIN', 'HQ-BIANCA', 'Bianca', 'SYSTEM_INITIALIZED', 'SystemConfig', 'CONFIG-1', JSON.stringify({ brand: 'Coura Deliveries', launchCity: 'Nairobi' }));
  insertAudit.run('2026-11-15 10:00:00', 'ADMIN', 'HQ-BIANCA', 'Bianca', 'RIDER_APPROVED', 'Rider', 'RID-001', JSON.stringify({ name: 'Samuel K.', docsVerified: 2 }));
  insertAudit.run('2026-11-15 11:00:00', 'STAFF_PATRICIA', 'HQ-PATRICIA', 'Patricia', 'BUSINESS_APPROVED', 'Business', 'BUS-001', JSON.stringify({ name: 'Glow by Bee', docsVerified: 2 }));

  // 10. Social Media Posts (Lean 3 posts)
  const insSocial = db.prepare(
    `INSERT INTO social_media_posts (platform, campaign_name, caption, status, scheduled_date, reach, engagements, clicks, owner_name)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insSocial.run('Instagram', 'Coura Purple & Orange Fleet Launch', 'Fast same-day Nairobi business deliveries with 5-star verified Coura riders.', 'Published', '2026-11-20', 14200, 1240, 386, 'Patricia');
  insSocial.run('TikTok', 'Behind the Helmet: 5-Star Coura Riders', 'How Samuel K. delivers Glow by Bee skincare orders across Kilimani and Westlands.', 'Published', '2026-11-25', 24800, 2940, 540, 'Patricia');
  insSocial.run('Instagram', 'Partner Spotlight: Glow by Bee & Naicomm', 'Why registered Nairobi merchants trust Coura Deliveries every day.', 'Scheduled', '2026-12-06', 0, 0, 0, 'Patricia');

  // 11. SEO, Marketing & Research (Lean 4 items)
  const insMkt = db.prepare(
    `INSERT INTO marketing_seo_items (item_type, title, channel_or_zone, status, metric_label, metric_value, budget_kes, notes, owner_name)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insMkt.run('SEO Keyword', 'same day business courier nairobi', 'Google Search KE', 'Active', 'Search Rank', '#3 (+4 places)', 15000, 'Driving direct SME signups from Kilimani & CBD', 'Branham');
  insMkt.run('Marketing Campaign', 'Nairobi SME Verified Onboarding Push', 'Instagram + Google Ads', 'Active', 'Active Partners', '3 Approved / 1 Pending', 30000, 'Joint acquisition push with Patricia', 'Branham');
  insMkt.run('Market Research', 'Kilimani & Westlands Peak Dispatch Study', 'Nairobi - Kilimani', 'Completed', 'Peak Window', '10:00 AM - 2:30 PM', 8000, 'Highest click density in Kilimani; expand rider count +2', 'Branham');
  insMkt.run('Expansion Brief', 'Upper Hill Corporate Courier Expansion', 'Nairobi - Upper Hill', 'Planned', 'Est. Commission', 'KES 120,000 / mo', 45000, 'Target corporate offices along Hospital Rd & Upper Hill', 'Branham');

  ensureInsightsSeeded();
}

export function ensureInsightsSeeded(): void {
  const db = getDb();
  const engCount = (db.prepare('SELECT COUNT(*) as cnt FROM engagement_events').get() as { cnt: number }).cnt;
  if (engCount === 0) {
    const ins = db.prepare(
      `INSERT INTO engagement_events (event_type, business_id, rider_id, area, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    const areaClicks: Array<[string, number, string]> = [
      ['Nairobi - Kilimani', 18, 'BUS-001'],
      ['Nairobi - CBD', 15, 'BUS-002'],
      ['Nairobi - Westlands', 13, 'BUS-003'],
      ['Nairobi - Eastlands', 7, 'BUS-002'],
      ['Nairobi - Karen', 6, 'BUS-001'],
      ['Nairobi - Upper Hill', 5, 'BUS-002'],
    ];
    for (const [area, count, bizId] of areaClicks) {
      for (let i = 0; i < count; i++) {
        ins.run('AREA_CLICK', bizId, null, area, JSON.stringify({ source: 'RiderDirectory' }), '2026-11-26 10:15:00');
      }
    }
    const riderClicks: Array<[string, number, string, string]> = [
      ['RID-002', 14, 'Nairobi - Kilimani', 'BUS-001'],
      ['RID-001', 12, 'Nairobi - Westlands', 'BUS-003'],
      ['RID-004', 9, 'Nairobi - Eastlands', 'BUS-002'],
      ['RID-003', 8, 'Nairobi - CBD', 'BUS-002'],
    ];
    for (const [riderId, count, area, bizId] of riderClicks) {
      for (let i = 0; i < count; i++) {
        ins.run(i % 3 === 0 ? 'OFFER_CLICK' : 'RIDER_PROFILE_CLICK', bizId, riderId, area, JSON.stringify({ source: 'RiderDirectory' }), '2026-11-26 11:30:00');
      }
    }
  }
}

if (require.main === module) {
  seedDatabase(true);
  console.log('Seeded lean Coura Deliveries database with sample onboarding certificates & licences.');
}
