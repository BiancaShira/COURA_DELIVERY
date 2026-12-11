import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database';
import { requireAuth, requireRole, requirePermission } from '../services/auth';
import { recordAudit } from '../services/audit';
import { getSystemConfig } from '../services/commission';
import { simulateMpesaTransaction } from '../services/mpesa';
import { emitNotification, broadcastEvent } from '../services/notifications';

const router = Router();
// Detailed finance ledger & statements: Bianca (ADMIN) and Branham (STAFF_BRANHAM) ONLY!
// Patricia (STAFF_PATRICIA) uses /api/admin/finance-overview for high-level summary only.
router.use(requireAuth, requirePermission('canViewFinanceDetailed'));

router.get('/ledger', (req, res) => {
  const db = getDb();
  const { status, riderId, businessId, allocationMode, period, dateFrom, dateTo, format } = req.query;
  const clauses: string[] = [];
  const params: string[] = [];

  if (status && typeof status === 'string' && status !== 'ALL') {
    clauses.push('d.status = ?');
    params.push(status);
  }
  if (riderId && typeof riderId === 'string' && riderId !== 'ALL') {
    clauses.push('d.rider_id = ?');
    params.push(riderId);
  }
  if (businessId && typeof businessId === 'string' && businessId !== 'ALL') {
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

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db.prepare(`
    SELECT d.delivery_id, d.delivery_date, d.business_id, b.name as business_name,
      d.rider_id, r.name as rider_name, d.allocation_mode, d.status,
      d.pickup_area, d.dropoff_area,
      d.rider_earnings, d.eligible_earnings, d.commission_rate_snapshot,
      d.company_commission, d.rider_net, d.iso_week, d.month_key, d.settlement_period,
      sp.status as period_status
    FROM deliveries d
    JOIN businesses b ON b.business_id = d.business_id
    LEFT JOIN riders r ON r.rider_id = d.rider_id
    LEFT JOIN settlement_periods sp ON sp.period_code = d.settlement_period
    ${where}
    ORDER BY d.delivery_date DESC, d.delivery_id DESC
  `).all(...params) as Array<Record<string, unknown>>;

  interface LedgerTotals {
    count: number;
    completedCount: number;
    grossEarnings: number;
    eligibleEarnings: number;
    companyCommission: number;
    riderNet: number;
  }
  const totals = rows.reduce<LedgerTotals>(
    (acc, r) => ({
      count: acc.count + 1,
      completedCount: acc.completedCount + (r.status === 'Delivered' || r.status === 'Completed' ? 1 : 0),
      grossEarnings: Math.round((acc.grossEarnings + Number(r.rider_earnings || 0)) * 100) / 100,
      eligibleEarnings: Math.round((acc.eligibleEarnings + Number(r.eligible_earnings || 0)) * 100) / 100,
      companyCommission: Math.round((acc.companyCommission + Number(r.company_commission || 0)) * 100) / 100,
      riderNet: Math.round((acc.riderNet + Number(r.rider_net || 0)) * 100) / 100,
    }),
    { count: 0, completedCount: 0, grossEarnings: 0, eligibleEarnings: 0, companyCommission: 0, riderNet: 0 }
  );

  if (format === 'csv') {
    const header = [
      'Date', 'Delivery ID', 'Business ID', 'Business Name', 'Rider ID', 'Rider Name',
      'Allocation Mode', 'Status', 'Gross Earnings (KES)', 'Eligible Earnings (KES)',
      'Commission Rate', 'Company Commission (KES)', 'Rider Net (KES)', 'ISO Week', 'Month', 'Settlement Period',
    ].join(',');
    const lines = rows.map((r) =>
      [
        r.delivery_date, r.delivery_id, r.business_id, `"${r.business_name}"`, r.rider_id || '', `"${r.rider_name || ''}"`,
        r.allocation_mode, r.status, r.rider_earnings, r.eligible_earnings,
        r.commission_rate_snapshot, r.company_commission, r.rider_net, r.iso_week, r.month_key, r.settlement_period,
      ].join(',')
    );
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="nairobi-courier-commission-ledger.csv"');
    res.send([header, ...lines].join('\n'));
    return;
  }

  const periods = db.prepare('SELECT period_code, period_type, status FROM settlement_periods ORDER BY period_code DESC').all();
  res.json({ rows, totals, periods, config: getSystemConfig() });
});

router.get('/settlements', (_req, res) => {
  const db = getDb();
  const config = getSystemConfig();
  const isDeduct = config.commission_collection.startsWith('Deduct');
  const settlementAction = isDeduct ? 'Pay rider net amount' : 'Rider remits commission to company';

  const riderStatements = db.prepare(`
    SELECT r.rider_id, r.name as rider_name, r.service_area, r.status as rider_status, r.preferred_cycle,
      COUNT(d.delivery_id) as deliveries_logged,
      SUM(CASE WHEN d.status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as completed,
      SUM(CASE WHEN d.status IN ('Failed', 'Cancelled') THEN 1 ELSE 0 END) as failed_cancelled,
      ROUND(COALESCE(SUM(d.eligible_earnings), 0), 2) as eligible_earnings,
      ROUND(COALESCE(SUM(d.company_commission), 0), 2) as company_commission,
      ROUND(COALESCE(SUM(d.rider_net), 0), 2) as rider_net,
      ROUND(COALESCE((SELECT SUM(amount_kes) FROM financial_adjustments fa WHERE fa.rider_id = r.rider_id), 0), 2) as adjustments_total
    FROM riders r
    LEFT JOIN deliveries d ON d.rider_id = r.rider_id
    GROUP BY r.rider_id
    ORDER BY r.rider_id ASC
  `).all() as Array<Record<string, unknown>>;

  const periods = db.prepare(`
    SELECT sp.*,
      SUM(CASE WHEN d.status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as completed_deliveries,
      ROUND(COALESCE(SUM(d.eligible_earnings), 0), 2) as eligible_earnings,
      ROUND(COALESCE(SUM(d.company_commission), 0), 2) as company_commission,
      ROUND(COALESCE(SUM(d.rider_net), 0), 2) as rider_net
    FROM settlement_periods sp
    LEFT JOIN deliveries d ON d.settlement_period = sp.period_code
    GROUP BY sp.period_code
    ORDER BY sp.period_code ASC
  `).all() as Array<Record<string, unknown>>;

  const ledgerCommissionTotal = (
    db.prepare('SELECT ROUND(COALESCE(SUM(company_commission), 0), 2) as total FROM deliveries').get() as { total: number }
  ).total;
  const periodCommissionTotal = Math.round(periods.reduce((s, p) => s + Number(p.company_commission || 0), 0) * 100) / 100;
  const reconciliationOk = Math.abs(periodCommissionTotal - ledgerCommissionTotal) < 0.01;

  const payments = db.prepare(`
    SELECT sp.*, r.name as rider_name
    FROM settlement_payments sp
    JOIN riders r ON r.rider_id = sp.rider_id
    ORDER BY sp.id DESC
    LIMIT 100
  `).all();

  const adjustments = db.prepare(`
    SELECT fa.*, r.name as rider_name
    FROM financial_adjustments fa
    JOIN riders r ON r.rider_id = fa.rider_id
    ORDER BY fa.id DESC
  `).all();

  res.json({
    commissionCollection: config.commission_collection,
    settlementAction,
    riderStatements: riderStatements.map((r) => ({ ...r, settlement_action: settlementAction })),
    periods,
    reconciliation: {
      ledgerCommissionTotal,
      periodCommissionTotal,
      status: reconciliationOk ? 'OK' : 'MISMATCH',
    },
    payments,
    adjustments,
  });
});

router.get('/statements/:riderId', (req, res) => {
  const db = getDb();
  const riderId = String(req.params.riderId);
  const { period } = req.query;
  const rider = db.prepare('SELECT * FROM riders WHERE rider_id = ?').get(riderId);
  if (!rider) {
    res.status(404).json({ error: 'Rider not found' });
    return;
  }

  const clause = period && typeof period === 'string' && period !== 'ALL' ? 'AND d.settlement_period = ?' : '';
  const params = clause ? [riderId, String(period)] : [riderId];

  const deliveries = db.prepare(`
    SELECT d.*, b.name as business_name
    FROM deliveries d
    JOIN businesses b ON b.business_id = d.business_id
    WHERE d.rider_id = ? ${clause}
    ORDER BY d.delivery_date DESC, d.delivery_id DESC
  `).all(...params);

  const payments = db.prepare('SELECT * FROM settlement_payments WHERE rider_id = ? ORDER BY id DESC').all(riderId);
  const adjustments = db.prepare('SELECT * FROM financial_adjustments WHERE rider_id = ? ORDER BY id DESC').all(riderId);

  res.json({ rider, deliveries, payments, adjustments, config: getSystemConfig() });
});

router.post('/periods', requireRole('ADMIN'), (req, res) => {
  const schema = z.object({
    periodCode: z.string().regex(/^\d{4}-(W\d{2}|\d{2})$/, 'Use YYYY-W## (Weekly) or YYYY-MM (Monthly)'),
    periodType: z.enum(['Weekly', 'Monthly']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid period code' });
    return;
  }
  const db = getDb();
  db.prepare(`INSERT OR IGNORE INTO settlement_periods (period_code, period_type, status) VALUES (?, ?, 'Pending')`).run(
    parsed.data.periodCode,
    parsed.data.periodType
  );
  recordAudit({
    actorRole: 'ADMIN',
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'SETTLEMENT_PERIOD_CREATED',
    entityType: 'SettlementPeriod',
    entityId: parsed.data.periodCode,
    details: parsed.data,
    ipAddress: req.ip,
  });
  res.status(201).json({ period: db.prepare('SELECT * FROM settlement_periods WHERE period_code = ?').get(parsed.data.periodCode) });
});

router.post('/periods/:periodCode/approve', requireRole('ADMIN'), (req, res) => {
  const db = getDb();
  const periodCode = String(req.params.periodCode);
  const period = db.prepare('SELECT * FROM settlement_periods WHERE period_code = ?').get(periodCode) as
    | { period_code: string; status: string }
    | undefined;
  if (!period) {
    res.status(404).json({ error: 'Settlement period not found' });
    return;
  }
  if (period.status === 'Paid') {
    res.status(409).json({ error: 'Settlement period is already Paid' });
    return;
  }

  db.prepare(
    `UPDATE settlement_periods SET status = 'Approved', approved_by = ?, approved_at = datetime('now') WHERE period_code = ?`
  ).run(req.user!.entityId, periodCode);

  recordAudit({
    actorRole: 'ADMIN',
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'SETTLEMENT_APPROVED',
    entityType: 'SettlementPeriod',
    entityId: periodCode,
    details: { periodCode },
    ipAddress: req.ip,
  });

  broadcastEvent('settlement:updated', { periodCode, status: 'Approved' });
  res.json({ period: db.prepare('SELECT * FROM settlement_periods WHERE period_code = ?').get(periodCode) });
});

router.post('/periods/:periodCode/pay', requireRole('ADMIN'), (req, res) => {
  const schema = z.object({
    paymentMethod: z.enum(['M-Pesa B2C', 'M-Pesa Paybill', 'Bank Transfer']).default('M-Pesa B2C'),
    notes: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  const method = parsed.success ? parsed.data.paymentMethod : 'M-Pesa B2C';
  const notes = parsed.success ? parsed.data.notes : undefined;

  const db = getDb();
  const periodCode = String(req.params.periodCode);
  const period = db.prepare('SELECT * FROM settlement_periods WHERE period_code = ?').get(periodCode) as
    | { period_code: string; status: string }
    | undefined;
  if (!period) {
    res.status(404).json({ error: 'Settlement period not found' });
    return;
  }
  if (period.status === 'Paid') {
    res.status(409).json({ error: 'Settlement period has already been paid and recorded.' });
    return;
  }

  const config = getSystemConfig();
  const isDeduct = config.commission_collection.startsWith('Deduct');
  const direction: 'Company->Rider' | 'Rider->Company' = isDeduct ? 'Company->Rider' : 'Rider->Company';

  const riderTotals = db.prepare(`
    SELECT d.rider_id, r.name, r.mpesa_phone_private,
      ROUND(SUM(d.eligible_earnings), 2) as gross_eligible,
      ROUND(SUM(d.company_commission), 2) as commission_amount,
      ROUND(SUM(d.rider_net), 2) as net_amount
    FROM deliveries d
    JOIN riders r ON r.rider_id = d.rider_id
    WHERE d.settlement_period = ? AND d.status IN ('Delivered', 'Completed')
    GROUP BY d.rider_id
  `).all(periodCode) as Array<{
    rider_id: string;
    name: string;
    mpesa_phone_private: string;
    gross_eligible: number;
    commission_amount: number;
    net_amount: number;
  }>;

  const receipts = [];
  const insertPay = db.prepare(`
    INSERT INTO settlement_payments (
      period_code, rider_id, direction, gross_eligible, commission_amount, net_amount,
      amount_settled, payment_method, mpesa_reference, status, recorded_by, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Paid', ?, ?)
  `);

  for (const rt of riderTotals) {
    const amountSettled = isDeduct ? rt.net_amount : rt.commission_amount;
    const tx = simulateMpesaTransaction({
      phone: rt.mpesa_phone_private,
      amountKes: amountSettled,
      direction,
      periodCode,
      riderId: rt.rider_id,
    });
    insertPay.run(
      periodCode,
      rt.rider_id,
      direction,
      rt.gross_eligible,
      rt.commission_amount,
      rt.net_amount,
      amountSettled,
      method,
      tx.mpesaReference,
      req.user!.entityId,
      notes || tx.message
    );
    receipts.push({ riderId: rt.rider_id, riderName: rt.name, ...tx });

    emitNotification({
      targetRole: 'RIDER',
      targetEntityId: rt.rider_id,
      eventType: 'SETTLEMENT_PAID',
      title: `Settlement Paid for ${periodCode}`,
      message: isDeduct
        ? `KES ${rt.net_amount.toLocaleString()} net earnings sent via ${method}. Ref: ${tx.mpesaReference} (Commission KES ${rt.commission_amount.toLocaleString()}).`
        : `Commission remittance of KES ${rt.commission_amount.toLocaleString()} for ${periodCode} confirmed. Ref: ${tx.mpesaReference}.`,
    });
  }

  const batchRef = receipts[0]?.mpesaReference || `BATCH-${periodCode}`;
  db.prepare(
    `UPDATE settlement_periods
     SET status = 'Paid',
         approved_by = COALESCE(approved_by, ?),
         approved_at = COALESCE(approved_at, datetime('now')),
         paid_at = datetime('now'),
         payment_method = ?,
         mpesa_reference = ?,
         notes = ?
     WHERE period_code = ?`
  ).run(req.user!.entityId, method, batchRef, notes || `${receipts.length} rider transactions settled`, periodCode);

  recordAudit({
    actorRole: 'ADMIN',
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'SETTLEMENT_PAID',
    entityType: 'SettlementPeriod',
    entityId: periodCode,
    details: { paymentMethod: method, direction, ridersSettled: receipts.length, batchRef },
    ipAddress: req.ip,
  });

  broadcastEvent('settlement:updated', { periodCode, status: 'Paid' });
  res.json({ periodCode, status: 'Paid', receipts });
});

router.post('/adjustments', requireRole('ADMIN'), (req, res) => {
  const schema = z.object({
    riderId: z.string().min(3),
    deliveryId: z.string().optional().nullable(),
    periodCode: z.string().optional().nullable(),
    adjustmentType: z.enum(['Bonus', 'Deduction', 'Dispute Credit', 'Commission Adjustment']),
    amountKes: z.number(),
    reason: z.string().min(3),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Complete all adjustment fields', issues: parsed.error.issues });
    return;
  }
  const db = getDb();
  const d = parsed.data;
  const result = db.prepare(`
    INSERT INTO financial_adjustments (rider_id, delivery_id, period_code, adjustment_type, amount_kes, reason, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(d.riderId, d.deliveryId || null, d.periodCode || null, d.adjustmentType, d.amountKes, d.reason, req.user!.entityId);

  recordAudit({
    actorRole: 'ADMIN',
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'FINANCIAL_ADJUSTMENT_CREATED',
    entityType: 'FinancialAdjustment',
    entityId: String(result.lastInsertRowid),
    details: d,
    ipAddress: req.ip,
  });

  emitNotification({
    targetRole: 'RIDER',
    targetEntityId: d.riderId,
    eventType: 'FINANCIAL_ADJUSTMENT',
    title: `Statement Adjustment: ${d.adjustmentType}`,
    message: `KES ${d.amountKes >= 0 ? '+' : ''}${d.amountKes} recorded by HQ Finance (${d.reason}).`,
    deliveryId: d.deliveryId || null,
  });

  res.status(201).json({ adjustment: db.prepare('SELECT * FROM financial_adjustments WHERE id = ?').get(result.lastInsertRowid) });
});

export default router;
