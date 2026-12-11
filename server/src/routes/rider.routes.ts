import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database';
import { requireAuth, requireRole } from '../services/auth';
import { recordAudit } from '../services/audit';
import { getSystemConfig, recalculateAllLedgerRows, resolveCommissionRate } from '../services/commission';
import { hasActiveConflictingDelivery } from '../services/dispatch';
import { broadcastEvent, emitNotification } from '../services/notifications';
import { buildStatementCsv, buildStatementHtml, formatKesPlain } from '../services/receipts';

const router = Router();
router.use(requireAuth, requireRole('RIDER'));

router.get('/profile', (req, res) => {
  const db = getDb();
  const rider = db.prepare('SELECT * FROM riders WHERE rider_id = ?').get(req.user!.entityId);
  const config = getSystemConfig();
  const activeDelivery = db.prepare(
    `SELECT d.*, b.name as business_name
     FROM deliveries d
     JOIN businesses b ON b.business_id = d.business_id
     WHERE d.rider_id = ? AND d.status IN ('Order Assigned', 'Order Picked', 'In Transit', 'Assigned', 'In transit')
     ORDER BY d.updated_at DESC LIMIT 1`
  ).get(req.user!.entityId);

  res.json({
    rider,
    activeDelivery: activeDelivery || null,
    settlementPolicy: {
      policy: config.settlement_cycle_policy,
      companyChoice: config.company_cycle_choice,
      collectionMethod: config.commission_collection,
      canRiderChooseCycle: config.settlement_cycle_policy === 'Each rider chooses their preferred cycle',
    },
  });
});

router.patch('/availability', (req, res) => {
  const schema = z.object({
    availability: z.enum(['Available', 'Offline']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Availability must be Available or Offline' });
    return;
  }
  const db = getDb();
  const riderId = req.user!.entityId;
  const rider = db.prepare('SELECT status, verified FROM riders WHERE rider_id = ?').get(riderId) as
    | { status: string; verified: number }
    | undefined;
  if (!rider || rider.status !== 'Approved') {
    res.status(403).json({ error: 'Only verified and approved riders can go Available' });
    return;
  }
  if (parsed.data.availability === 'Available' && hasActiveConflictingDelivery(riderId)) {
    res.status(409).json({ error: 'Complete or close your active delivery before switching to Available' });
    return;
  }

  db.prepare('UPDATE riders SET availability = ? WHERE rider_id = ?').run(parsed.data.availability, riderId);

  recordAudit({
    actorRole: 'RIDER',
    actorId: riderId,
    actorName: req.user!.fullName,
    action: 'RIDER_AVAILABILITY_CHANGED',
    entityType: 'Rider',
    entityId: riderId,
    details: { availability: parsed.data.availability },
    ipAddress: req.ip,
  });

  broadcastEvent('rider:availability', { riderId, availability: parsed.data.availability });
  res.json({ rider: db.prepare('SELECT * FROM riders WHERE rider_id = ?').get(riderId) });
});

router.patch('/location', (req, res) => {
  const schema = z.object({
    lat: z.number().min(-2.0).max(-0.5),
    lng: z.number().min(36.2).max(37.5),
    serviceArea: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid Nairobi GPS coordinates (lat, lng) are required' });
    return;
  }
  const db = getDb();
  const riderId = req.user!.entityId;
  db.prepare(
    `UPDATE riders
     SET lat = ?, lng = ?, service_area = COALESCE(?, service_area), last_gps_at = datetime('now')
     WHERE rider_id = ?`
  ).run(parsed.data.lat, parsed.data.lng, parsed.data.serviceArea ?? null, riderId);

  // Privacy enforcement: Only emit live GPS to Admin AND to the specific business that has an active assigned/in-transit delivery with this rider!
  const activeDelivery = db.prepare(
    `SELECT delivery_id, business_id FROM deliveries WHERE rider_id = ? AND status IN ('Order Assigned', 'Order Picked', 'In Transit', 'Assigned', 'In transit') LIMIT 1`
  ).get(riderId) as { delivery_id: string; business_id: string } | undefined;

  const rooms = ['role:ADMIN'];
  if (activeDelivery) {
    rooms.push(`entity:${activeDelivery.business_id}`);
  }
  broadcastEvent(
    'rider:location',
    {
      riderId,
      lat: parsed.data.lat,
      lng: parsed.data.lng,
      serviceArea: parsed.data.serviceArea,
      deliveryId: activeDelivery?.delivery_id || null,
      timestamp: new Date().toISOString(),
    },
    rooms
  );

  res.json({ updated: true, lat: parsed.data.lat, lng: parsed.data.lng });
});

router.patch('/preferred-cycle', (req, res) => {
  const schema = z.object({ preferredCycle: z.enum(['Weekly', 'Monthly']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Preferred cycle must be Weekly or Monthly' });
    return;
  }
  const config = getSystemConfig();
  if (config.settlement_cycle_policy !== 'Each rider chooses their preferred cycle') {
    res.status(403).json({ error: `Settlement cycle is controlled by company policy: ${config.settlement_cycle_policy}` });
    return;
  }
  const db = getDb();
  db.prepare('UPDATE riders SET preferred_cycle = ? WHERE rider_id = ?').run(parsed.data.preferredCycle, req.user!.entityId);
  recalculateAllLedgerRows();

  recordAudit({
    actorRole: 'RIDER',
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'RIDER_CYCLE_UPDATED',
    entityType: 'Rider',
    entityId: req.user!.entityId,
    details: { preferredCycle: parsed.data.preferredCycle },
    ipAddress: req.ip,
  });

  res.json({ preferredCycle: parsed.data.preferredCycle });
});

router.get('/offers', (req, res) => {
  const db = getDb();
  const riderId = req.user!.entityId;
  const config = getSystemConfig();
  const rider = db.prepare('SELECT commission_rate_override FROM riders WHERE rider_id = ?').get(riderId) as
    | { commission_rate_override: number | null }
    | undefined;

  const offers = db.prepare(`
    SELECT o.*, d.pickup_area, d.pickup_address, d.dropoff_area, d.dropoff_address,
      d.package_description, d.package_weight_kg, d.rider_earnings, d.status as delivery_status,
      b.name as business_name, b.commission_rate_override as business_override
    FROM delivery_offers o
    JOIN deliveries d ON d.delivery_id = o.delivery_id
    JOIN businesses b ON b.business_id = d.business_id
    WHERE o.rider_id = ?
    ORDER BY CASE o.status WHEN 'Pending' THEN 0 ELSE 1 END, o.id DESC
    LIMIT 40
  `).all(riderId) as Array<Record<string, unknown>>;

  const enriched = offers.map((o) => {
    const rate = resolveCommissionRate(config, rider?.commission_rate_override, o.business_override as number | null);
    const gross = Number(o.rider_earnings);
    const commission = Math.round(gross * rate * 100) / 100;
    const net = Math.round((gross - commission) * 100) / 100;
    const { business_override, ...safeOffer } = o;
    return {
      ...safeOffer,
      estimated_commission_rate: rate,
      estimated_company_commission: commission,
      estimated_rider_net: net,
    };
  });

  res.json({ offers: enriched });
});

function computeRiderWalletSummary(riderId: string) {
  const db = getDb();
  const rider = db
    .prepare('SELECT payout_preference, mpesa_phone_private FROM riders WHERE rider_id = ?')
    .get(riderId) as { payout_preference?: string; mpesa_phone_private?: string } | undefined;

  const credits = (
    db
      .prepare("SELECT ROUND(COALESCE(SUM(amount_kes), 0), 2) as total FROM rider_wallet_transactions WHERE rider_id = ? AND tx_type = 'EARNING_CREDIT' AND status = 'Completed'")
      .get(riderId) as { total: number }
  ).total;
  const withdrawn = (
    db
      .prepare("SELECT ROUND(COALESCE(SUM(amount_kes), 0), 2) as total FROM rider_wallet_transactions WHERE rider_id = ? AND tx_type = 'WITHDRAWAL' AND status = 'Completed'")
      .get(riderId) as { total: number }
  ).total;
  const remitted = (
    db
      .prepare("SELECT ROUND(COALESCE(SUM(amount_kes), 0), 2) as total FROM rider_wallet_transactions WHERE rider_id = ? AND tx_type = 'COMMISSION_REMITTANCE' AND status = 'Completed'")
      .get(riderId) as { total: number }
  ).total;

  const separateStats = db
    .prepare(`
      SELECT
        ROUND(COALESCE(SUM(eligible_earnings), 0), 2) as grossCollected,
        ROUND(COALESCE(SUM(company_commission), 0), 2) as totalCommission
      FROM deliveries
      WHERE rider_id = ? AND status IN ('Delivered', 'Completed') AND payment_mode = 'DIRECT_SEPARATE'
    `)
    .get(riderId) as { grossCollected: number; totalCommission: number };

  const walletAvailableKes = Math.max(0, Math.round((credits - withdrawn) * 100) / 100);
  const separateCommissionDueKes = Math.max(0, Math.round((separateStats.totalCommission - remitted) * 100) / 100);
  const walletTransactions = db
    .prepare('SELECT * FROM rider_wallet_transactions WHERE rider_id = ? ORDER BY id DESC LIMIT 50')
    .all(riderId);

  return {
    payoutPreference: rider?.payout_preference || 'ON_APP_WALLET',
    mpesaPhone: rider?.mpesa_phone_private || '',
    walletCreditsKes: credits,
    walletWithdrawnKes: withdrawn,
    walletAvailableKes,
    separateGrossCollectedKes: separateStats.grossCollected,
    separateCommissionTotalKes: separateStats.totalCommission,
    separateCommissionRemittedKes: remitted,
    separateCommissionDueKes,
    walletTransactions,
  };
}

router.patch('/payout-preference', (req, res) => {
  const schema = z.object({ payoutPreference: z.enum(['ON_APP_WALLET', 'DIRECT_SEPARATE']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Payout preference must be ON_APP_WALLET or DIRECT_SEPARATE' });
    return;
  }
  const db = getDb();
  const riderId = req.user!.entityId;
  db.prepare('UPDATE riders SET payout_preference = ? WHERE rider_id = ?').run(parsed.data.payoutPreference, riderId);

  recordAudit({
    actorRole: 'RIDER',
    actorId: riderId,
    actorName: req.user!.fullName,
    action: 'RIDER_PAYOUT_PREFERENCE_UPDATED',
    entityType: 'Rider',
    entityId: riderId,
    details: { payoutPreference: parsed.data.payoutPreference },
    ipAddress: req.ip,
  });

  res.json({
    payoutPreference: parsed.data.payoutPreference,
    wallet: computeRiderWalletSummary(riderId),
    message:
      parsed.data.payoutPreference === 'ON_APP_WALLET'
        ? 'Updated: Payments will credit your Coura In-App Wallet first (commission deducted automatically) so you can withdraw funds to M-Pesa anytime.'
        : 'Updated: Businesses will pay you directly/separately upon delivery and you will remit accumulated company commissions to Coura later.',
  });
});

router.post('/withdraw', (req, res) => {
  const schema = z.object({
    amountKes: z.number().min(50, 'Minimum withdrawal amount is KES 50'),
    mpesaPhone: z.string().min(9).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a valid withdrawal amount (min KES 50).' });
    return;
  }
  const db = getDb();
  const riderId = req.user!.entityId;
  const wallet = computeRiderWalletSummary(riderId);
  if (parsed.data.amountKes > wallet.walletAvailableKes) {
    res.status(400).json({
      error: `Requested withdrawal (KES ${parsed.data.amountKes}) exceeds your available On-App Wallet balance (KES ${wallet.walletAvailableKes}).`,
    });
    return;
  }

  const targetPhone = parsed.data.mpesaPhone?.trim() || wallet.mpesaPhone || '+254700000000';
  const ref = `COURA-WD-${Date.now().toString().slice(-6)}`;
  db.prepare(
    `INSERT INTO rider_wallet_transactions (rider_id, tx_type, amount_kes, mpesa_phone, mpesa_reference, status, notes)
     VALUES (?, 'WITHDRAWAL', ?, ?, ?, 'Completed', ?)`
  ).run(riderId, parsed.data.amountKes, targetPhone, ref, `M-Pesa B2C withdrawal to ${targetPhone}`);

  recordAudit({
    actorRole: 'RIDER',
    actorId: riderId,
    actorName: req.user!.fullName,
    action: 'RIDER_WALLET_WITHDRAWAL',
    entityType: 'RiderWallet',
    entityId: riderId,
    details: { amountKes: parsed.data.amountKes, mpesaPhone: targetPhone, mpesaReference: ref },
    ipAddress: req.ip,
  });

  emitNotification({
    targetRole: 'ADMIN',
    targetEntityId: 'HQ-BIANCA',
    eventType: 'WALLET_WITHDRAWAL',
    title: `Rider Wallet Withdrawal (${riderId})`,
    message: `${req.user!.fullName} withdrew KES ${parsed.data.amountKes} to M-Pesa (Ref: ${ref}).`,
  });

  res.status(201).json({
    reference: ref,
    amountKes: parsed.data.amountKes,
    wallet: computeRiderWalletSummary(riderId),
    message: `Withdrew KES ${parsed.data.amountKes} to ${targetPhone} (M-Pesa Ref: ${ref}).`,
  });
});

router.post('/remit-commission', (req, res) => {
  const schema = z.object({
    amountKes: z.number().min(10, 'Minimum commission remittance is KES 10'),
    mpesaReference: z.string().min(4, 'Please enter your M-Pesa Paybill/Till transaction reference'),
    notes: z.string().max(200).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Provide valid remittance amount and M-Pesa reference.' });
    return;
  }
  const db = getDb();
  const riderId = req.user!.entityId;
  const wallet = computeRiderWalletSummary(riderId);
  if (wallet.separateCommissionDueKes <= 0) {
    res.status(400).json({ error: 'You have KES 0 pending commission balance to remit.' });
    return;
  }
  if (parsed.data.amountKes > wallet.separateCommissionDueKes + 0.01) {
    res.status(400).json({
      error: `Remittance (KES ${parsed.data.amountKes}) exceeds your pending commission due (KES ${wallet.separateCommissionDueKes}).`,
    });
    return;
  }

  const ref = parsed.data.mpesaReference.trim().toUpperCase();
  db.prepare(
    `INSERT INTO rider_wallet_transactions (rider_id, tx_type, amount_kes, mpesa_phone, mpesa_reference, status, notes)
     VALUES (?, 'COMMISSION_REMITTANCE', ?, ?, ?, 'Completed', ?)`
  ).run(
    riderId,
    parsed.data.amountKes,
    wallet.mpesaPhone,
    ref,
    parsed.data.notes?.trim() || 'Rider remitted accumulated commission from separate/direct delivery payments'
  );

  const updatedWallet = computeRiderWalletSummary(riderId);
  if (updatedWallet.separateCommissionDueKes <= 0) {
    db.prepare(
      `UPDATE deliveries SET commission_remitted = 1 WHERE rider_id = ? AND payment_mode = 'DIRECT_SEPARATE' AND status IN ('Delivered', 'Completed')`
    ).run(riderId);
  }

  recordAudit({
    actorRole: 'RIDER',
    actorId: riderId,
    actorName: req.user!.fullName,
    action: 'RIDER_COMMISSION_REMITTED',
    entityType: 'RiderWallet',
    entityId: riderId,
    details: { amountKes: parsed.data.amountKes, mpesaReference: ref, remainingDue: updatedWallet.separateCommissionDueKes },
    ipAddress: req.ip,
  });

  emitNotification({
    targetRole: 'ADMIN',
    targetEntityId: 'HQ-BIANCA',
    eventType: 'COMMISSION_REMITTED',
    title: `Commission Remitted by ${req.user!.fullName} (${riderId})`,
    message: `Remitted KES ${parsed.data.amountKes} via M-Pesa Ref ${ref}. Remaining due: KES ${updatedWallet.separateCommissionDueKes}.`,
  });

  res.status(201).json({
    reference: ref,
    amountKes: parsed.data.amountKes,
    wallet: updatedWallet,
    message: `Commission remittance of KES ${parsed.data.amountKes} recorded (Ref: ${ref}).`,
  });
});

router.get('/earnings', (req, res) => {
  const db = getDb();
  const riderId = req.user!.entityId;
  const config = getSystemConfig();

  const summary = db.prepare(`
    SELECT
      COUNT(*) as totalLogged,
      SUM(CASE WHEN status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as completed,
      SUM(CASE WHEN status IN ('Failed', 'Cancelled') THEN 1 ELSE 0 END) as failedCancelled,
      ROUND(COALESCE(SUM(eligible_earnings), 0), 2) as eligibleEarnings,
      ROUND(COALESCE(SUM(company_commission), 0), 2) as companyCommission,
      ROUND(COALESCE(SUM(rider_net), 0), 2) as riderNet
    FROM deliveries WHERE rider_id = ?
  `).get(riderId);

  const ledger = db.prepare(`
    SELECT d.delivery_id, d.delivery_date, d.status, d.allocation_mode,
      b.name as business_name, d.pickup_area, d.dropoff_area, d.distance_km,
      d.rider_earnings, d.eligible_earnings, d.commission_rate_snapshot,
      d.company_commission, d.rider_net, d.settlement_period, sp.status as period_status,
      d.payment_mode, d.payment_status, d.business_payment_confirmed, d.business_payment_ref,
      d.rider_payment_confirmed, d.commission_remitted
    FROM deliveries d
    JOIN businesses b ON b.business_id = d.business_id
    LEFT JOIN settlement_periods sp ON sp.period_code = d.settlement_period
    WHERE d.rider_id = ?
    ORDER BY d.delivery_date DESC, d.delivery_id DESC
  `).all(riderId);

  const periods = db.prepare(`
    SELECT d.settlement_period as period_code, sp.period_type, sp.status, sp.mpesa_reference, sp.paid_at,
      COUNT(*) as deliveries,
      SUM(CASE WHEN d.status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as completed,
      ROUND(COALESCE(SUM(d.eligible_earnings), 0), 2) as eligible_earnings,
      ROUND(COALESCE(SUM(d.company_commission), 0), 2) as company_commission,
      ROUND(COALESCE(SUM(d.rider_net), 0), 2) as rider_net
    FROM deliveries d
    LEFT JOIN settlement_periods sp ON sp.period_code = d.settlement_period
    WHERE d.rider_id = ?
    GROUP BY d.settlement_period
    ORDER BY d.settlement_period DESC
  `).all(riderId);

  const payments = db.prepare('SELECT * FROM settlement_payments WHERE rider_id = ? ORDER BY id DESC').all(riderId);
  const adjustments = db.prepare('SELECT * FROM financial_adjustments WHERE rider_id = ? ORDER BY id DESC').all(riderId);
  const wallet = computeRiderWalletSummary(riderId);

  res.json({
    summary,
    wallet,
    collectionMethod: config.commission_collection,
    settlementAction:
      wallet.payoutPreference === 'ON_APP_WALLET'
        ? 'Paid on Coura App Wallet first (commission auto-deducted) - withdraw funds to M-Pesa anytime'
        : 'Paid separately/directly upon delivery - send accumulated commissions to Coura via M-Pesa Paybill',
    ledger,
    periods,
    payments,
    adjustments,
  });
});

router.get('/statements/download', (req, res) => {
  const db = getDb();
  const riderId = req.user!.entityId;
  const format = String(req.query.format || 'csv').toLowerCase();
  const rider = db.prepare('SELECT rider_id, name, vehicle_plate, service_area FROM riders WHERE rider_id = ?').get(riderId) as {
    rider_id: string;
    name: string;
    vehicle_plate: string;
    service_area: string;
  };
  const wallet = computeRiderWalletSummary(riderId);
  const rows = db
    .prepare(
      `SELECT d.delivery_id, d.delivery_date, b.name as business_name, d.pickup_area, d.dropoff_area,
              d.distance_km, d.status, d.payment_mode, d.payment_status, d.business_payment_ref,
              d.eligible_earnings, d.company_commission, d.rider_net
       FROM deliveries d
       JOIN businesses b ON b.business_id = d.business_id
       WHERE d.rider_id = ?
       ORDER BY d.delivery_date DESC, d.delivery_id DESC`
    )
    .all(riderId) as Array<Record<string, any>>;

  const headers = [
    'Delivery ID',
    'Date',
    'Business',
    'Route',
    'Distance (km)',
    'Delivery Status',
    'Payment Mode',
    'Payment Status',
    'Ref',
    'Gross (KES)',
    'Commission (KES)',
    'Rider Net (KES)',
  ];
  const tableRows = rows.map((r) => [
    r.delivery_id,
    r.delivery_date,
    r.business_name,
    `${r.pickup_area} -> ${r.dropoff_area}`,
    r.distance_km || 0,
    r.status,
    r.payment_mode === 'DIRECT_SEPARATE' ? 'Separate / Direct' : 'On-App Wallet',
    r.payment_status,
    r.business_payment_ref || '-',
    r.eligible_earnings,
    r.company_commission,
    r.rider_net,
  ]);

  if (format === 'html') {
    const totalNet = rows.reduce((acc, r) => acc + Number(r.rider_net || 0), 0);
    const totalComm = rows.reduce((acc, r) => acc + Number(r.company_commission || 0), 0);
    const html = buildStatementHtml({
      title: 'Rider Earnings & Payment Statement',
      subtitle: `${rider.vehicle_plate} | ${rider.service_area}`,
      accountName: rider.name,
      accountId: rider.rider_id,
      kpis: [
        { label: 'Total Net Earned', value: formatKesPlain(totalNet) },
        { label: 'Total Commission', value: formatKesPlain(totalComm) },
        { label: 'On-App Wallet Available', value: formatKesPlain(wallet.walletAvailableKes) },
        { label: 'Commission Due (Direct Pay)', value: formatKesPlain(wallet.separateCommissionDueKes) },
      ],
      headers,
      rows: tableRows,
    });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="Coura-Rider-Statement-${riderId}.html"`);
    res.send(html);
    return;
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="Coura-Rider-Statement-${riderId}.csv"`);
  res.send(buildStatementCsv(headers, tableRows));
});

export default router;
