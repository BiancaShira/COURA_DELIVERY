import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database';
import { requireAuth, requireRole, HQ_ROLES } from '../services/auth';
import { recordAudit } from '../services/audit';
import { calculateDeliveryFinancials, ensureSettlementPeriodExists } from '../services/commission';
import {
  findBestAvailableRider,
  generateNextDeliveryId,
  hasActiveConflictingDelivery,
} from '../services/dispatch';
import {
  calculateDistancePrice,
  getDistancePricingConfig,
  NAIROBI_CBD_CENTER,
  resolveLocalPlace,
  searchKenyaLocations,
} from '../services/pricing';
import { emitNotification, broadcastEvent } from '../services/notifications';
import { maskPhoneNumber } from '../services/mpesa';
import { buildDeliveryReceiptHtml, buildStatementCsv } from '../services/receipts';
import { NAIROBI_AREAS } from '../db/seed';

const router = Router();
router.use(requireAuth);

function sanitizeDeliveryForRole(row: Record<string, unknown>, role: string) {
  if (HQ_ROLES.includes(role as any)) return row;
  if (role === 'BUSINESS') {
    const canSeeLiveGps = ['Order Assigned', 'Order Picked', 'In Transit', 'Assigned', 'In transit'].includes(String(row.status));
    return {
      ...row,
      rider_lat: canSeeLiveGps ? row.rider_lat : null,
      rider_lng: canSeeLiveGps ? row.rider_lng : null,
      commission_rate_snapshot: undefined,
      company_commission: undefined,
      rider_net: undefined,
    };
  }
  return row;
}

function resolveCoords(
  latInput: unknown,
  lngInput: unknown,
  areaText: string,
  addressText: string,
  fallback = NAIROBI_CBD_CENTER
): { lat: number; lng: number } {
  const lat = Number(latInput);
  const lng = Number(lngInput);
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) {
    return { lat, lng };
  }
  const fromSeed = NAIROBI_AREAS[areaText];
  if (fromSeed) return { lat: fromSeed.lat, lng: fromSeed.lng };
  const matchedArea = resolveLocalPlace(areaText);
  if (matchedArea) return { lat: matchedArea.lat, lng: matchedArea.lng };
  const matchedFull = resolveLocalPlace(`${areaText} ${addressText}`);
  if (matchedFull) return { lat: matchedFull.lat, lng: matchedFull.lng };
  return fallback;
}

router.get('/pricing-model', (_req, res) => {
  res.json(getDistancePricingConfig());
});

router.get('/geocode', async (req, res) => {
  const q = String(req.query.q || '');
  const scope = String(req.query.scope || 'anywhere') === 'nairobi' ? 'nairobi' : 'anywhere';
  const results = await searchKenyaLocations(q, scope);
  res.json({ results });
});

router.get('/estimate', (req, res) => {
  const pickupArea = String(req.query.pickupArea || req.query.pickupLocation || 'Nairobi CBD');
  const dropoffArea = String(req.query.dropoffArea || req.query.dropoffLocation || 'Westlands, Nairobi');
  const weightKg = Number(req.query.weightKg || 1.5);
  const distanceKmOverride = req.query.distanceKm ? Number(req.query.distanceKm) : undefined;
  const p = resolveCoords(req.query.pickupLat, req.query.pickupLng, pickupArea, String(req.query.pickupAddress || ''));
  const d = resolveCoords(req.query.dropoffLat, req.query.dropoffLng, dropoffArea, String(req.query.dropoffAddress || ''));
  const quote = calculateDistancePrice({
    pickupLat: p.lat,
    pickupLng: p.lng,
    dropoffLat: d.lat,
    dropoffLng: d.lng,
    weightKg,
    distanceKmOverride,
  });
  res.json({ pickupArea, dropoffArea, pickupCoords: p, dropoffCoords: d, ...quote });
});

router.post('/quote', (req, res) => {
  const pickupArea = String(req.body?.pickupArea || req.body?.pickupLocation || 'Nairobi CBD');
  const dropoffArea = String(req.body?.dropoffArea || req.body?.dropoffLocation || '');
  const weightKg = Number(req.body?.weightKg || 1.5);
  const distanceKmOverride = req.body?.distanceKm ? Number(req.body.distanceKm) : undefined;
  const p = resolveCoords(req.body?.pickupLat, req.body?.pickupLng, pickupArea, String(req.body?.pickupAddress || ''));
  const d = resolveCoords(req.body?.dropoffLat, req.body?.dropoffLng, dropoffArea, String(req.body?.dropoffAddress || ''));
  const quote = calculateDistancePrice({
    pickupLat: p.lat,
    pickupLng: p.lng,
    dropoffLat: d.lat,
    dropoffLng: d.lng,
    weightKg,
    distanceKmOverride,
  });
  res.json({ pickupCoords: p, dropoffCoords: d, ...quote });
});

router.get('/', (req, res) => {
  const db = getDb();
  const user = req.user!;
  const { status, riderId, businessId, allocationMode, period, dateFrom, dateTo, search } = req.query;

  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (user.role === 'BUSINESS') {
    clauses.push('d.business_id = ?');
    params.push(user.entityId);
  } else if (user.role === 'RIDER') {
    clauses.push('d.rider_id = ?');
    params.push(user.entityId);
  }

  if (status && typeof status === 'string' && status !== 'ALL') {
    clauses.push('d.status = ?');
    params.push(status);
  }
  if (riderId && typeof riderId === 'string' && riderId !== 'ALL' && user.role !== 'RIDER') {
    clauses.push('d.rider_id = ?');
    params.push(riderId);
  }
  if (businessId && typeof businessId === 'string' && businessId !== 'ALL' && HQ_ROLES.includes(user.role)) {
    clauses.push('d.business_id = ?');
    params.push(businessId);
  }
  if (allocationMode && typeof allocationMode === 'string' && allocationMode !== 'ALL') {
    clauses.push('d.allocation_mode = ?');
    params.push(allocationMode);
  }
  if (period && typeof period === 'string' && period !== 'ALL') {
    clauses.push('d.settlement_period = ?');
    params.push(period);
  }
  if (dateFrom && typeof dateFrom === 'string') {
    clauses.push('d.delivery_date >= ?');
    params.push(dateFrom);
  }
  if (dateTo && typeof dateTo === 'string') {
    clauses.push('d.delivery_date <= ?');
    params.push(dateTo);
  }
  if (search && typeof search === 'string' && search.trim()) {
    clauses.push('(d.delivery_id LIKE ? OR b.name LIKE ? OR r.name LIKE ? OR d.pickup_area LIKE ? OR d.dropoff_area LIKE ? OR d.recipient_name LIKE ?)');
    const q = `%${search.trim()}%`;
    params.push(q, q, q, q, q, q);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db.prepare(`
    SELECT d.*,
      b.name as business_name, b.area as business_area,
      r.name as rider_name, r.service_area as rider_service_area,
      r.availability as rider_availability, r.rating as rider_rating,
      r.vehicle_type as rider_vehicle_type, r.vehicle_plate as rider_vehicle_plate,
      r.lat as rider_lat, r.lng as rider_lng
    FROM deliveries d
    JOIN businesses b ON b.business_id = d.business_id
    LEFT JOIN riders r ON r.rider_id = d.rider_id
    ${where}
    ORDER BY d.delivery_date DESC, d.delivery_id DESC
  `).all(...params) as Array<Record<string, unknown>>;

  res.json({ deliveries: rows.map((row) => sanitizeDeliveryForRole(row, user.role)) });
});

router.get('/:id', (req, res) => {
  const db = getDb();
  const user = req.user!;
  const deliveryId = String(req.params.id);
  const row = db.prepare(`
    SELECT d.*,
      b.name as business_name, b.area as business_area,
      r.name as rider_name, r.service_area as rider_service_area,
      r.availability as rider_availability, r.rating as rider_rating,
      r.vehicle_type as rider_vehicle_type, r.vehicle_plate as rider_vehicle_plate,
      r.lat as rider_lat, r.lng as rider_lng
    FROM deliveries d
    JOIN businesses b ON b.business_id = d.business_id
    LEFT JOIN riders r ON r.rider_id = d.rider_id
    WHERE d.delivery_id = ?
  `).get(deliveryId) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Delivery not found' });
    return;
  }
  if (user.role === 'BUSINESS' && row.business_id !== user.entityId) {
    res.status(403).json({ error: 'Access denied to this delivery' });
    return;
  }
  if (user.role === 'RIDER' && row.rider_id !== user.entityId) {
    const hasOffer = db.prepare('SELECT id FROM delivery_offers WHERE delivery_id = ? AND rider_id = ?').get(deliveryId, user.entityId);
    if (!hasOffer) {
      res.status(403).json({ error: 'Access denied to this delivery' });
      return;
    }
  }

  const offers = db.prepare(`
    SELECT o.*, r.name as rider_name, r.service_area as rider_area
    FROM delivery_offers o
    JOIN riders r ON r.rider_id = o.rider_id
    WHERE o.delivery_id = ?
    ORDER BY o.id ASC
  `).all(deliveryId);

  const messages = db.prepare('SELECT * FROM masked_messages WHERE delivery_id = ? ORDER BY id ASC').all(deliveryId);
  const auditEvents = db.prepare('SELECT * FROM audit_logs WHERE entity_id = ? ORDER BY id ASC').all(deliveryId);

  res.json({
    delivery: sanitizeDeliveryForRole(row, user.role),
    offers,
    messages,
    auditEvents: user.role === 'ADMIN' ? auditEvents : auditEvents.filter((e: any) => e.entity_type === 'Delivery'),
  });
});

const createDeliverySchema = z.object({
  pickupArea: z.string().min(2),
  pickupAddress: z.string().min(3),
  pickupLat: z.number().min(-5).max(5).optional(),
  pickupLng: z.number().min(33).max(42).optional(),
  dropoffArea: z.string().min(2),
  dropoffAddress: z.string().min(3),
  dropoffLat: z.number().min(-5).max(5).optional(),
  dropoffLng: z.number().min(33).max(42).optional(),
  distanceKm: z.number().min(0.5).max(2000).optional(),
  packageDescription: z.string().min(2),
  packageWeightKg: z.number().min(0.1).max(200).default(1.5),
  recipientName: z.string().optional().default('Business Dropoff'),
  recipientPhone: z.string().optional().default(''),
  riderEarningsKes: z.number().min(50).max(500000).optional(),
  allocationMode: z.enum(['Auto-allocated', 'Business-selected']),
  preferredRiderId: z.string().optional().nullable(),
});

router.post('/', requireRole('BUSINESS'), (req, res) => {
  const parsed = createDeliverySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all delivery request fields', issues: parsed.error.issues });
    return;
  }
  const db = getDb();
  const bizId = req.user!.entityId;
  const biz = db.prepare('SELECT * FROM businesses WHERE business_id = ?').get(bizId) as
    | { business_id: string; name: string; status: string; commission_rate_override: number | null; default_lat: number; default_lng: number }
    | undefined;

  if (!biz || biz.status !== 'Approved') {
    res.status(403).json({ error: 'Your business account must be Approved by company administration before dispatching deliveries.' });
    return;
  }

  const d = parsed.data;
  const pGeo = resolveCoords(d.pickupLat, d.pickupLng, d.pickupArea, d.pickupAddress, {
    lat: biz.default_lat || NAIROBI_CBD_CENTER.lat,
    lng: biz.default_lng || NAIROBI_CBD_CENTER.lng,
  });
  const dropGeo = resolveCoords(d.dropoffLat, d.dropoffLng, d.dropoffArea, d.dropoffAddress, NAIROBI_CBD_CENTER);

  // Price is strictly decided by the App using the Admin Distance Pricing Model!
  const quote = calculateDistancePrice({
    pickupLat: pGeo.lat,
    pickupLng: pGeo.lng,
    dropoffLat: dropGeo.lat,
    dropoffLng: dropGeo.lng,
    weightKg: d.packageWeightKg,
    distanceKmOverride: d.distanceKm,
  });

  if (!quote.pickupWithinEnvirons) {
    res.status(400).json({
      error: `Business pickup point must be within Nairobi & its environs (${quote.pickupDistanceFromCbdKm} km from Nairobi CBD). Drop-off can be anywhere!`,
    });
    return;
  }

  const feeKes = quote.finalPriceKes;

  let targetRiderId: string | null = null;
  let targetRiderName: string | null = null;
  let targetRiderOverride: number | null = null;
  let targetRiderCycle: string | null = null;
  let dispatchInfo = '';

  if (d.allocationMode === 'Business-selected') {
    if (!d.preferredRiderId) {
      res.status(400).json({ error: 'Please select a preferred rider from the approved Rider Directory.' });
      return;
    }
    const rider = db.prepare('SELECT * FROM riders WHERE rider_id = ?').get(d.preferredRiderId) as
      | {
          rider_id: string;
          name: string;
          status: string;
          availability: string;
          verified: number;
          commission_rate_override: number | null;
          preferred_cycle: string;
        }
      | undefined;
    if (!rider || rider.status !== 'Approved' || !rider.verified) {
      res.status(400).json({ error: 'Booking rule violation: Only approved & verified riders can receive offers.' });
      return;
    }
    if (rider.availability !== 'Available') {
      res.status(409).json({
        error: `Rider ${rider.name} (${rider.rider_id}) is currently ${rider.availability}. Immediate requests require an online, available rider.`,
      });
      return;
    }
    if (hasActiveConflictingDelivery(rider.rider_id)) {
      res.status(409).json({
        error: `Booking rule violation: Rider ${rider.name} already has an active delivery and cannot accept conflicting deliveries.`,
      });
      return;
    }
    targetRiderId = rider.rider_id;
    targetRiderName = rider.name;
    targetRiderOverride = rider.commission_rate_override;
    targetRiderCycle = rider.preferred_cycle;
    dispatchInfo = `Preferred-rider offer sent to ${rider.name} (${rider.rider_id}). Awaiting rider acceptance.`;
  } else {
    // Automatic GPS Allocation Engine
    const best = findBestAvailableRider(pGeo.lat, pGeo.lng);
    if (!best) {
      res.status(409).json({
        error: 'No approved riders are currently Available in Nairobi. Please try again shortly or contact Admin Dispatch.',
      });
      return;
    }
    const riderRow = db.prepare('SELECT commission_rate_override, preferred_cycle FROM riders WHERE rider_id = ?').get(best.rider_id) as {
      commission_rate_override: number | null;
      preferred_cycle: string;
    };
    targetRiderId = best.rider_id;
    targetRiderName = best.name;
    targetRiderOverride = riderRow.commission_rate_override;
    targetRiderCycle = riderRow.preferred_cycle;
    dispatchInfo = `GPS auto-allocation matched nearest available rider ${best.name} (${best.rider_id}, ${best.distanceKm} km from pickup). Offer sent for acceptance.`;
  }

  const deliveryId = generateNextDeliveryId();
  const todayStr = new Date().toISOString().slice(0, 10);
  const podPin = String(1000 + Math.floor(Math.random() * 9000));
  const fin = calculateDeliveryFinancials({
    status: 'Awaiting Rider Approval',
    riderEarnings: feeKes,
    deliveryDate: todayStr,
    riderOverride: targetRiderOverride,
    businessOverride: biz.commission_rate_override,
    riderPreferredCycle: targetRiderCycle,
  });
  ensureSettlementPeriodExists(fin.settlementPeriod);

  // Note: Selecting a rider creates Awaiting Rider Approval - rider MUST approve/accept before assignment!
  db.prepare(`
    INSERT INTO deliveries (
      delivery_id, delivery_date, business_id, rider_id, allocation_mode, status,
      pickup_area, pickup_address, pickup_lat, pickup_lng,
      dropoff_area, dropoff_address, dropoff_lat, dropoff_lng,
      distance_km, pricing_summary,
      package_description, package_weight_kg, recipient_name, recipient_phone_masked, pod_pin,
      rider_earnings, eligible_earnings, commission_rate_snapshot, company_commission, rider_net,
      iso_week, month_key, settlement_period
    ) VALUES (?, ?, ?, NULL, ?, 'Awaiting Rider Approval', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 0, ?, ?, ?)
  `).run(
    deliveryId,
    todayStr,
    bizId,
    d.allocationMode,
    d.pickupArea,
    d.pickupAddress,
    pGeo.lat,
    pGeo.lng,
    d.dropoffArea,
    d.dropoffAddress,
    dropGeo.lat,
    dropGeo.lng,
    quote.distanceKm,
    quote.breakdownText,
    d.packageDescription,
    d.packageWeightKg,
    d.recipientName || 'Business Dropoff',
    d.recipientPhone ? maskPhoneNumber(d.recipientPhone) : 'Business-to-Rider Only',
    podPin,
    feeKes,
    fin.commissionRate,
    fin.isoWeek,
    fin.monthKey,
    fin.settlementPeriod
  );

  db.prepare(`
    INSERT INTO delivery_offers (delivery_id, rider_id, offered_by_role, offered_by_id, offer_type, status)
    VALUES (?, ?, 'BUSINESS', ?, ?, 'Pending')
  `).run(deliveryId, targetRiderId, bizId, d.allocationMode);

  // Record click/demand analytics for Coura HQ Insights
  db.prepare(
    `INSERT INTO engagement_events (event_type, business_id, rider_id, area, metadata_json)
     VALUES ('OFFER_CLICK', ?, ?, ?, ?)`
  ).run(bizId, targetRiderId, d.pickupArea, JSON.stringify({ allocationMode: d.allocationMode, deliveryId }));

  recordAudit({
    actorRole: 'BUSINESS',
    actorId: bizId,
    actorName: biz.name,
    action: 'DELIVERY_REQUESTED',
    entityType: 'Delivery',
    entityId: deliveryId,
    details: { allocationMode: d.allocationMode, offeredToRider: targetRiderId, pickupArea: d.pickupArea, dropoffArea: d.dropoffArea, feeKes },
    ipAddress: req.ip,
  });
  recordAudit({
    actorRole: 'BUSINESS',
    actorId: bizId,
    actorName: biz.name,
    action: 'OFFER_SENT',
    entityType: 'Delivery',
    entityId: deliveryId,
    details: { riderId: targetRiderId, riderName: targetRiderName, offerType: d.allocationMode },
    ipAddress: req.ip,
  });

  emitNotification({
    targetRole: 'RIDER',
    targetEntityId: targetRiderId,
    eventType: 'DELIVERY_OFFER',
    title: `New ${d.allocationMode} Offer: ${deliveryId}`,
    message: `${biz.name}: ${d.pickupArea} → ${d.dropoffArea}. Gross KES ${feeKes}. Accept or decline now.`,
    deliveryId,
  });

  emitNotification({
    targetRole: 'ADMIN',
    targetEntityId: 'ADM-001',
    eventType: 'DELIVERY_REQUESTED',
    title: `New Delivery Request ${deliveryId}`,
    message: `${biz.name} requested ${d.allocationMode} delivery (${d.pickupArea} → ${d.dropoffArea}); offer sent to ${targetRiderName}.`,
    deliveryId,
  });

  broadcastEvent('delivery:updated', { deliveryId, status: 'Pending Offer' });

  const created = db.prepare('SELECT * FROM deliveries WHERE delivery_id = ?').get(deliveryId) as Record<string, unknown>;
  res.status(201).json({
    delivery: sanitizeDeliveryForRole(created, 'BUSINESS'),
    offeredTo: { riderId: targetRiderId, riderName: targetRiderName },
    quote,
    message: dispatchInfo,
  });
});

// Rider Accepts or Declines an Offer
router.post('/:id/respond', requireRole('RIDER'), (req, res) => {
  const schema = z.object({
    decision: z.enum(['Accept', 'Decline']),
    reason: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Decision must be Accept or Decline' });
    return;
  }
  const db = getDb();
  const deliveryId = String(req.params.id);
  const riderId = req.user!.entityId;

  const offer = db.prepare(
    `SELECT * FROM delivery_offers WHERE delivery_id = ? AND rider_id = ? AND status = 'Pending' ORDER BY id DESC LIMIT 1`
  ).get(deliveryId, riderId) as { id: number; offer_type: string; created_at: string } | undefined;

  if (!offer) {
    res.status(404).json({ error: 'No pending delivery offer found for you on this delivery.' });
    return;
  }

  const createdMs = Date.parse(offer.created_at.replace(' ', 'T') + 'Z');
  const responseTimeSec = Number.isFinite(createdMs)
    ? Math.max(5, Math.min(3600, Math.round((Date.now() - createdMs) / 1000)))
    : 45;

  const delivery = db.prepare('SELECT * FROM deliveries WHERE delivery_id = ?').get(deliveryId) as Record<string, unknown> | undefined;
  if (!delivery || !['Awaiting Rider Approval', 'Pending Offer'].includes(String(delivery.status))) {
    res.status(409).json({ error: 'This delivery is no longer awaiting rider approval.' });
    return;
  }

  if (parsed.data.decision === 'Accept') {
    if (hasActiveConflictingDelivery(riderId, deliveryId)) {
      res.status(409).json({ error: 'Booking rule violation: You already have an active delivery and cannot accept conflicting deliveries.' });
      return;
    }
    const rider = db.prepare('SELECT commission_rate_override, preferred_cycle FROM riders WHERE rider_id = ?').get(riderId) as {
      commission_rate_override: number | null;
      preferred_cycle: string;
    };
    const biz = db.prepare('SELECT commission_rate_override FROM businesses WHERE business_id = ?').get(String(delivery.business_id)) as {
      commission_rate_override: number | null;
    };
    const fin = calculateDeliveryFinancials({
      status: 'Order Assigned',
      riderEarnings: Number(delivery.rider_earnings),
      deliveryDate: String(delivery.delivery_date),
      riderOverride: rider.commission_rate_override,
      businessOverride: biz.commission_rate_override,
      riderPreferredCycle: rider.preferred_cycle,
    });

    db.prepare(`UPDATE delivery_offers SET status = 'Accepted', response_time_seconds = ?, responded_at = datetime('now') WHERE id = ?`).run(
      responseTimeSec,
      offer.id
    );
    db.prepare(
      `UPDATE deliveries SET rider_id = ?, status = 'Order Assigned', commission_rate_snapshot = ?, settlement_period = ?, updated_at = datetime('now') WHERE delivery_id = ?`
    ).run(riderId, fin.commissionRate, fin.settlementPeriod, deliveryId);
    db.prepare(`UPDATE riders SET availability = 'Busy' WHERE rider_id = ?`).run(riderId);

    recordAudit({
      actorRole: 'RIDER',
      actorId: riderId,
      actorName: req.user!.fullName,
      action: 'OFFER_ACCEPTED',
      entityType: 'Delivery',
      entityId: deliveryId,
      details: { riderId, offerType: offer.offer_type },
      ipAddress: req.ip,
    });

    emitNotification({
      targetRole: 'BUSINESS',
      targetEntityId: String(delivery.business_id),
      eventType: 'OFFER_ACCEPTED',
      title: `Rider Assigned to ${deliveryId}`,
      message: `${req.user!.fullName} (${riderId}) accepted your delivery offer and is heading to pickup.`,
      deliveryId,
    });
    emitNotification({
      targetRole: 'ADMIN',
      targetEntityId: 'ADM-001',
      eventType: 'OFFER_ACCEPTED',
      title: `Delivery ${deliveryId} Assigned`,
      message: `${req.user!.fullName} (${riderId}) accepted offer for ${deliveryId}.`,
      deliveryId,
    });
  } else {
    const reason = parsed.data.reason || 'Rider unavailable for this route';
    db.prepare(
      `UPDATE delivery_offers SET status = 'Declined', decline_reason = ?, response_time_seconds = ?, responded_at = datetime('now') WHERE id = ?`
    ).run(reason, responseTimeSec, offer.id);
    db.prepare(`UPDATE deliveries SET status = 'Offer Declined', updated_at = datetime('now') WHERE delivery_id = ?`).run(deliveryId);

    recordAudit({
      actorRole: 'RIDER',
      actorId: riderId,
      actorName: req.user!.fullName,
      action: 'OFFER_DECLINED',
      entityType: 'Delivery',
      entityId: deliveryId,
      details: { riderId, reason },
      ipAddress: req.ip,
    });

    emitNotification({
      targetRole: 'BUSINESS',
      targetEntityId: String(delivery.business_id),
      eventType: 'OFFER_DECLINED',
      title: `Offer Declined for ${deliveryId}`,
      message: `${req.user!.fullName} declined (${reason}). You can select another rider or use Automatic GPS Allocation fallback.`,
      deliveryId,
    });
  }

  broadcastEvent('delivery:updated', { deliveryId });
  res.json({ delivery: db.prepare('SELECT * FROM deliveries WHERE delivery_id = ?').get(deliveryId) });
});

// Fallback after Offer Declined: Business picks another rider OR triggers automatic GPS allocation
router.post('/:id/fallback', requireRole('BUSINESS'), (req, res) => {
  const schema = z.object({
    mode: z.enum(['Auto-allocated', 'Business-selected']),
    preferredRiderId: z.string().optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid fallback request' });
    return;
  }
  const db = getDb();
  const deliveryId = String(req.params.id);
  const delivery = db.prepare('SELECT * FROM deliveries WHERE delivery_id = ? AND business_id = ?').get(deliveryId, req.user!.entityId) as
    | Record<string, unknown>
    | undefined;
  if (!delivery) {
    res.status(404).json({ error: 'Delivery not found' });
    return;
  }
  if (!['Offer Declined', 'Pending Offer', 'Awaiting Rider Approval'].includes(String(delivery.status))) {
    res.status(409).json({ error: 'Fallback is only available for deliveries awaiting approval or declined.' });
    return;
  }

  const declinedRiders = (
    db.prepare(`SELECT rider_id FROM delivery_offers WHERE delivery_id = ? AND status = 'Declined'`).all(deliveryId) as Array<{
      rider_id: string;
    }>
  ).map((r) => r.rider_id);

  let nextRiderId: string;
  let nextRiderName: string;

  if (parsed.data.mode === 'Business-selected') {
    if (!parsed.data.preferredRiderId) {
      res.status(400).json({ error: 'Select a rider from the directory' });
      return;
    }
    const r = db.prepare('SELECT * FROM riders WHERE rider_id = ? AND status = ? AND verified = 1').get(parsed.data.preferredRiderId, 'Approved') as
      | { rider_id: string; name: string; availability: string }
      | undefined;
    if (!r || r.availability !== 'Available' || hasActiveConflictingDelivery(r.rider_id)) {
      res.status(409).json({ error: 'Selected rider is not currently available for an immediate offer.' });
      return;
    }
    nextRiderId = r.rider_id;
    nextRiderName = r.name;
  } else {
    const best = findBestAvailableRider(Number(delivery.pickup_lat), Number(delivery.pickup_lng), declinedRiders);
    if (!best) {
      res.status(409).json({ error: 'No other available riders found right now. Admin dispatch can manually assign.' });
      return;
    }
    nextRiderId = best.rider_id;
    nextRiderName = best.name;
  }

  db.prepare(`UPDATE delivery_offers SET status = 'Superseded' WHERE delivery_id = ? AND status = 'Pending'`).run(deliveryId);
  db.prepare(
    `INSERT INTO delivery_offers (delivery_id, rider_id, offered_by_role, offered_by_id, offer_type, status)
     VALUES (?, ?, 'BUSINESS', ?, ?, 'Pending')`
  ).run(deliveryId, nextRiderId, req.user!.entityId, parsed.data.mode);
  db.prepare(`UPDATE deliveries SET allocation_mode = ?, status = 'Awaiting Rider Approval', updated_at = datetime('now') WHERE delivery_id = ?`).run(
    parsed.data.mode,
    deliveryId
  );

  recordAudit({
    actorRole: 'BUSINESS',
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'FALLBACK_OFFER_SENT',
    entityType: 'Delivery',
    entityId: deliveryId,
    details: { mode: parsed.data.mode, nextRiderId, nextRiderName },
    ipAddress: req.ip,
  });

  emitNotification({
    targetRole: 'RIDER',
    targetEntityId: nextRiderId,
    eventType: 'DELIVERY_OFFER',
    title: `Fallback Delivery Offer: ${deliveryId}`,
    message: `${req.user!.fullName}: ${delivery.pickup_area} → ${delivery.dropoff_area}. Gross KES ${delivery.rider_earnings}.`,
    deliveryId,
  });

  broadcastEvent('delivery:updated', { deliveryId });
  res.json({ message: `Offer sent to ${nextRiderName} (${nextRiderId}) via ${parsed.data.mode}.` });
});

// Admin Manual Assignment or Reassignment (R05, R20)
router.post('/:id/assign', requireRole('ADMIN'), (req, res) => {
  const schema = z.object({
    riderId: z.string().min(3),
    reason: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Rider ID is required' });
    return;
  }
  const db = getDb();
  const deliveryId = String(req.params.id);
  const delivery = db.prepare('SELECT * FROM deliveries WHERE delivery_id = ?').get(deliveryId) as Record<string, unknown> | undefined;
  if (!delivery) {
    res.status(404).json({ error: 'Delivery not found' });
    return;
  }
  if (['Completed', 'Cancelled'].includes(String(delivery.status))) {
    res.status(409).json({ error: 'Cannot reassign a completed or cancelled delivery.' });
    return;
  }

  const rider = db.prepare('SELECT * FROM riders WHERE rider_id = ? AND status = ?').get(parsed.data.riderId, 'Approved') as
    | { rider_id: string; name: string; commission_rate_override: number | null; preferred_cycle: string }
    | undefined;
  if (!rider) {
    res.status(400).json({ error: 'Rider must be Approved before assignment.' });
    return;
  }

  const prevRiderId = delivery.rider_id as string | null;
  if (prevRiderId && prevRiderId !== rider.rider_id && !hasActiveConflictingDelivery(prevRiderId, deliveryId)) {
    db.prepare(`UPDATE riders SET availability = 'Available' WHERE rider_id = ? AND availability = 'Busy'`).run(prevRiderId);
  }

  const biz = db.prepare('SELECT commission_rate_override FROM businesses WHERE business_id = ?').get(String(delivery.business_id)) as {
    commission_rate_override: number | null;
  };
  const fin = calculateDeliveryFinancials({
    status: 'Assigned',
    riderEarnings: Number(delivery.rider_earnings),
    deliveryDate: String(delivery.delivery_date),
    riderOverride: rider.commission_rate_override,
    businessOverride: biz.commission_rate_override,
    riderPreferredCycle: rider.preferred_cycle,
  });

  db.prepare(`UPDATE delivery_offers SET status = 'Superseded' WHERE delivery_id = ? AND status = 'Pending'`).run(deliveryId);
  db.prepare(
    `INSERT INTO delivery_offers (delivery_id, rider_id, offered_by_role, offered_by_id, offer_type, status, responded_at)
     VALUES (?, ?, 'ADMIN', ?, 'Admin-assigned', 'Accepted', datetime('now'))`
  ).run(deliveryId, rider.rider_id, req.user!.entityId);

  db.prepare(
    `UPDATE deliveries
     SET rider_id = ?, allocation_mode = 'Admin-assigned', status = 'Order Assigned',
         commission_rate_snapshot = ?, settlement_period = ?, updated_at = datetime('now')
     WHERE delivery_id = ?`
  ).run(rider.rider_id, fin.commissionRate, fin.settlementPeriod, deliveryId);
  db.prepare(`UPDATE riders SET availability = 'Busy' WHERE rider_id = ?`).run(rider.rider_id);

  recordAudit({
    actorRole: 'ADMIN',
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: prevRiderId ? 'ADMIN_REASSIGNED' : 'ADMIN_ASSIGNED',
    entityType: 'Delivery',
    entityId: deliveryId,
    details: { previousRiderId: prevRiderId, newRiderId: rider.rider_id, reason: parsed.data.reason || 'Dispatch optimization' },
    ipAddress: req.ip,
  });

  emitNotification({
    targetRole: 'RIDER',
    targetEntityId: rider.rider_id,
    eventType: 'ADMIN_ASSIGNED',
    title: `Admin Assigned Delivery ${deliveryId}`,
    message: `HQ Dispatch assigned ${deliveryId} (${delivery.pickup_area} → ${delivery.dropoff_area}) to you.`,
    deliveryId,
  });
  emitNotification({
    targetRole: 'BUSINESS',
    targetEntityId: String(delivery.business_id),
    eventType: 'ADMIN_ASSIGNED',
    title: `Rider Assigned to ${deliveryId}`,
    message: `HQ Dispatch assigned ${rider.name} (${rider.rider_id}) to your delivery.`,
    deliveryId,
  });

  broadcastEvent('delivery:updated', { deliveryId });
  res.json({ delivery: db.prepare('SELECT * FROM deliveries WHERE delivery_id = ?').get(deliveryId) });
});

// Step 3: Rider Confirms Order Picked
router.post('/:id/pickup', requireRole('RIDER'), (req, res) => {
  const db = getDb();
  const deliveryId = String(req.params.id);
  const delivery = db.prepare('SELECT * FROM deliveries WHERE delivery_id = ? AND rider_id = ?').get(deliveryId, req.user!.entityId) as
    | Record<string, unknown>
    | undefined;
  if (!delivery) {
    res.status(404).json({ error: 'Assigned delivery not found' });
    return;
  }
  if (!['Order Assigned', 'Assigned'].includes(String(delivery.status))) {
    res.status(409).json({ error: 'Only Order Assigned deliveries can be marked Order Picked' });
    return;
  }

  db.prepare(
    `UPDATE deliveries SET status = 'Order Picked', pickup_confirmed_at = datetime('now'), updated_at = datetime('now') WHERE delivery_id = ?`
  ).run(deliveryId);

  recordAudit({
    actorRole: 'RIDER',
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'ORDER_PICKED',
    entityType: 'Delivery',
    entityId: deliveryId,
    details: { pickupArea: delivery.pickup_area },
    ipAddress: req.ip,
  });

  emitNotification({
    targetRole: 'BUSINESS',
    targetEntityId: String(delivery.business_id),
    eventType: 'ORDER_PICKED',
    title: `Order Picked: ${deliveryId}`,
    message: `${req.user!.fullName} picked up your parcel from ${delivery.pickup_area}.`,
    deliveryId,
  });

  broadcastEvent('delivery:updated', { deliveryId, status: 'Order Picked' });
  res.json({ delivery: db.prepare('SELECT * FROM deliveries WHERE delivery_id = ?').get(deliveryId) });
});

// Step 4: Rider Starts Transit -> In Transit
router.post('/:id/transit', requireRole('RIDER'), (req, res) => {
  const db = getDb();
  const deliveryId = String(req.params.id);
  const delivery = db.prepare('SELECT * FROM deliveries WHERE delivery_id = ? AND rider_id = ?').get(deliveryId, req.user!.entityId) as
    | Record<string, unknown>
    | undefined;
  if (!delivery) {
    res.status(404).json({ error: 'Assigned delivery not found' });
    return;
  }
  if (!['Order Picked', 'Order Assigned', 'Assigned'].includes(String(delivery.status))) {
    res.status(409).json({ error: 'Delivery must be picked up before starting transit' });
    return;
  }

  db.prepare(
    `UPDATE deliveries SET status = 'In Transit', pickup_confirmed_at = COALESCE(pickup_confirmed_at, datetime('now')), updated_at = datetime('now') WHERE delivery_id = ?`
  ).run(deliveryId);

  recordAudit({
    actorRole: 'RIDER',
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'ORDER_IN_TRANSIT',
    entityType: 'Delivery',
    entityId: deliveryId,
    details: { dropoffArea: delivery.dropoff_area },
    ipAddress: req.ip,
  });

  emitNotification({
    targetRole: 'BUSINESS',
    targetEntityId: String(delivery.business_id),
    eventType: 'IN_TRANSIT',
    title: `Order In Transit: ${deliveryId}`,
    message: `${req.user!.fullName} is now in transit to ${delivery.dropoff_area}.`,
    deliveryId,
  });

  broadcastEvent('delivery:updated', { deliveryId, status: 'In Transit' });
  res.json({ delivery: db.prepare('SELECT * FROM deliveries WHERE delivery_id = ?').get(deliveryId) });
});

// Rider Confirms Delivery + Dropoff Confirmation (Business-to-Rider flow; no recipient PIN required)
router.post('/:id/complete', requireRole('RIDER'), (req, res) => {
  const schema = z.object({
    recipientSignedBy: z.string().optional().default('Confirmed at Dropoff'),
    podPin: z.string().optional(),
    podNotes: z.string().optional(),
    podPhotoRef: z.string().optional(),
    paymentMode: z.enum(['ON_APP_WALLET', 'DIRECT_SEPARATE']).optional(),
    riderPaymentConfirmed: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  const data = parsed.success ? parsed.data : { recipientSignedBy: 'Confirmed at Dropoff' };
  const db = getDb();
  const deliveryId = String(req.params.id);
  const riderId = req.user!.entityId;
  const delivery = db.prepare('SELECT * FROM deliveries WHERE delivery_id = ? AND rider_id = ?').get(deliveryId, riderId) as
    | Record<string, unknown>
    | undefined;
  if (!delivery) {
    res.status(404).json({ error: 'Active delivery not found' });
    return;
  }
  if (!['Order Assigned', 'Order Picked', 'In Transit', 'Assigned', 'In transit'].includes(String(delivery.status))) {
    res.status(409).json({ error: 'Only active deliveries can be marked Delivered' });
    return;
  }

  const signedBy = data.recipientSignedBy?.trim() || 'Confirmed at Dropoff';

  const rider = db.prepare('SELECT commission_rate_override, preferred_cycle, payout_preference FROM riders WHERE rider_id = ?').get(riderId) as {
    commission_rate_override: number | null;
    preferred_cycle: string;
    payout_preference?: string;
  };
  const biz = db.prepare('SELECT commission_rate_override FROM businesses WHERE business_id = ?').get(String(delivery.business_id)) as {
    commission_rate_override: number | null;
  };

  const fin = calculateDeliveryFinancials({
    status: 'Delivered',
    riderEarnings: Number(delivery.rider_earnings),
    deliveryDate: String(delivery.delivery_date),
    riderOverride: rider.commission_rate_override,
    businessOverride: biz.commission_rate_override,
    riderPreferredCycle: rider.preferred_cycle,
  });
  ensureSettlementPeriodExists(fin.settlementPeriod);

  const chosenPaymentMode = data.paymentMode || (rider.payout_preference === 'DIRECT_SEPARATE' ? 'DIRECT_SEPARATE' : 'ON_APP_WALLET');
  const riderPaidNow = Boolean(data.riderPaymentConfirmed);
  const bizAlreadyPaid = Boolean(delivery.business_payment_confirmed);
  const nextPayStatus =
    riderPaidNow && bizAlreadyPaid
      ? 'Paid & Confirmed'
      : riderPaidNow
        ? 'Rider Confirmed'
        : bizAlreadyPaid
          ? 'Business Confirmed'
          : 'Unpaid';

  db.prepare(`
    UPDATE deliveries SET
      status = 'Delivered',
      delivered_at = datetime('now'),
      pickup_confirmed_at = COALESCE(pickup_confirmed_at, datetime('now')),
      pod_recipient_signed_by = ?,
      pod_notes = ?,
      pod_photo_ref = ?,
      eligible_earnings = ?,
      commission_rate_snapshot = ?,
      company_commission = ?,
      rider_net = ?,
      iso_week = ?,
      month_key = ?,
      settlement_period = ?,
      payment_mode = ?,
      payment_status = ?,
      rider_payment_confirmed = CASE WHEN ? = 1 THEN 1 ELSE rider_payment_confirmed END,
      rider_payment_confirmed_at = CASE WHEN ? = 1 THEN datetime('now') ELSE rider_payment_confirmed_at END,
      updated_at = datetime('now')
    WHERE delivery_id = ?
  `).run(
    signedBy,
    data.podNotes || `Delivery completed & confirmed by rider at ${delivery.dropoff_area}`,
    data.podPhotoRef || `POD-${deliveryId}.jpg`,
    fin.eligibleEarnings,
    fin.commissionRate,
    fin.companyCommission,
    fin.riderNet,
    fin.isoWeek,
    fin.monthKey,
    fin.settlementPeriod,
    chosenPaymentMode,
    nextPayStatus,
    riderPaidNow ? 1 : 0,
    riderPaidNow ? 1 : 0,
    deliveryId
  );

  if (nextPayStatus === 'Paid & Confirmed' && chosenPaymentMode === 'ON_APP_WALLET') {
    const existingTx = db
      .prepare("SELECT id FROM rider_wallet_transactions WHERE delivery_id = ? AND tx_type = 'EARNING_CREDIT'")
      .get(deliveryId);
    if (!existingTx) {
      db.prepare(
        `INSERT INTO rider_wallet_transactions (rider_id, tx_type, delivery_id, amount_kes, mpesa_reference, status, notes)
         VALUES (?, 'EARNING_CREDIT', ?, ?, ?, 'Completed', ?)`
      ).run(
        riderId,
        deliveryId,
        fin.riderNet,
        String(delivery.business_payment_ref || `APP-${deliveryId}`),
        `Net payout credited upon dual-confirmed delivery ${deliveryId}`
      );
      db.prepare('UPDATE deliveries SET commission_remitted = 1 WHERE delivery_id = ?').run(deliveryId);
    }
  }

  // Free rider back to Available if no other active delivery
  if (!hasActiveConflictingDelivery(riderId, deliveryId)) {
    db.prepare(`UPDATE riders SET availability = 'Available' WHERE rider_id = ?`).run(riderId);
  }

  recordAudit({
    actorRole: 'RIDER',
    actorId: riderId,
    actorName: req.user!.fullName,
    action: 'DELIVERY_COMPLETED',
    entityType: 'Delivery',
    entityId: deliveryId,
    details: {
      signedBy,
      eligibleEarnings: fin.eligibleEarnings,
      commissionRate: fin.commissionRate,
      companyCommission: fin.companyCommission,
      riderNet: fin.riderNet,
      settlementPeriod: fin.settlementPeriod,
    },
    ipAddress: req.ip,
  });

  emitNotification({
    targetRole: 'BUSINESS',
    targetEntityId: String(delivery.business_id),
    eventType: 'DELIVERY_COMPLETED',
    title: `Delivery Completed: ${deliveryId}`,
    message: `Completed at ${delivery.dropoff_area} (${signedBy}). Rate your rider with 1-5 stars!`,
    deliveryId,
  });
  emitNotification({
    targetRole: 'ADMIN',
    targetEntityId: 'ADM-001',
    eventType: 'COMMISSION_RECORDED',
    title: `Commission Recorded: ${deliveryId}`,
    message: `KES ${fin.companyCommission} commission (${(fin.commissionRate * 100).toFixed(1)}%) logged on KES ${fin.eligibleEarnings} delivery.`,
    deliveryId,
  });

  broadcastEvent('delivery:updated', { deliveryId, status: 'Delivered' });
  res.json({ delivery: db.prepare('SELECT * FROM deliveries WHERE delivery_id = ?').get(deliveryId), financials: fin });
});

// Mark Failed Delivery (Rider or Admin) -> Eligible Earnings = 0, Commission = 0
router.post('/:id/fail', requireRole('RIDER', 'ADMIN'), (req, res) => {
  const schema = z.object({ reason: z.string().min(3) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a failure reason' });
    return;
  }
  const db = getDb();
  const deliveryId = String(req.params.id);
  const delivery = db.prepare('SELECT * FROM deliveries WHERE delivery_id = ?').get(deliveryId) as Record<string, unknown> | undefined;
  if (!delivery) {
    res.status(404).json({ error: 'Delivery not found' });
    return;
  }
  if (req.user!.role === 'RIDER' && delivery.rider_id !== req.user!.entityId) {
    res.status(403).json({ error: 'You are not assigned to this delivery' });
    return;
  }
  if (['Completed', 'Cancelled'].includes(String(delivery.status))) {
    res.status(409).json({ error: 'Cannot fail a completed or cancelled delivery' });
    return;
  }

  db.prepare(`
    UPDATE deliveries SET
      status = 'Failed',
      exception_reason = ?,
      eligible_earnings = 0,
      company_commission = 0,
      rider_net = 0,
      updated_at = datetime('now')
    WHERE delivery_id = ?
  `).run(parsed.data.reason, deliveryId);

  if (delivery.rider_id && !hasActiveConflictingDelivery(String(delivery.rider_id), deliveryId)) {
    db.prepare(`UPDATE riders SET availability = 'Available' WHERE rider_id = ? AND availability = 'Busy'`).run(String(delivery.rider_id));
  }

  recordAudit({
    actorRole: req.user!.role,
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'DELIVERY_FAILED',
    entityType: 'Delivery',
    entityId: deliveryId,
    details: { reason: parsed.data.reason, eligibleEarnings: 0, companyCommission: 0 },
    ipAddress: req.ip,
  });

  emitNotification({
    targetRole: 'BUSINESS',
    targetEntityId: String(delivery.business_id),
    eventType: 'DELIVERY_FAILED',
    title: `Delivery Failed: ${deliveryId}`,
    message: `Reason: ${parsed.data.reason}. No delivery commission charged.`,
    deliveryId,
  });
  emitNotification({
    targetRole: 'ADMIN',
    targetEntityId: 'ADM-001',
    eventType: 'DELIVERY_FAILED',
    title: `Exception: Delivery ${deliveryId} Failed`,
    message: `Reported by ${req.user!.fullName}: ${parsed.data.reason}`,
    deliveryId,
  });

  broadcastEvent('delivery:updated', { deliveryId, status: 'Failed' });
  res.json({ delivery: db.prepare('SELECT * FROM deliveries WHERE delivery_id = ?').get(deliveryId) });
});

// Cancel Delivery (Business or Admin) -> Eligible Earnings = 0, Commission = 0
router.post('/:id/cancel', requireRole('BUSINESS', 'ADMIN'), (req, res) => {
  const reason = String(req.body?.reason || 'Cancelled by requester');
  const db = getDb();
  const deliveryId = String(req.params.id);
  const delivery = db.prepare('SELECT * FROM deliveries WHERE delivery_id = ?').get(deliveryId) as Record<string, unknown> | undefined;
  if (!delivery) {
    res.status(404).json({ error: 'Delivery not found' });
    return;
  }
  if (req.user!.role === 'BUSINESS' && delivery.business_id !== req.user!.entityId) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }
  if (['Completed', 'Cancelled'].includes(String(delivery.status))) {
    res.status(409).json({ error: 'Delivery is already finalized' });
    return;
  }

  db.prepare(`UPDATE delivery_offers SET status = 'Expired' WHERE delivery_id = ? AND status = 'Pending'`).run(deliveryId);
  db.prepare(`
    UPDATE deliveries SET
      status = 'Cancelled',
      exception_reason = ?,
      eligible_earnings = 0,
      company_commission = 0,
      rider_net = 0,
      updated_at = datetime('now')
    WHERE delivery_id = ?
  `).run(reason, deliveryId);

  if (delivery.rider_id && !hasActiveConflictingDelivery(String(delivery.rider_id), deliveryId)) {
    db.prepare(`UPDATE riders SET availability = 'Available' WHERE rider_id = ? AND availability = 'Busy'`).run(String(delivery.rider_id));
  }

  recordAudit({
    actorRole: req.user!.role,
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'DELIVERY_CANCELLED',
    entityType: 'Delivery',
    entityId: deliveryId,
    details: { reason },
    ipAddress: req.ip,
  });

  if (delivery.rider_id) {
    emitNotification({
      targetRole: 'RIDER',
      targetEntityId: String(delivery.rider_id),
      eventType: 'DELIVERY_CANCELLED',
      title: `Delivery Cancelled: ${deliveryId}`,
      message: `Delivery ${deliveryId} was cancelled (${reason}). You are free for new offers.`,
      deliveryId,
    });
  }

  broadcastEvent('delivery:updated', { deliveryId, status: 'Cancelled' });
  res.json({ delivery: db.prepare('SELECT * FROM deliveries WHERE delivery_id = ?').get(deliveryId) });
});

// Business rates rider after completed delivery
router.post('/:id/rate', requireRole('BUSINESS'), (req, res) => {
  const schema = z.object({ rating: z.number().min(1).max(5) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Rating must be between 1 and 5' });
    return;
  }
  const db = getDb();
  const deliveryId = String(req.params.id);
  const delivery = db.prepare('SELECT * FROM deliveries WHERE delivery_id = ? AND business_id = ?').get(deliveryId, req.user!.entityId) as
    | { status: string; rider_id: string | null }
    | undefined;
  if (!delivery || !['Delivered', 'Completed'].includes(delivery.status) || !delivery.rider_id) {
    res.status(400).json({ error: 'Only delivered orders can be rated' });
    return;
  }

  db.prepare('UPDATE deliveries SET rating_given = ? WHERE delivery_id = ?').run(parsed.data.rating, deliveryId);
  const avgRow = db.prepare(
    'SELECT AVG(rating_given) as avg_rating FROM deliveries WHERE rider_id = ? AND rating_given IS NOT NULL'
  ).get(delivery.rider_id) as { avg_rating: number | null };
  if (avgRow.avg_rating) {
    // Blend with existing rider baseline rating cleanly
    const rider = db.prepare('SELECT rating FROM riders WHERE rider_id = ?').get(delivery.rider_id) as { rating: number | null };
    const newRating = rider.rating ? Math.round(((rider.rating * 4 + parsed.data.rating) / 5) * 10) / 10 : Math.round(avgRow.avg_rating * 10) / 10;
    db.prepare('UPDATE riders SET rating = ? WHERE rider_id = ?').run(newRating, delivery.rider_id);
  }

  res.json({ rated: true, rating: parsed.data.rating });
});

// =========================================================================
// PAY-UPON-DELIVERY DUAL CONFIRMATION (Business & Rider Both Confirm!)
// =========================================================================
router.post('/:id/confirm-payment', (req, res) => {
  const schema = z.object({
    paymentMode: z.enum(['ON_APP_WALLET', 'DIRECT_SEPARATE']).optional(),
    paymentRef: z.string().max(80).optional(),
    note: z.string().max(240).optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  const body = parsed.success ? parsed.data : {};

  const db = getDb();
  const user = req.user!;
  const deliveryId = String(req.params.id);
  const delivery = db.prepare('SELECT * FROM deliveries WHERE delivery_id = ?').get(deliveryId) as Record<string, any> | undefined;
  if (!delivery) {
    res.status(404).json({ error: 'Delivery not found' });
    return;
  }
  if (!['Delivered', 'Completed'].includes(String(delivery.status))) {
    res.status(409).json({ error: 'Payment confirmation upon delivery is available once the order is marked Delivered.' });
    return;
  }
  if (user.role === 'BUSINESS' && delivery.business_id !== user.entityId) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }
  if (user.role === 'RIDER' && delivery.rider_id !== user.entityId) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }

  let bizConfirmed = Boolean(delivery.business_payment_confirmed);
  let riderConfirmed = Boolean(delivery.rider_payment_confirmed);
  const nextMode = body.paymentMode || delivery.payment_mode || 'ON_APP_WALLET';

  if (user.role === 'BUSINESS') {
    bizConfirmed = true;
    db.prepare(`
      UPDATE deliveries SET
        payment_mode = ?,
        business_payment_confirmed = 1,
        business_payment_confirmed_at = datetime('now'),
        business_payment_ref = COALESCE(?, business_payment_ref),
        updated_at = datetime('now')
      WHERE delivery_id = ?
    `).run(nextMode, body.paymentRef?.trim() || `PAY-${deliveryId}`, deliveryId);
  } else if (user.role === 'RIDER') {
    riderConfirmed = true;
    db.prepare(`
      UPDATE deliveries SET
        payment_mode = ?,
        rider_payment_confirmed = 1,
        rider_payment_confirmed_at = datetime('now'),
        rider_payment_note = COALESCE(?, rider_payment_note),
        updated_at = datetime('now')
      WHERE delivery_id = ?
    `).run(nextMode, body.note?.trim() || 'Rider confirmed payment received upon delivery', deliveryId);
  } else if (HQ_ROLES.includes(user.role)) {
    bizConfirmed = true;
    riderConfirmed = true;
    db.prepare(`
      UPDATE deliveries SET
        payment_mode = ?,
        business_payment_confirmed = 1,
        business_payment_confirmed_at = COALESCE(business_payment_confirmed_at, datetime('now')),
        business_payment_ref = COALESCE(?, business_payment_ref),
        rider_payment_confirmed = 1,
        rider_payment_confirmed_at = COALESCE(rider_payment_confirmed_at, datetime('now')),
        updated_at = datetime('now')
      WHERE delivery_id = ?
    `).run(nextMode, body.paymentRef?.trim() || `HQ-CONF-${deliveryId}`, deliveryId);
  }

  const nextStatus =
    bizConfirmed && riderConfirmed
      ? 'Paid & Confirmed'
      : bizConfirmed
        ? 'Business Confirmed'
        : 'Rider Confirmed';

  db.prepare(`UPDATE deliveries SET payment_status = ?, updated_at = datetime('now') WHERE delivery_id = ?`).run(
    nextStatus,
    deliveryId
  );

  let walletCredited = false;
  if (nextStatus === 'Paid & Confirmed' && nextMode === 'ON_APP_WALLET' && delivery.rider_id) {
    const existingTx = db
      .prepare("SELECT id FROM rider_wallet_transactions WHERE delivery_id = ? AND tx_type = 'EARNING_CREDIT'")
      .get(deliveryId);
    if (!existingTx) {
      const updatedDel = db.prepare('SELECT rider_net, business_payment_ref FROM deliveries WHERE delivery_id = ?').get(deliveryId) as {
        rider_net: number;
        business_payment_ref: string | null;
      };
      db.prepare(
        `INSERT INTO rider_wallet_transactions (rider_id, tx_type, delivery_id, amount_kes, mpesa_reference, status, notes)
         VALUES (?, 'EARNING_CREDIT', ?, ?, ?, 'Completed', ?)`
      ).run(
        delivery.rider_id,
        deliveryId,
        Number(updatedDel.rider_net || 0),
        updatedDel.business_payment_ref || `APP-${deliveryId}`,
        `On-app net payout credited after dual payment confirmation on ${deliveryId}`
      );
      db.prepare('UPDATE deliveries SET commission_remitted = 1 WHERE delivery_id = ?').run(deliveryId);
      walletCredited = true;
    }
  }

  recordAudit({
    actorRole: user.role,
    actorId: user.entityId,
    actorName: user.fullName,
    action: 'DELIVERY_PAYMENT_CONFIRMED',
    entityType: 'Delivery',
    entityId: deliveryId,
    details: { paymentMode: nextMode, paymentStatus: nextStatus, walletCredited, paymentRef: body.paymentRef },
    ipAddress: req.ip,
  });

  if (user.role === 'BUSINESS' && delivery.rider_id) {
    emitNotification({
      targetRole: 'RIDER',
      targetEntityId: String(delivery.rider_id),
      eventType: 'PAYMENT_CONFIRMED',
      title: `Business Confirmed Payment on ${deliveryId}`,
      message:
        nextStatus === 'Paid & Confirmed'
          ? `Payment on ${deliveryId} is now fully Paid & Confirmed!`
          : `Business confirmed payment (${nextMode === 'ON_APP_WALLET' ? 'On-App Wallet' : 'Direct / Separate'}). Please confirm receipt!`,
      deliveryId,
    });
  } else if (user.role === 'RIDER') {
    emitNotification({
      targetRole: 'BUSINESS',
      targetEntityId: String(delivery.business_id),
      eventType: 'PAYMENT_CONFIRMED',
      title: `Rider Confirmed Payment on ${deliveryId}`,
      message:
        nextStatus === 'Paid & Confirmed'
          ? `Both parties confirmed payment for ${deliveryId}. Official receipt is ready to download.`
          : `Rider confirmed payment receipt on ${deliveryId}. Please confirm on your side to finalize the receipt.`,
      deliveryId,
    });
  }

  broadcastEvent('delivery:updated', { deliveryId, paymentStatus: nextStatus });
  const updated = db.prepare('SELECT * FROM deliveries WHERE delivery_id = ?').get(deliveryId) as Record<string, unknown>;
  res.json({
    delivery: sanitizeDeliveryForRole(updated, user.role),
    paymentStatus: nextStatus,
    walletCredited,
  });
});

// =========================================================================
// DOWNLOADABLE OFFICIAL DELIVERY PAYMENT RECEIPT (HTML / PDF-Print or CSV)
// =========================================================================
router.get('/:id/receipt', (req, res) => {
  const db = getDb();
  const user = req.user!;
  const deliveryId = String(req.params.id);
  const format = String(req.query.format || 'html').toLowerCase();

  const row = db
    .prepare(
      `SELECT d.*, b.name as business_name, r.name as rider_name
       FROM deliveries d
       JOIN businesses b ON b.business_id = d.business_id
       LEFT JOIN riders r ON r.rider_id = d.rider_id
       WHERE d.delivery_id = ?`
    )
    .get(deliveryId) as Record<string, any> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Delivery not found' });
    return;
  }
  if (user.role === 'BUSINESS' && row.business_id !== user.entityId) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }
  if (user.role === 'RIDER' && row.rider_id !== user.entityId) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }

  if (format === 'csv') {
    const headers =
      user.role === 'BUSINESS'
        ? ['Receipt ID', 'Delivery ID', 'Date', 'Business', 'Rider', 'Pickup', 'Dropoff', 'Distance KM', 'Package', 'Amount KES', 'Payment Mode', 'Payment Status', 'Business Confirmed', 'Rider Confirmed', 'Payment Ref']
        : ['Receipt ID', 'Delivery ID', 'Date', 'Business', 'Rider', 'Pickup', 'Dropoff', 'Distance KM', 'Gross KES', 'Commission KES', 'Rider Net KES', 'Payment Mode', 'Payment Status', 'Payment Ref'];
    const dataRow =
      user.role === 'BUSINESS'
        ? [
            `RCPT-${row.delivery_id}`,
            row.delivery_id,
            row.delivery_date,
            row.business_name,
            row.rider_name || '-',
            `${row.pickup_area} - ${row.pickup_address}`,
            `${row.dropoff_area} - ${row.dropoff_address}`,
            row.distance_km || 0,
            row.package_description,
            row.rider_earnings,
            row.payment_mode,
            row.payment_status,
            row.business_payment_confirmed ? 'Yes' : 'Pending',
            row.rider_payment_confirmed ? 'Yes' : 'Pending',
            row.business_payment_ref || '-',
          ]
        : [
            `RCPT-${row.delivery_id}`,
            row.delivery_id,
            row.delivery_date,
            row.business_name,
            row.rider_name || '-',
            `${row.pickup_area} - ${row.pickup_address}`,
            `${row.dropoff_area} - ${row.dropoff_address}`,
            row.distance_km || 0,
            row.rider_earnings,
            row.company_commission,
            row.rider_net,
            row.payment_mode,
            row.payment_status,
            row.business_payment_ref || '-',
          ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="Coura-Receipt-${row.delivery_id}.csv"`);
    res.send(buildStatementCsv(headers, [dataRow]));
    return;
  }

  const html = buildDeliveryReceiptHtml(row, user.role);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="Coura-Receipt-${row.delivery_id}.html"`);
  res.send(html);
});

export default router;
