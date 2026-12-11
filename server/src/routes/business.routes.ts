import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database';
import { requireAuth, requireRole } from '../services/auth';
import { recordAudit } from '../services/audit';
import { emitNotification } from '../services/notifications';
import { NAIROBI_AREAS } from '../db/seed';
import { resolveLocalPlace } from '../services/pricing';
import { buildStatementCsv, buildStatementHtml, formatKesPlain } from '../services/receipts';

const router = Router();
router.use(requireAuth, requireRole('BUSINESS'));

router.get('/profile', (req, res) => {
  const db = getDb();
  const business = db.prepare(
    `SELECT business_id, name, area, status, contact_person, business_reg_no, default_pickup_address, default_lat, default_lng, created_at
     FROM businesses WHERE business_id = ?`
  ).get(req.user!.entityId);
  const addresses = db.prepare('SELECT * FROM business_saved_addresses WHERE business_id = ? ORDER BY id ASC').all(req.user!.entityId);
  res.json({ business, addresses });
});

router.put('/profile', (req, res) => {
  const schema = z.object({
    contact_person: z.string().min(2).optional(),
    area: z.string().min(2).optional(),
    default_pickup_address: z.string().min(4).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update' });
    return;
  }
  const db = getDb();
  const d = parsed.data;
  const geo = d.area ? NAIROBI_AREAS[d.area] || resolveLocalPlace(d.area) || undefined : undefined;
  db.prepare(
    `UPDATE businesses
     SET contact_person = COALESCE(?, contact_person),
         area = COALESCE(?, area),
         default_pickup_address = COALESCE(?, default_pickup_address),
         default_lat = COALESCE(?, default_lat),
         default_lng = COALESCE(?, default_lng)
     WHERE business_id = ?`
  ).run(d.contact_person ?? null, d.area ?? null, d.default_pickup_address ?? null, geo?.lat ?? null, geo?.lng ?? null, req.user!.entityId);

  recordAudit({
    actorRole: 'BUSINESS',
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'BUSINESS_PROFILE_UPDATED',
    entityType: 'Business',
    entityId: req.user!.entityId,
    details: d,
    ipAddress: req.ip,
  });

  res.json({ business: db.prepare('SELECT business_id, name, area, status, contact_person, business_reg_no, default_pickup_address, default_lat, default_lng FROM businesses WHERE business_id = ?').get(req.user!.entityId) });
});

router.post('/addresses', (req, res) => {
  const schema = z.object({
    label: z.string().min(2),
    area: z.string().min(2),
    address: z.string().min(4),
    contact_name: z.string().min(2),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'All address fields are required' });
    return;
  }
  const db = getDb();
  const geo = NAIROBI_AREAS[parsed.data.area] || resolveLocalPlace(`${parsed.data.area} ${parsed.data.address}`) || NAIROBI_AREAS['Nairobi - CBD'];
  const result = db.prepare(
    `INSERT INTO business_saved_addresses (business_id, label, area, address, lat, lng, contact_name)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(req.user!.entityId, parsed.data.label, parsed.data.area, parsed.data.address, geo.lat, geo.lng, parsed.data.contact_name);

  res.status(201).json({
    address: db.prepare('SELECT * FROM business_saved_addresses WHERE id = ?').get(result.lastInsertRowid),
  });
});

router.delete('/addresses/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM business_saved_addresses WHERE id = ? AND business_id = ?').run(Number(req.params.id), req.user!.entityId);
  res.json({ deleted: true });
});

// SECTION 3.7: Privacy-Strict Approved Rider Directory + Star Reliability & Click Analytics
// Strictly requires Approved business status & omits private rider phone/ID/licence/commission/GPS
router.get('/rider-directory', (req, res) => {
  const db = getDb();
  const biz = db.prepare('SELECT status FROM businesses WHERE business_id = ?').get(req.user!.entityId) as
    | { status: string }
    | undefined;
  if (!biz || biz.status !== 'Approved') {
    res.status(403).json({
      error: 'Only registered and Coura-approved businesses can locate riders. Your registration is awaiting HQ approval.',
    });
    return;
  }

  const { q, availability, area, sortBy } = req.query;
  const clauses: string[] = ["r.status = 'Approved'"];
  const params: string[] = [];

  if (q && typeof q === 'string' && q.trim()) {
    clauses.push('(LOWER(r.name) LIKE LOWER(?) OR LOWER(r.rider_id) LIKE LOWER(?))');
    const like = `%${q.trim()}%`;
    params.push(like, like);
  }
  if (availability && typeof availability === 'string' && availability !== 'All') {
    clauses.push('r.availability = ?');
    params.push(availability);
  }
  if (area && typeof area === 'string' && area !== 'All') {
    clauses.push('r.service_area = ?');
    params.push(area);
    // Track area click in engagement analytics for Coura HQ Insights
    db.prepare(
      `INSERT INTO engagement_events (event_type, business_id, area, metadata_json) VALUES ('AREA_CLICK', ?, ?, ?)`
    ).run(req.user!.entityId, area, JSON.stringify({ source: 'RiderDirectoryFilter' }));
  }

  const riders = db.prepare(`
    SELECT
      r.rider_id,
      r.name,
      r.service_area,
      CASE WHEN r.verified = 1 THEN 'Verified' ELSE 'Unverified' END as verification_status,
      r.availability,
      r.rating,
      r.vehicle_type,
      r.avatar_approved,
      (SELECT COUNT(*) FROM deliveries d WHERE d.rider_id = r.rider_id AND d.status IN ('Order Assigned', 'Order Picked', 'In Transit', 'Assigned', 'In transit')) as active_deliveries_count,
      (SELECT COUNT(*) FROM deliveries d WHERE d.rider_id = r.rider_id AND d.status IN ('Delivered', 'Completed')) as completed_deliveries_count,
      (SELECT COUNT(*) FROM deliveries d WHERE d.rider_id = r.rider_id) as total_deliveries_count,
      (SELECT ROUND(AVG(o.response_time_seconds), 0) FROM delivery_offers o WHERE o.rider_id = r.rider_id AND o.response_time_seconds IS NOT NULL) as avg_response_seconds,
      (SELECT COUNT(*) FROM engagement_events e WHERE e.rider_id = r.rider_id) as profile_clicks
    FROM riders r
    WHERE ${clauses.join(' AND ')}
  `).all(...params) as Array<Record<string, any>>;

  const enriched = riders.map((r): Record<string, any> => {
    const total = Number(r.total_deliveries_count || 0);
    const completed = Number(r.completed_deliveries_count || 0);
    const completionRate = total > 0 ? completed / total : 1;
    const starNorm = (Number(r.rating || 4.0) / 5) * 100;
    const respSec = Number(r.avg_response_seconds || 120);
    const speedScore = Math.max(20, Math.min(100, 100 - (respSec - 45) * 0.45));
    const reliabilityScore = Math.round(starNorm * 0.5 + completionRate * 100 * 0.35 + speedScore * 0.15);
    return {
      ...r,
      completion_rate: Math.round(completionRate * 100),
      reliability_score: reliabilityScore,
      can_request_immediately: r.availability === 'Available' && Number(r.active_deliveries_count) === 0,
    };
  });

  enriched.sort((a, b) => {
    if (sortBy === 'fastest') {
      return Number(a.avg_response_seconds || 999) - Number(b.avg_response_seconds || 999);
    }
    if (sortBy === 'rating') {
      return Number(b.rating || 0) - Number(a.rating || 0);
    }
    if (sortBy === 'reliable') {
      return b.reliability_score - a.reliability_score;
    }
    // Default: Available first, then highest reliability & stars
    const availOrder = (v: unknown) => (v === 'Available' ? 0 : v === 'Busy' ? 1 : 2);
    const diff = availOrder(a.availability) - availOrder(b.availability);
    return diff !== 0 ? diff : b.reliability_score - a.reliability_score;
  });

  // Booking rule: Audit EVERY Rider Directory search (R33)
  recordAudit({
    actorRole: 'BUSINESS',
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'DIRECTORY_SEARCH',
    entityType: 'RiderDirectory',
    entityId: 'SEARCH',
    details: {
      query: q || '',
      availabilityFilter: availability || 'All',
      areaFilter: area || 'All',
      matches: enriched.length,
    },
    ipAddress: req.ip,
  });

  res.json({
    riders: enriched,
    privacyNotice:
      'Only Coura-approved riders are listed. Personal phone numbers, identity documents, and exact live GPS locations remain hidden until an authorised delivery is assigned.',
  });
});

// Track real clicks on Rider cards or Nairobi Areas for Coura Company Insights
router.post('/track-click', (req, res) => {
  const schema = z.object({
    eventType: z.enum(['AREA_CLICK', 'RIDER_PROFILE_CLICK', 'OFFER_CLICK']),
    riderId: z.string().optional().nullable(),
    area: z.string().optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid click event' });
    return;
  }
  const db = getDb();
  db.prepare(
    `INSERT INTO engagement_events (event_type, business_id, rider_id, area, metadata_json)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    parsed.data.eventType,
    req.user!.entityId,
    parsed.data.riderId || null,
    parsed.data.area || null,
    JSON.stringify({ source: 'BusinessPortal' })
  );
  res.json({ tracked: true });
});

router.get('/statements', (req, res) => {
  const db = getDb();
  const bizId = req.user!.entityId;
  const summary = db.prepare(`
    SELECT
      COUNT(*) as totalDeliveries,
      SUM(CASE WHEN status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as completed,
      SUM(CASE WHEN status IN ('Order Assigned', 'Order Picked', 'In Transit', 'Awaiting Rider Approval', 'Assigned', 'In transit', 'Pending Offer') THEN 1 ELSE 0 END) as active,
      SUM(CASE WHEN status IN ('Failed', 'Cancelled') THEN 1 ELSE 0 END) as failedCancelled,
      ROUND(COALESCE(SUM(CASE WHEN status IN ('Delivered', 'Completed') THEN rider_earnings ELSE 0 END), 0), 2) as totalCompletedCharges,
      ROUND(COALESCE(SUM(CASE WHEN status IN ('Delivered', 'Completed') AND payment_status = 'Paid & Confirmed' THEN rider_earnings ELSE 0 END), 0), 2) as totalPaidConfirmed
    FROM deliveries WHERE business_id = ?
  `).get(bizId);

  const byMonth = db.prepare(`
    SELECT month_key,
      COUNT(*) as deliveries,
      SUM(CASE WHEN status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as completed,
      ROUND(COALESCE(SUM(CASE WHEN status IN ('Delivered', 'Completed') THEN rider_earnings ELSE 0 END), 0), 2) as totalCharges
    FROM deliveries
    WHERE business_id = ?
    GROUP BY month_key
    ORDER BY month_key DESC
  `).all(bizId);

  const items = db.prepare(`
    SELECT d.delivery_id, d.delivery_date, d.status, d.allocation_mode,
      d.pickup_area, d.dropoff_area, d.distance_km, d.package_description, d.recipient_name,
      d.rider_id, r.name as rider_name, d.rider_earnings as delivery_charge, d.delivered_at,
      d.payment_mode, d.payment_status, d.business_payment_confirmed, d.business_payment_ref, d.rider_payment_confirmed
    FROM deliveries d
    LEFT JOIN riders r ON r.rider_id = d.rider_id
    WHERE d.business_id = ?
    ORDER BY d.delivery_date DESC, d.delivery_id DESC
  `).all(bizId);

  res.json({ summary, byMonth, items });
});

router.get('/statements/download', (req, res) => {
  const db = getDb();
  const bizId = req.user!.entityId;
  const format = String(req.query.format || 'csv').toLowerCase();
  const biz = db.prepare('SELECT business_id, name, area, business_reg_no FROM businesses WHERE business_id = ?').get(bizId) as {
    business_id: string;
    name: string;
    area: string;
    business_reg_no: string;
  };
  const items = db
    .prepare(
      `SELECT d.delivery_id, d.delivery_date, d.status, d.pickup_area, d.dropoff_area, d.distance_km,
              d.package_description, r.name as rider_name, d.rider_earnings as delivery_charge,
              d.payment_mode, d.payment_status, d.business_payment_confirmed, d.rider_payment_confirmed, d.business_payment_ref
       FROM deliveries d
       LEFT JOIN riders r ON r.rider_id = d.rider_id
       WHERE d.business_id = ?
       ORDER BY d.delivery_date DESC, d.delivery_id DESC`
    )
    .all(bizId) as Array<Record<string, any>>;

  const headers = [
    'Delivery ID',
    'Date',
    'Route',
    'Distance (km)',
    'Rider',
    'Delivery Status',
    'Payment Mode',
    'Payment Status',
    'Business Confirmed',
    'Rider Confirmed',
    'Payment Ref',
    'Charge (KES)',
  ];
  const tableRows = items.map((i) => [
    i.delivery_id,
    i.delivery_date,
    `${i.pickup_area} -> ${i.dropoff_area}`,
    i.distance_km || 0,
    i.rider_name || '-',
    i.status,
    i.payment_mode === 'DIRECT_SEPARATE' ? 'Separate / Direct' : 'On-App Wallet',
    i.payment_status || 'Unpaid',
    i.business_payment_confirmed ? 'Yes' : 'Pending',
    i.rider_payment_confirmed ? 'Yes' : 'Pending',
    i.business_payment_ref || '-',
    ['Delivered', 'Completed'].includes(i.status) ? i.delivery_charge : 0,
  ]);

  if (format === 'html') {
    const totalBilled = items
      .filter((i) => ['Delivered', 'Completed'].includes(i.status))
      .reduce((acc, i) => acc + Number(i.delivery_charge || 0), 0);
    const totalPaid = items
      .filter((i) => ['Delivered', 'Completed'].includes(i.status) && i.payment_status === 'Paid & Confirmed')
      .reduce((acc, i) => acc + Number(i.delivery_charge || 0), 0);
    const html = buildStatementHtml({
      title: 'Business Delivery Statement of Payment',
      subtitle: `${biz.area} | Reg: ${biz.business_reg_no}`,
      accountName: biz.name,
      accountId: biz.business_id,
      kpis: [
        { label: 'Total Requests', value: String(items.length) },
        { label: 'Delivered Orders', value: String(items.filter((i) => ['Delivered', 'Completed'].includes(i.status)).length) },
        { label: 'Total Billable Charges', value: formatKesPlain(totalBilled) },
        { label: 'Paid & Confirmed', value: formatKesPlain(totalPaid) },
      ],
      headers,
      rows: tableRows,
    });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="Coura-Business-Statement-${bizId}.html"`);
    res.send(html);
    return;
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="Coura-Business-Statement-${bizId}.csv"`);
  res.send(buildStatementCsv(headers, tableRows));
});

router.get('/support-tickets', (req, res) => {
  const db = getDb();
  const tickets = db.prepare('SELECT * FROM support_tickets WHERE business_id = ? ORDER BY id DESC').all(req.user!.entityId);
  res.json({ tickets });
});

router.post('/support-tickets', (req, res) => {
  const schema = z.object({
    delivery_id: z.string().optional().nullable(),
    subject: z.string().min(3),
    message: z.string().min(5),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Subject and message are required' });
    return;
  }
  const db = getDb();
  const result = db.prepare(
    `INSERT INTO support_tickets (business_id, delivery_id, subject, message) VALUES (?, ?, ?, ?)`
  ).run(req.user!.entityId, parsed.data.delivery_id || null, parsed.data.subject, parsed.data.message);

  emitNotification({
    targetRole: 'ADMIN',
    targetEntityId: 'ADM-001',
    eventType: 'SUPPORT_TICKET',
    title: `Support Ticket from ${req.user!.fullName}`,
    message: parsed.data.subject,
    deliveryId: parsed.data.delivery_id || null,
  });

  recordAudit({
    actorRole: 'BUSINESS',
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'SUPPORT_TICKET_CREATED',
    entityType: 'SupportTicket',
    entityId: String(result.lastInsertRowid),
    details: { subject: parsed.data.subject, deliveryId: parsed.data.delivery_id },
    ipAddress: req.ip,
  });

  res.status(201).json({ ticket: db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(result.lastInsertRowid) });
});

export default router;
