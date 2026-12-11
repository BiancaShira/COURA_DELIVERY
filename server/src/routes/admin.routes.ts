import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database';
import {
  requireAuth,
  requireRole,
  requirePermission,
  HQ_ROLES,
  hashPassword,
  resolveUserPermissions,
  StaffPermissions,
  UserRole,
} from '../services/auth';
import { recordAudit } from '../services/audit';
import { compute12MonthProjection, getSystemConfig, recalculateAllLedgerRows } from '../services/commission';
import { emitNotification, broadcastEvent } from '../services/notifications';
import {
  calculateDistancePrice,
  getDistancePricingConfig,
  NAIROBI_CBD_CENTER,
} from '../services/pricing';

const router = Router();
router.use(requireAuth, requireRole(...HQ_ROLES));

router.get('/dashboard', (_req, res) => {
  const db = getDb();
  const config = getSystemConfig();
  const projection = compute12MonthProjection(config);

  const riderCounts = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status = 'Approved' THEN 1 ELSE 0 END) as approved,
      SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) as pending,
      SUM(CASE WHEN status = 'Approved' AND availability = 'Available' THEN 1 ELSE 0 END) as available,
      SUM(CASE WHEN status = 'Approved' AND availability = 'Busy' THEN 1 ELSE 0 END) as busy,
      SUM(CASE WHEN status = 'Approved' AND availability = 'Offline' THEN 1 ELSE 0 END) as offline
    FROM riders
  `).get() as Record<string, number>;

  const businessCounts = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status = 'Approved' THEN 1 ELSE 0 END) as approved,
      SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) as pending
    FROM businesses
  `).get() as Record<string, number>;

  const deliveryStats = db.prepare(`
    SELECT
      COUNT(*) as totalLogged,
      SUM(CASE WHEN status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as completed,
      SUM(CASE WHEN status IN ('In Transit', 'In transit') THEN 1 ELSE 0 END) as inTransit,
      SUM(CASE WHEN status = 'Order Picked' THEN 1 ELSE 0 END) as orderPicked,
      SUM(CASE WHEN status IN ('Order Assigned', 'Assigned') THEN 1 ELSE 0 END) as assigned,
      SUM(CASE WHEN status IN ('Awaiting Rider Approval', 'Pending Offer') THEN 1 ELSE 0 END) as pendingOffer,
      SUM(CASE WHEN status = 'Offer Declined' THEN 1 ELSE 0 END) as offerDeclined,
      SUM(CASE WHEN status = 'Failed' THEN 1 ELSE 0 END) as failed,
      SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END) as cancelled,
      SUM(CASE WHEN allocation_mode = 'Business-selected' THEN 1 ELSE 0 END) as businessSelected,
      SUM(CASE WHEN allocation_mode = 'Auto-allocated' THEN 1 ELSE 0 END) as autoAllocated,
      SUM(CASE WHEN allocation_mode = 'Admin-assigned' THEN 1 ELSE 0 END) as adminAssigned,
      ROUND(COALESCE(SUM(eligible_earnings), 0), 2) as totalEligibleEarnings,
      ROUND(COALESCE(SUM(company_commission), 0), 2) as totalCompanyCommission,
      ROUND(COALESCE(SUM(rider_net), 0), 2) as totalRiderNet
    FROM deliveries
  `).get() as Record<string, number>;

  const periodRollups = db.prepare(`
    SELECT sp.period_code, sp.status,
      ROUND(COALESCE(SUM(d.company_commission), 0), 2) as commission
    FROM settlement_periods sp
    LEFT JOIN deliveries d ON d.settlement_period = sp.period_code AND d.status IN ('Delivered', 'Completed')
    GROUP BY sp.period_code
  `).all() as Array<{ period_code: string; status: string; commission: number }>;

  let commissionSettled = 0;
  let commissionOutstanding = 0;
  for (const p of periodRollups) {
    if (p.status === 'Paid') commissionSettled += p.commission;
    else commissionOutstanding += p.commission;
  }

  const areaDistribution = db.prepare(`
    SELECT pickup_area as area,
      COUNT(*) as deliveries,
      SUM(CASE WHEN status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as completed,
      ROUND(COALESCE(SUM(company_commission), 0), 2) as commission
    FROM deliveries
    GROUP BY pickup_area
    ORDER BY deliveries DESC
  `).all();

  const riderLeaderboard = db.prepare(`
    SELECT r.rider_id, r.name, r.service_area, r.availability, r.rating,
      COUNT(d.delivery_id) as totalDeliveries,
      SUM(CASE WHEN d.status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as completed,
      ROUND(COALESCE(SUM(d.eligible_earnings), 0), 2) as eligibleEarnings,
      ROUND(COALESCE(SUM(d.company_commission), 0), 2) as commission,
      ROUND(COALESCE(SUM(d.rider_net), 0), 2) as riderNet
    FROM riders r
    LEFT JOIN deliveries d ON d.rider_id = r.rider_id
    WHERE r.status = 'Approved'
    GROUP BY r.rider_id
    ORDER BY eligibleEarnings DESC
  `).all();

  const businessActivity = db.prepare(`
    SELECT b.business_id, b.name, b.category, b.area, b.kra_pin,
      COUNT(d.delivery_id) as totalDeliveries,
      SUM(CASE WHEN d.status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as completed,
      SUM(CASE WHEN d.allocation_mode = 'Business-selected' THEN 1 ELSE 0 END) as preferredRequests,
      ROUND(COALESCE(SUM(d.eligible_earnings), 0), 2) as totalSpend,
      ROUND(COALESCE(SUM(d.company_commission), 0), 2) as commissionGenerated
    FROM businesses b
    LEFT JOIN deliveries d ON d.business_id = b.business_id
    WHERE b.status = 'Approved'
    GROUP BY b.business_id
    ORDER BY totalDeliveries DESC
  `).all();

  const sectorBreakdown = db.prepare(`
    SELECT b.category as sector,
      COUNT(DISTINCT b.business_id) as businesses,
      COUNT(d.delivery_id) as totalDeliveries,
      SUM(CASE WHEN d.status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as delivered,
      ROUND(COALESCE(SUM(d.eligible_earnings), 0), 2) as revenueKes,
      ROUND(COALESCE(SUM(d.company_commission), 0), 2) as commissionKes,
      ROUND(COALESCE(AVG(CASE WHEN d.status IN ('Delivered', 'Completed') THEN d.eligible_earnings END), 0), 0) as avgOrderKes
    FROM businesses b
    LEFT JOIN deliveries d ON d.business_id = b.business_id
    WHERE b.status = 'Approved'
    GROUP BY b.category
    ORDER BY revenueKes DESC
  `).all();

  const recentAudit = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 12').all();

  const decisionsConfirmed = [
    config.commission_model_status,
    config.settlement_cycle_status,
    config.hosting_status,
    config.commission_collection_status,
  ].filter((s) => s === 'Confirmed').length;

  const totalLogged = deliveryStats.totalLogged || 0;
  const completed = deliveryStats.completed || 0;
  const completionRate = totalLogged > 0 ? completed / totalLogged : 0;
  const businessSelectedShare = totalLogged > 0 ? (deliveryStats.businessSelected || 0) / totalLogged : 0;
  const effectiveCommissionRate =
    deliveryStats.totalEligibleEarnings > 0
      ? deliveryStats.totalCompanyCommission / deliveryStats.totalEligibleEarnings
      : config.default_commission_rate;

  res.json({
    kpis: {
      approvedRiders: riderCounts.approved || 0,
      pendingRiders: riderCounts.pending || 0,
      availableRiders: riderCounts.available || 0,
      busyRiders: riderCounts.busy || 0,
      offlineRiders: riderCounts.offline || 0,
      approvedBusinesses: businessCounts.approved || 0,
      pendingBusinesses: businessCounts.pending || 0,
      deliveriesLogged: totalLogged,
      completedDeliveries: completed,
      completionRate,
      failedPlusCancelled: (deliveryStats.failed || 0) + (deliveryStats.cancelled || 0),
      businessSelectedShare,
      totalEligibleEarnings: deliveryStats.totalEligibleEarnings || 0,
      totalCompanyCommission: deliveryStats.totalCompanyCommission || 0,
      totalRiderNet: deliveryStats.totalRiderNet || 0,
      effectiveCommissionRate,
      commissionOutstanding: Math.round(commissionOutstanding * 100) / 100,
      commissionSettled: Math.round(commissionSettled * 100) / 100,
      projectedYear1Commission: projection.totals.companyCommission,
      decisionsConfirmed,
      hostingDecision: config.hosting_decision,
      commissionModel: config.commission_model,
      commissionCollection: config.commission_collection,
      currency: config.currency,
      launchCity: config.launch_city,
    },
    statusBreakdown: [
      { status: 'Delivered', count: completed },
      { status: 'In Transit', count: deliveryStats.inTransit || 0 },
      { status: 'Order Picked', count: deliveryStats.orderPicked || 0 },
      { status: 'Order Assigned', count: deliveryStats.assigned || 0 },
      { status: 'Awaiting Rider Approval', count: deliveryStats.pendingOffer || 0 },
      { status: 'Offer Declined', count: deliveryStats.offerDeclined || 0 },
      { status: 'Failed', count: deliveryStats.failed || 0 },
      { status: 'Cancelled', count: deliveryStats.cancelled || 0 },
    ],
    allocationBreakdown: [
      { mode: 'Auto-allocated', count: deliveryStats.autoAllocated || 0 },
      { mode: 'Business-selected', count: deliveryStats.businessSelected || 0 },
      { mode: 'Admin-assigned', count: deliveryStats.adminAssigned || 0 },
    ],
    areaDistribution,
    sectorBreakdown,
    riderLeaderboard,
    businessActivity,
    recentAudit,
  });
});

router.get('/registry', requirePermission('canOnboardBusinesses', 'canManageRiders'), (req, res) => {
  const db = getDb();
  const canManageRiders = req.user!.role === 'ADMIN' || Boolean(req.user!.permissions?.canManageRiders);
  const riders =
    canManageRiders
      ? db.prepare(`
          SELECT r.*, u.email, u.is_active as user_active,
            (SELECT COUNT(*) FROM deliveries d WHERE d.rider_id = r.rider_id AND d.status IN ('Order Assigned', 'Order Picked', 'In Transit', 'Assigned', 'In transit')) as active_jobs,
            (SELECT COUNT(*) FROM onboarding_documents od WHERE od.entity_type = 'RIDER' AND od.entity_id = r.rider_id) as total_docs,
            (SELECT COUNT(*) FROM onboarding_documents od WHERE od.entity_type = 'RIDER' AND od.entity_id = r.rider_id AND od.verification_status = 'Verified') as verified_docs,
            (SELECT COUNT(*) FROM onboarding_documents od WHERE od.entity_type = 'RIDER' AND od.entity_id = r.rider_id AND od.verification_status = 'Flagged') as flagged_docs
          FROM riders r
          LEFT JOIN users u ON u.id = r.user_id
          ORDER BY CASE r.status WHEN 'Pending' THEN 0 WHEN 'Under Review' THEN 1 WHEN 'Documents Verified' THEN 2 WHEN 'Changes Requested' THEN 3 WHEN 'Approved' THEN 4 ELSE 5 END, r.rider_id
        `).all()
      : [];

  const businesses = db.prepare(`
    SELECT b.*, u.email, u.is_active as user_active,
      (SELECT COUNT(*) FROM deliveries d WHERE d.business_id = b.business_id) as total_deliveries,
      (SELECT COUNT(*) FROM onboarding_documents od WHERE od.entity_type = 'BUSINESS' AND od.entity_id = b.business_id) as total_docs,
      (SELECT COUNT(*) FROM onboarding_documents od WHERE od.entity_type = 'BUSINESS' AND od.entity_id = b.business_id AND od.verification_status = 'Verified') as verified_docs,
      (SELECT COUNT(*) FROM onboarding_documents od WHERE od.entity_type = 'BUSINESS' AND od.entity_id = b.business_id AND od.verification_status = 'Flagged') as flagged_docs
    FROM businesses b
    LEFT JOIN users u ON u.id = b.user_id
    ORDER BY CASE b.status WHEN 'Pending' THEN 0 WHEN 'Under Review' THEN 1 WHEN 'Documents Verified' THEN 2 WHEN 'Changes Requested' THEN 3 WHEN 'Approved' THEN 4 ELSE 5 END, b.business_id
  `).all();

  res.json({ riders, businesses, canManageRiders, canDeleteAccounts: req.user!.role === 'ADMIN' });
});

// Full Detailed Onboarding Application Inspection (All details + Uploaded Certificates/Licences + Audit History)
router.get('/onboarding/:entityType/:entityId', requirePermission('canOnboardBusinesses', 'canManageRiders'), (req, res) => {
  const db = getDb();
  const entityType = String(req.params.entityType).toUpperCase();
  const entityId = String(req.params.entityId);
  const canManageRiders = req.user!.role === 'ADMIN' || Boolean(req.user!.permissions?.canManageRiders);

  if (entityType === 'RIDER' && !canManageRiders) {
    res.status(403).json({ error: 'Rider KYC document review is restricted to authorized Coura Admin staff.' });
    return;
  }

  const record =
    entityType === 'BUSINESS'
      ? db.prepare(`SELECT b.*, u.email FROM businesses b LEFT JOIN users u ON u.id = b.user_id WHERE b.business_id = ?`).get(entityId)
      : db.prepare(`SELECT r.*, u.email FROM riders r LEFT JOIN users u ON u.id = r.user_id WHERE r.rider_id = ?`).get(entityId);

  if (!record) {
    res.status(404).json({ error: 'Application not found' });
    return;
  }

  const documents = db.prepare(
    'SELECT * FROM onboarding_documents WHERE entity_type = ? AND entity_id = ? ORDER BY id ASC'
  ).all(entityType, entityId);

  const history = db.prepare(
    'SELECT * FROM audit_logs WHERE entity_id = ? ORDER BY id DESC LIMIT 20'
  ).all(entityId);

  res.json({ entityType, record, documents, history });
});

// Verify or Flag an individual uploaded document (Driving Licence, Business Reg Certificate, etc.)
router.patch('/onboarding/documents/:docId', requirePermission('canOnboardBusinesses', 'canManageRiders'), (req, res) => {
  const schema = z.object({
    verification_status: z.enum(['Pending', 'Verified', 'Flagged']),
    reviewer_note: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid document review payload' });
    return;
  }
  const db = getDb();
  const docId = Number(req.params.docId);
  const doc = db.prepare('SELECT * FROM onboarding_documents WHERE id = ?').get(docId) as
    | { id: number; entity_type: string; entity_id: string; doc_type: string }
    | undefined;
  if (!doc) {
    res.status(404).json({ error: 'Document not found' });
    return;
  }
  if (doc.entity_type === 'RIDER' && req.user!.role !== 'ADMIN') {
    res.status(403).json({ error: 'Rider KYC verification is restricted to Coura Admin (Bianca).' });
    return;
  }

  db.prepare(
    `UPDATE onboarding_documents
     SET verification_status = ?, reviewer_note = ?, verified_by = ?, verified_at = datetime('now')
     WHERE id = ?`
  ).run(parsed.data.verification_status, parsed.data.reviewer_note, req.user!.entityId, docId);

  // Auto-advance application workflow stage based on document verification status
  const docs = db.prepare('SELECT verification_status FROM onboarding_documents WHERE entity_type = ? AND entity_id = ?').all(
    doc.entity_type,
    doc.entity_id
  ) as Array<{ verification_status: string }>;
  const allVerified = docs.length > 0 && docs.every((d) => d.verification_status === 'Verified');
  const nextStage = allVerified ? 'Documents Verified' : 'Under Review';

  if (doc.entity_type === 'BUSINESS') {
    db.prepare(
      `UPDATE businesses SET status = ?, reviewed_by = ? WHERE business_id = ? AND status IN ('Pending', 'Under Review', 'Documents Verified', 'Changes Requested')`
    ).run(nextStage, req.user!.fullName, doc.entity_id);
  } else {
    db.prepare(
      `UPDATE riders SET status = ?, reviewed_by = ? WHERE rider_id = ? AND status IN ('Pending', 'Under Review', 'Documents Verified', 'Changes Requested')`
    ).run(nextStage, req.user!.fullName, doc.entity_id);
  }

  recordAudit({
    actorRole: req.user!.role,
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: `DOCUMENT_${parsed.data.verification_status.toUpperCase()}`,
    entityType: doc.entity_type === 'BUSINESS' ? 'Business' : 'Rider',
    entityId: doc.entity_id,
    details: { docId, docType: doc.doc_type, note: parsed.data.reviewer_note, stage: nextStage },
    ipAddress: req.ip,
  });

  res.json({
    document: db.prepare('SELECT * FROM onboarding_documents WHERE id = ?').get(docId),
    suggestedStage: nextStage,
  });
});

// Multi-Stage Onboarding Workflow Decision (Start Review -> Request Changes -> Final Approve -> Reject)
router.post('/onboarding/:entityType/:entityId/decision', requirePermission('canOnboardBusinesses', 'canManageRiders'), (req, res) => {
  const schema = z.object({
    action: z.enum(['START_REVIEW', 'REQUEST_CHANGES', 'APPROVE', 'REJECT']),
    notes: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid onboarding workflow action' });
    return;
  }

  const db = getDb();
  const entityType = String(req.params.entityType).toUpperCase();
  const entityId = String(req.params.entityId);

  if (entityType === 'RIDER' && req.user!.role !== 'ADMIN') {
    res.status(403).json({ error: 'Rider onboarding approval is restricted to Coura Admin (Bianca).' });
    return;
  }

  const docs = db.prepare('SELECT doc_type, verification_status FROM onboarding_documents WHERE entity_type = ? AND entity_id = ?').all(
    entityType,
    entityId
  ) as Array<{ doc_type: string; verification_status: string }>;

  if (parsed.data.action === 'APPROVE') {
    if (entityType === 'BUSINESS') {
      const certVerified = docs.some((d) => d.doc_type === 'Business Registration Certificate' && d.verification_status === 'Verified');
      if (!certVerified) {
        res.status(400).json({
          error: 'Workflow gate: You must inspect and mark the Business Registration Certificate as Verified before final approval.',
        });
        return;
      }
    } else {
      const dlVerified = docs.some((d) => d.doc_type === 'Driving Licence' && d.verification_status === 'Verified');
      const idVerified = docs.some((d) => d.doc_type === 'National ID' && d.verification_status === 'Verified');
      if (!dlVerified || !idVerified) {
        res.status(400).json({
          error: 'Workflow gate: Both the Driving Licence and National ID must be marked Verified before approving this rider.',
        });
        return;
      }
    }
  }

  if ((parsed.data.action === 'REQUEST_CHANGES' || parsed.data.action === 'REJECT') && !parsed.data.notes.trim()) {
    res.status(400).json({ error: 'Please provide clear reviewer notes explaining what needs to be corrected or why it was rejected.' });
    return;
  }

  const statusMap = {
    START_REVIEW: 'Under Review',
    REQUEST_CHANGES: 'Changes Requested',
    APPROVE: 'Approved',
    REJECT: 'Rejected',
  };
  const newStatus = statusMap[parsed.data.action];

  if (entityType === 'BUSINESS') {
    db.prepare(`UPDATE businesses SET status = ?, review_notes = ?, reviewed_by = ? WHERE business_id = ?`).run(
      newStatus,
      parsed.data.notes || `Reviewed by ${req.user!.fullName}`,
      req.user!.fullName,
      entityId
    );
  } else {
    db.prepare(
      `UPDATE riders SET status = ?, verified = ?, review_notes = ?, reviewed_by = ? WHERE rider_id = ?`
    ).run(
      newStatus,
      newStatus === 'Approved' ? 1 : 0,
      parsed.data.notes || `Reviewed by ${req.user!.fullName}`,
      req.user!.fullName,
      entityId
    );
  }

  recordAudit({
    actorRole: req.user!.role,
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: `ONBOARDING_${parsed.data.action}`,
    entityType: entityType === 'BUSINESS' ? 'Business' : 'Rider',
    entityId,
    details: { newStatus, notes: parsed.data.notes, verifiedDocs: docs.filter((d) => d.verification_status === 'Verified').length },
    ipAddress: req.ip,
  });

  emitNotification({
    targetRole: entityType === 'BUSINESS' ? 'BUSINESS' : 'RIDER',
    targetEntityId: entityId,
    eventType: 'ONBOARDING_UPDATE',
    title: `Onboarding Status: ${newStatus}`,
    message:
      newStatus === 'Approved'
        ? `Congratulations! Your Coura Deliveries account and documents have been verified and approved by ${req.user!.fullName}.`
        : parsed.data.notes || `Your onboarding application moved to ${newStatus}.`,
  });

  broadcastEvent('registry:updated', { type: entityType.toLowerCase(), entityId, status: newStatus });
  res.json({ status: newStatus, entityId });
});

const updateRiderSchema = z.object({
  status: z.enum(['Approved', 'Pending', 'Rejected', 'Suspended']).optional(),
  verified: z.boolean().optional(),
  availability: z.enum(['Available', 'Busy', 'Offline']).optional(),
  commissionRateOverride: z.number().min(0).max(0.5).nullable().optional(),
  preferredCycle: z.enum(['Weekly', 'Monthly']).optional(),
  serviceArea: z.string().min(2).optional(),
});

router.patch('/riders/:riderId', requireRole('ADMIN'), (req, res) => {
  const parsed = updateRiderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid rider update payload', issues: parsed.error.issues });
    return;
  }
  const db = getDb();
  const riderId = String(req.params.riderId);
  const existing = db.prepare('SELECT * FROM riders WHERE rider_id = ?').get(riderId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Rider not found' });
    return;
  }

  const d = parsed.data;
  const newStatus = d.status ?? (existing.status as string);
  const newVerified = d.verified !== undefined ? (d.verified ? 1 : 0) : newStatus === 'Approved' ? 1 : (existing.verified as number);
  const newAvail = d.availability ?? (existing.availability as string);
  const newOverride = d.commissionRateOverride !== undefined ? d.commissionRateOverride : (existing.commission_rate_override as number | null);
  const newCycle = d.preferredCycle ?? (existing.preferred_cycle as string);
  const newArea = d.serviceArea ?? (existing.service_area as string);

  db.prepare(
    `UPDATE riders
     SET status = ?, verified = ?, availability = ?, commission_rate_override = ?, preferred_cycle = ?, service_area = ?
     WHERE rider_id = ?`
  ).run(newStatus, newVerified, newAvail, newOverride, newCycle, newArea, riderId);

  if (d.commissionRateOverride !== undefined || d.preferredCycle !== undefined) {
    recalculateAllLedgerRows();
  }

  recordAudit({
    actorRole: 'ADMIN',
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: d.status && d.status !== existing.status ? `RIDER_${d.status.toUpperCase()}` : 'RIDER_UPDATED',
    entityType: 'Rider',
    entityId: riderId,
    details: d,
    ipAddress: req.ip,
  });

  if (d.status && d.status !== existing.status) {
    emitNotification({
      targetRole: 'RIDER',
      targetEntityId: riderId,
      eventType: 'ACCOUNT_STATUS',
      title: `Rider Account ${d.status}`,
      message:
        d.status === 'Approved'
          ? 'Your KYC verification has been approved! You can now go Available and accept Nairobi delivery offers.'
          : `Your rider account status was updated to ${d.status} by company administration.`,
    });
  }

  broadcastEvent('registry:updated', { type: 'rider', riderId });
  const updated = db.prepare('SELECT * FROM riders WHERE rider_id = ?').get(riderId);
  res.json({ rider: updated });
});

const updateBusinessSchema = z.object({
  status: z.enum(['Approved', 'Pending', 'Rejected', 'Suspended']).optional(),
  commissionRateOverride: z.number().min(0).max(0.5).nullable().optional(),
  area: z.string().min(2).optional(),
});

router.patch('/businesses/:businessId', requirePermission('canOnboardBusinesses'), (req, res) => {
  const parsed = updateBusinessSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid business update payload', issues: parsed.error.issues });
    return;
  }
  const db = getDb();
  const businessId = String(req.params.businessId);
  const existing = db.prepare('SELECT * FROM businesses WHERE business_id = ?').get(businessId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Business not found' });
    return;
  }

  const d = parsed.data;
  const newStatus = d.status ?? (existing.status as string);
  const newOverride = d.commissionRateOverride !== undefined ? d.commissionRateOverride : (existing.commission_rate_override as number | null);
  const newArea = d.area ?? (existing.area as string);

  db.prepare(
    `UPDATE businesses SET status = ?, commission_rate_override = ?, area = ? WHERE business_id = ?`
  ).run(newStatus, newOverride, newArea, businessId);

  if (d.commissionRateOverride !== undefined) {
    recalculateAllLedgerRows();
  }

  recordAudit({
    actorRole: 'ADMIN',
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: d.status && d.status !== existing.status ? `BUSINESS_${d.status.toUpperCase()}` : 'BUSINESS_UPDATED',
    entityType: 'Business',
    entityId: businessId,
    details: d,
    ipAddress: req.ip,
  });

  if (d.status && d.status !== existing.status) {
    emitNotification({
      targetRole: 'BUSINESS',
      targetEntityId: businessId,
      eventType: 'ACCOUNT_STATUS',
      title: `Business Account ${d.status}`,
      message:
        d.status === 'Approved'
          ? 'Your business account is approved! You can now request deliveries and browse the Nairobi Rider Directory.'
          : `Your business account status was updated to ${d.status} by company administration.`,
    });
  }

  broadcastEvent('registry:updated', { type: 'business', businessId });
  const updated = db.prepare('SELECT * FROM businesses WHERE business_id = ?').get(businessId);
  res.json({ business: updated });
});

router.get('/config', (_req, res) => {
  const config = getSystemConfig();
  const projection = compute12MonthProjection(config);
  res.json({ config, projection });
});

const updateConfigSchema = z.object({
  commission_model: z.enum(['Same percentage for all riders', 'Different rates per rider', 'Different rates by business']).optional(),
  commission_model_status: z.enum(['Open', 'Confirmed']).optional(),
  settlement_cycle_policy: z
    .enum(['Company chooses weekly or monthly', 'Each rider chooses their preferred cycle', 'Weekly only', 'Monthly only'])
    .optional(),
  settlement_cycle_status: z.enum(['Open', 'Confirmed']).optional(),
  company_cycle_choice: z.enum(['Weekly', 'Monthly']).optional(),
  hosting_decision: z
    .enum(['Company-owned cloud infrastructure', 'Physical servers at company premises', 'Company cloud with on-premises backup'])
    .optional(),
  hosting_status: z.enum(['Open', 'Confirmed']).optional(),
  commission_collection: z
    .enum(['Deduct from rider earnings and settle with company', 'Riders remit accumulated commission'])
    .optional(),
  commission_collection_status: z.enum(['Open', 'Confirmed']).optional(),
  default_commission_rate: z.number().min(0.01).max(0.5).optional(),
  working_days_per_month: z.number().int().min(15).max(31).optional(),
  active_scenario: z.enum(['Conservative', 'Base', 'Optimistic']).optional(),
  scenarios: z.record(z.object({
    ridersAtLaunch: z.number().min(1),
    monthlyRiderGrowth: z.number().min(0).max(1),
    deliveriesPerRiderPerDay: z.number().min(1),
    avgEarningsPerDelivery: z.number().min(50),
    completionRate: z.number().min(0.1).max(1),
  })).optional(),
});

router.put('/config', requireRole('ADMIN'), (req, res) => {
  const parsed = updateConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid configuration update', issues: parsed.error.issues });
    return;
  }
  const db = getDb();
  const cur = getSystemConfig();
  const d = parsed.data;
  const scenariosJson = d.scenarios ? JSON.stringify(d.scenarios) : cur.scenarios_json;

  db.prepare(`
    UPDATE system_config SET
      commission_model = ?,
      commission_model_status = ?,
      settlement_cycle_policy = ?,
      settlement_cycle_status = ?,
      company_cycle_choice = ?,
      hosting_decision = ?,
      hosting_status = ?,
      commission_collection = ?,
      commission_collection_status = ?,
      default_commission_rate = ?,
      working_days_per_month = ?,
      active_scenario = ?,
      scenarios_json = ?,
      updated_at = datetime('now'),
      updated_by = ?
    WHERE id = 1
  `).run(
    d.commission_model ?? cur.commission_model,
    d.commission_model_status ?? cur.commission_model_status,
    d.settlement_cycle_policy ?? cur.settlement_cycle_policy,
    d.settlement_cycle_status ?? cur.settlement_cycle_status,
    d.company_cycle_choice ?? cur.company_cycle_choice,
    d.hosting_decision ?? cur.hosting_decision,
    d.hosting_status ?? cur.hosting_status,
    d.commission_collection ?? cur.commission_collection,
    d.commission_collection_status ?? cur.commission_collection_status,
    d.default_commission_rate ?? cur.default_commission_rate,
    d.working_days_per_month ?? cur.working_days_per_month,
    d.active_scenario ?? cur.active_scenario,
    scenariosJson,
    req.user!.entityId
  );

  // Recalculate all ledger rows and settlement periods dynamically!
  recalculateAllLedgerRows();

  recordAudit({
    actorRole: 'ADMIN',
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'SYSTEM_CONFIG_UPDATED',
    entityType: 'SystemConfig',
    entityId: 'CONFIG-1',
    details: d,
    ipAddress: req.ip,
  });

  broadcastEvent('config:updated', { updatedBy: req.user!.entityId });
  const updatedConfig = getSystemConfig();
  res.json({ config: updatedConfig, projection: compute12MonthProjection(updatedConfig) });
});

// =========================================================================
// ADMIN DISTANCE-BASED PRICING MODEL (Prices Decided Dynamically on the App)
// =========================================================================
router.get('/pricing-model', (_req, res) => {
  const { model, tiers } = getDistancePricingConfig();
  const sysConfig = getSystemConfig();
  const sampleDistances = [2, 5, 10, 16, 28, 65, 150];
  const sampleQuotes = sampleDistances.map((km) => {
    const q = calculateDistancePrice({
      pickupLat: NAIROBI_CBD_CENTER.lat,
      pickupLng: NAIROBI_CBD_CENTER.lng,
      dropoffLat: NAIROBI_CBD_CENTER.lat,
      dropoffLng: NAIROBI_CBD_CENTER.lng,
      distanceKmOverride: km,
      weightKg: 2,
    });
    const commissionKes = Math.round(q.finalPriceKes * sysConfig.default_commission_rate * 100) / 100;
    return {
      distanceKm: km,
      finalPriceKes: q.finalPriceKes,
      matchedTierLabel: q.matchedTierLabel,
      companyCommissionKes: commissionKes,
      riderNetKes: Math.round((q.finalPriceKes - commissionKes) * 100) / 100,
    };
  });
  res.json({ model, tiers, defaultCommissionRate: sysConfig.default_commission_rate, sampleQuotes });
});

const pricingTierSchema = z.object({
  label: z.string().min(2),
  min_km: z.number().min(0),
  max_km: z.number().positive(),
  price_kes: z.number().min(50),
});

const updatePricingModelSchema = z.object({
  pricing_mode: z.enum(['TIERED', 'PER_KM']),
  base_fee_kes: z.number().min(50).max(50000),
  included_km: z.number().min(0).max(100),
  per_km_rate_kes: z.number().min(1).max(2000),
  beyond_max_tier_per_km_kes: z.number().min(1).max(2000),
  minimum_fee_kes: z.number().min(50).max(50000),
  rounding_step_kes: z.number().int().min(1).max(500),
  weight_free_limit_kg: z.number().min(0.5).max(100),
  extra_kg_rate_kes: z.number().min(0).max(1000),
  road_distance_factor: z.number().min(1).max(2),
  pickup_boundary_label: z.string().min(3).optional(),
  pickup_max_radius_km: z.number().min(15).max(150).optional(),
  dropoff_coverage_label: z.string().min(3).optional(),
  tiers: z.array(pricingTierSchema).min(1).max(15),
});

router.put('/pricing-model', requireRole('ADMIN'), (req, res) => {
  const parsed = updatePricingModelSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid distance pricing model settings', issues: parsed.error.issues });
    return;
  }
  const d = parsed.data;
  for (const t of d.tiers) {
    if (t.max_km <= t.min_km) {
      res.status(400).json({ error: `Tier "${t.label}" must have Max KM greater than Min KM.` });
      return;
    }
  }

  const db = getDb();
  const cur = getDistancePricingConfig().model;

  db.prepare(`
    UPDATE distance_pricing_model SET
      pricing_mode = ?,
      base_fee_kes = ?,
      included_km = ?,
      per_km_rate_kes = ?,
      beyond_max_tier_per_km_kes = ?,
      minimum_fee_kes = ?,
      rounding_step_kes = ?,
      weight_free_limit_kg = ?,
      extra_kg_rate_kes = ?,
      road_distance_factor = ?,
      pickup_boundary_label = ?,
      pickup_max_radius_km = ?,
      dropoff_coverage_label = ?,
      updated_at = datetime('now'),
      updated_by = ?
    WHERE id = 1
  `).run(
    d.pricing_mode,
    d.base_fee_kes,
    d.included_km,
    d.per_km_rate_kes,
    d.beyond_max_tier_per_km_kes,
    d.minimum_fee_kes,
    d.rounding_step_kes,
    d.weight_free_limit_kg,
    d.extra_kg_rate_kes,
    d.road_distance_factor,
    d.pickup_boundary_label ?? cur.pickup_boundary_label,
    d.pickup_max_radius_km ?? cur.pickup_max_radius_km,
    d.dropoff_coverage_label ?? cur.dropoff_coverage_label,
    req.user!.entityId
  );

  db.prepare('DELETE FROM distance_pricing_tiers').run();
  const sortedTiers = [...d.tiers].sort((a, b) => a.min_km - b.min_km);
  const insertTier = db.prepare(
    'INSERT INTO distance_pricing_tiers (label, min_km, max_km, price_kes, sort_order) VALUES (?, ?, ?, ?, ?)'
  );
  sortedTiers.forEach((t, idx) => {
    insertTier.run(t.label, t.min_km, t.max_km, t.price_kes, idx + 1);
  });

  recordAudit({
    actorRole: req.user!.role,
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'DISTANCE_PRICING_UPDATED',
    entityType: 'DistancePricingModel',
    entityId: 'PRICING-1',
    details: { pricingMode: d.pricing_mode, tierCount: sortedTiers.length, baseFee: d.base_fee_kes, perKm: d.per_km_rate_kes },
    ipAddress: req.ip,
  });

  broadcastEvent('pricing:updated', { updatedBy: req.user!.entityId });
  const updated = getDistancePricingConfig();
  res.json({ ...updated, message: 'Distance pricing model saved and published live to the app.' });
});

router.post('/pricing-model/simulate', (req, res) => {
  const distanceKm = Math.max(0.5, Number(req.body?.distanceKm || 5));
  const weightKg = Math.max(0.1, Number(req.body?.weightKg || 1.5));
  const sysConfig = getSystemConfig();
  const quote = calculateDistancePrice({
    pickupLat: NAIROBI_CBD_CENTER.lat,
    pickupLng: NAIROBI_CBD_CENTER.lng,
    dropoffLat: NAIROBI_CBD_CENTER.lat,
    dropoffLng: NAIROBI_CBD_CENTER.lng,
    distanceKmOverride: distanceKm,
    weightKg,
  });
  const companyCommissionKes = Math.round(quote.finalPriceKes * sysConfig.default_commission_rate * 100) / 100;
  const riderNetKes = Math.round((quote.finalPriceKes - companyCommissionKes) * 100) / 100;
  res.json({ quote, companyCommissionKes, riderNetKes, commissionRate: sysConfig.default_commission_rate });
});

router.get('/audit-logs', requireRole('ADMIN'), (req, res) => {
  const db = getDb();
  const { actorRole, action, search, limit } = req.query;
  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (actorRole && typeof actorRole === 'string' && actorRole !== 'ALL') {
    clauses.push('actor_role = ?');
    params.push(actorRole);
  }
  if (action && typeof action === 'string' && action !== 'ALL') {
    clauses.push('action = ?');
    params.push(action);
  }
  if (search && typeof search === 'string' && search.trim()) {
    clauses.push('(actor_name LIKE ? OR entity_id LIKE ? OR action LIKE ? OR details_json LIKE ?)');
    const q = `%${search.trim()}%`;
    params.push(q, q, q, q);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const lim = Math.min(500, Math.max(20, Number(limit) || 150));
  const logs = db.prepare(`SELECT * FROM audit_logs ${where} ORDER BY id DESC LIMIT ?`).all(...params, lim);
  const actions = db.prepare('SELECT DISTINCT action FROM audit_logs ORDER BY action').all() as Array<{ action: string }>;

  res.json({ logs, actions: actions.map((a) => a.action) });
});

router.get('/support-tickets', (_req, res) => {
  const db = getDb();
  const tickets = db.prepare(`
    SELECT t.*, b.name as business_name
    FROM support_tickets t
    JOIN businesses b ON b.business_id = t.business_id
    ORDER BY t.id DESC
  `).all();
  res.json({ tickets });
});

router.patch('/support-tickets/:id', (req, res) => {
  const db = getDb();
  const { status, admin_response } = req.body as { status?: string; admin_response?: string };
  const id = Number(req.params.id);
  const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(id) as
    | { id: number; business_id: string; subject: string; status: string }
    | undefined;
  if (!ticket) {
    res.status(404).json({ error: 'Support ticket not found' });
    return;
  }

  db.prepare(
    `UPDATE support_tickets SET status = COALESCE(?, status), admin_response = COALESCE(?, admin_response), updated_at = datetime('now') WHERE id = ?`
  ).run(status ?? null, admin_response ?? null, id);

  emitNotification({
    targetRole: 'BUSINESS',
    targetEntityId: ticket.business_id,
    eventType: 'SUPPORT_UPDATED',
    title: `Support Ticket Updated: ${ticket.subject}`,
    message: admin_response || `Ticket status changed to ${status}.`,
  });

  recordAudit({
    actorRole: 'ADMIN',
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'SUPPORT_TICKET_UPDATED',
    entityType: 'SupportTicket',
    entityId: String(id),
    details: { status, admin_response },
    ipAddress: req.ip,
  });

  res.json({ ticket: db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(id) });
});

// Coura HQ Company Insights Endpoint: Fastest Responders, Best Riders, Most Clicked Hotspots & Riders, Top Businesses
router.get('/insights', (_req, res) => {
  const db = getDb();

  // 1. Fastest Responding Riders (ranked by average response time in seconds)
  const fastestResponders = db.prepare(`
    SELECT
      r.rider_id, r.name, r.service_area, r.rating, r.availability, r.vehicle_type,
      COUNT(o.id) as total_offers,
      SUM(CASE WHEN o.status = 'Accepted' THEN 1 ELSE 0 END) as accepted_offers,
      SUM(CASE WHEN o.status = 'Declined' THEN 1 ELSE 0 END) as declined_offers,
      ROUND(AVG(o.response_time_seconds), 0) as avg_response_seconds,
      MIN(o.response_time_seconds) as fastest_response_seconds
    FROM riders r
    LEFT JOIN delivery_offers o ON o.rider_id = r.rider_id AND o.response_time_seconds IS NOT NULL
    WHERE r.status = 'Approved'
    GROUP BY r.rider_id
    ORDER BY CASE WHEN avg_response_seconds IS NULL THEN 1 ELSE 0 END, avg_response_seconds ASC
  `).all() as Array<Record<string, unknown>>;

  // 2. Best & Most Reliable Riders (Star Rating + Completion Rate + Reliability Score)
  const rawBestRiders = db.prepare(`
    SELECT
      r.rider_id, r.name, r.service_area, r.rating, r.availability, r.vehicle_type,
      COUNT(d.delivery_id) as total_deliveries,
      SUM(CASE WHEN d.status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as completed_deliveries,
      SUM(CASE WHEN d.status IN ('Failed', 'Cancelled') THEN 1 ELSE 0 END) as failed_cancelled,
      SUM(CASE WHEN d.allocation_mode = 'Business-selected' THEN 1 ELSE 0 END) as business_selected_count,
      ROUND(COALESCE(SUM(d.eligible_earnings), 0), 2) as eligible_earnings,
      ROUND(COALESCE(SUM(d.company_commission), 0), 2) as company_commission,
      (SELECT ROUND(AVG(o.response_time_seconds), 0) FROM delivery_offers o WHERE o.rider_id = r.rider_id AND o.response_time_seconds IS NOT NULL) as avg_response_seconds
    FROM riders r
    LEFT JOIN deliveries d ON d.rider_id = r.rider_id
    WHERE r.status = 'Approved'
    GROUP BY r.rider_id
  `).all() as Array<Record<string, any>>;

  const bestRiders = rawBestRiders
    .map((r): Record<string, any> => {
      const total = Number(r.total_deliveries || 0);
      const completed = Number(r.completed_deliveries || 0);
      const completionRate = total > 0 ? completed / total : 0;
      const starNorm = (Number(r.rating || 4.0) / 5) * 100;
      const respSec = Number(r.avg_response_seconds || 150);
      const speedScore = Math.max(20, Math.min(100, 100 - (respSec - 45) * 0.45));
      // Weighted Coura Reliability Score (50% stars, 35% completion rate, 15% response speed)
      const reliabilityScore = Math.round(starNorm * 0.5 + completionRate * 100 * 0.35 + speedScore * 0.15);
      return {
        ...r,
        completion_rate: Math.round(completionRate * 1000) / 1000,
        reliability_score: reliabilityScore,
      };
    })
    .sort((a, b) => b.reliability_score - a.reliability_score || Number(b.rating || 0) - Number(a.rating || 0));

  // 3. Most Clicked Nairobi Areas / Demand Hotspots ("Where is mostly clicked")
  const clickAreas = db.prepare(`
    SELECT area, COUNT(*) as clicks
    FROM engagement_events
    WHERE area IS NOT NULL AND area != ''
    GROUP BY area
  `).all() as Array<{ area: string; clicks: number }>;

  const deliveryAreas = db.prepare(`
    SELECT pickup_area as area,
      COUNT(*) as deliveries,
      SUM(CASE WHEN status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as completed,
      ROUND(COALESCE(SUM(company_commission), 0), 2) as commission
    FROM deliveries
    GROUP BY pickup_area
  `).all() as Array<{ area: string; deliveries: number; completed: number; commission: number }>;

  const riderSupplyByArea = db.prepare(`
    SELECT service_area as area, COUNT(*) as approved_riders
    FROM riders
    WHERE status = 'Approved'
    GROUP BY service_area
  `).all() as Array<{ area: string; approved_riders: number }>;

  const areaSet = new Set<string>([
    ...clickAreas.map((a) => a.area),
    ...deliveryAreas.map((a) => a.area),
    ...riderSupplyByArea.map((a) => a.area),
  ]);
  const clickMap = new Map(clickAreas.map((a) => [a.area, a.clicks]));
  const delAreaMap = new Map(deliveryAreas.map((a) => [a.area, a]));
  const supplyMap = new Map(riderSupplyByArea.map((a) => [a.area, a.approved_riders]));

  const mostClickedAreas = Array.from(areaSet)
    .map((area) => {
      const clicks = clickMap.get(area) || 0;
      const d = delAreaMap.get(area);
      const deliveries = d?.deliveries || 0;
      const approvedRiders = supplyMap.get(area) || 0;
      const demandScore = clicks + deliveries * 2;
      return {
        area,
        clicks,
        deliveries,
        completed: d?.completed || 0,
        commission: d?.commission || 0,
        approved_riders: approvedRiders,
        demand_score: demandScore,
        supply_alert: clicks >= 15 && approvedRiders <= 1 ? 'High Demand - Add Riders' : approvedRiders === 0 ? 'Unserved Hotspot' : 'Balanced',
      };
    })
    .sort((a, b) => b.clicks - a.clicks || b.deliveries - a.deliveries);

  // 4. Most Clicked & Requested Riders in Business Directory
  const mostClickedRiders = db.prepare(`
    SELECT
      r.rider_id, r.name, r.service_area, r.rating, r.availability,
      SUM(CASE WHEN e.event_type = 'RIDER_PROFILE_CLICK' THEN 1 ELSE 0 END) as profile_clicks,
      SUM(CASE WHEN e.event_type = 'OFFER_CLICK' THEN 1 ELSE 0 END) as offer_clicks,
      COUNT(e.id) as total_clicks,
      (SELECT COUNT(*) FROM deliveries d WHERE d.rider_id = r.rider_id AND d.allocation_mode = 'Business-selected') as business_selected_orders
    FROM riders r
    LEFT JOIN engagement_events e ON e.rider_id = r.rider_id
    WHERE r.status = 'Approved'
    GROUP BY r.rider_id
    ORDER BY total_clicks DESC, business_selected_orders DESC
  `).all() as Array<Record<string, unknown>>;

  // 5. Businesses with Most Deliveries (Top Registered Business Partners)
  const topBusinesses = db.prepare(`
    SELECT
      b.business_id, b.name, b.area, b.status,
      COUNT(d.delivery_id) as total_deliveries,
      SUM(CASE WHEN d.status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as completed_deliveries,
      SUM(CASE WHEN d.allocation_mode = 'Business-selected' THEN 1 ELSE 0 END) as preferred_rider_orders,
      ROUND(COALESCE(SUM(d.eligible_earnings), 0), 2) as total_volume_kes,
      ROUND(COALESCE(SUM(d.company_commission), 0), 2) as commission_generated_kes,
      (SELECT COUNT(*) FROM engagement_events e WHERE e.business_id = b.business_id) as directory_clicks
    FROM businesses b
    LEFT JOIN deliveries d ON d.business_id = b.business_id
    WHERE b.status = 'Approved'
    GROUP BY b.business_id
    ORDER BY total_deliveries DESC, total_volume_kes DESC
  `).all() as Array<Record<string, unknown>>;

  // 6. Automated Executive Strategic Insights
  const topResponder = fastestResponders[0];
  const topReliable = bestRiders[0];
  const topArea = mostClickedAreas[0];
  const topBiz = topBusinesses[0];
  const totalClicks = mostClickedAreas.reduce((s, a) => s + a.clicks, 0);

  const strategicInsights = [
    topResponder
      ? {
          category: 'Fastest Responder',
          headline: `${topResponder.name} (${topResponder.rider_id}) responds fastest at ${topResponder.avg_response_seconds}s avg`,
          detail: `Accepted ${topResponder.accepted_offers} of ${topResponder.total_offers} offers in ${topResponder.service_area}. Fast responders reduce business drop-off and boost dispatch conversion.`,
        }
      : null,
    topReliable
      ? {
          category: 'Most Reliable Rider',
          headline: `${topReliable.name} leads Coura Reliability Score at ${topReliable.reliability_score}/100 (★ ${topReliable.rating})`,
          detail: `${Math.round(Number(topReliable.completion_rate) * 100)}% delivery completion across ${topReliable.total_deliveries} jobs generating KES ${Number(topReliable.company_commission).toLocaleString()} in commission.`,
        }
      : null,
    topArea
      ? {
          category: 'Hottest Clicked Zone',
          headline: `${topArea.area} is the most clicked Nairobi zone (${topArea.clicks} clicks • ${topArea.deliveries} orders)`,
          detail: `Currently covered by ${topArea.approved_riders} approved rider(s). Status: ${topArea.supply_alert}.`,
        }
      : null,
    topBiz
      ? {
          category: 'Top Business Partner',
          headline: `${topBiz.name} leads with ${topBiz.total_deliveries} deliveries (KES ${Number(topBiz.commission_generated_kes).toLocaleString()} commission)`,
          detail: `${topBiz.preferred_rider_orders} preferred-rider bookings and ${topBiz.directory_clicks} Rider Directory clicks logged.`,
        }
      : null,
  ].filter(Boolean);

  res.json({
    summary: {
      totalDirectoryClicks: totalClicks,
      avgFleetResponseSeconds:
        fastestResponders.length > 0
          ? Math.round(
              fastestResponders.reduce((s, r) => s + Number(r.avg_response_seconds || 0), 0) /
                Math.max(1, fastestResponders.filter((r) => r.avg_response_seconds !== null).length)
            )
          : 0,
      avgFleetRating:
        bestRiders.length > 0
          ? Math.round((bestRiders.reduce((s, r) => s + Number(r.rating || 0), 0) / bestRiders.length) * 100) / 100
          : 0,
      topHotspotArea: topArea?.area || 'Nairobi - Kilimani',
    },
    fastestResponders,
    bestRiders,
    mostClickedAreas,
    mostClickedRiders,
    topBusinesses,
    strategicInsights,
  });
});

// Department 1: Finance Overview (Summary-only for Patricia; Full Expansion & Sales Details for Bianca & Branham)
router.get('/finance-overview', (req, res) => {
  const db = getDb();
  const isDetailed = req.user!.role === 'ADMIN' || req.user!.role === 'STAFF_BRANHAM';
  const config = getSystemConfig();
  const projection = compute12MonthProjection(config);

  const summary = db.prepare(`
    SELECT
      COUNT(*) as totalDeliveries,
      SUM(CASE WHEN status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as deliveredCount,
      ROUND(COALESCE(SUM(eligible_earnings), 0), 2) as totalSalesVolumeKes,
      ROUND(COALESCE(SUM(company_commission), 0), 2) as totalCompanyCommissionKes,
      ROUND(COALESCE(SUM(rider_net), 0), 2) as totalRiderNetKes
    FROM deliveries
  `).get() as Record<string, number>;

  const weeklyTrend = db.prepare(`
    SELECT iso_week as period,
      COUNT(*) as deliveries,
      SUM(CASE WHEN status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as delivered,
      ROUND(COALESCE(SUM(eligible_earnings), 0), 2) as salesKes,
      ROUND(COALESCE(SUM(company_commission), 0), 2) as commissionKes
    FROM deliveries
    GROUP BY iso_week
    ORDER BY iso_week ASC
  `).all();

  const businessSalesSummary = db.prepare(`
    SELECT b.business_id, b.name, b.area,
      COUNT(d.delivery_id) as orders,
      SUM(CASE WHEN d.status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as delivered,
      ROUND(COALESCE(SUM(d.eligible_earnings), 0), 2) as salesVolumeKes
    FROM businesses b
    LEFT JOIN deliveries d ON d.business_id = b.business_id
    WHERE b.status = 'Approved'
    GROUP BY b.business_id
    ORDER BY salesVolumeKes DESC
  `).all();

  // Detailed rider-level commission sales & expansion metrics ONLY returned for Bianca & Branham
  const detailedRiderCommissions = isDetailed
    ? db.prepare(`
        SELECT r.rider_id, r.name, r.service_area, r.rating, r.commission_rate_override,
          COUNT(d.delivery_id) as totalJobs,
          SUM(CASE WHEN d.status IN ('Delivered', 'Completed') THEN 1 ELSE 0 END) as deliveredJobs,
          ROUND(COALESCE(SUM(d.eligible_earnings), 0), 2) as grossSalesKes,
          ROUND(COALESCE(SUM(d.company_commission), 0), 2) as companyCommissionKes,
          ROUND(COALESCE(SUM(d.rider_net), 0), 2) as riderNetKes
        FROM riders r
        LEFT JOIN deliveries d ON d.rider_id = r.rider_id
        WHERE r.status = 'Approved'
        GROUP BY r.rider_id
        ORDER BY companyCommissionKes DESC
      `).all()
    : null;

  res.json({
    accessLevel: isDetailed ? 'DETAILED' : 'OVERVIEW_ONLY',
    summary: {
      ...summary,
      effectiveRate: summary.totalSalesVolumeKes > 0 ? summary.totalCompanyCommissionKes / summary.totalSalesVolumeKes : config.default_commission_rate,
      projectedYear1CommissionKes: projection.totals.companyCommission,
      projectedYear1SalesKes: projection.totals.riderEarnings,
    },
    weeklyTrend,
    businessSalesSummary,
    detailedRiderCommissions,
    expansionProjection: isDetailed ? projection : null,
  });
});

// Department 2: Social Media Department (Bianca & Patricia)
router.get('/social-media', requirePermission('canManageSocialMedia'), (_req, res) => {
  const db = getDb();
  const posts = db.prepare('SELECT * FROM social_media_posts ORDER BY id DESC').all();
  const totals = db.prepare(`
    SELECT
      COUNT(*) as totalPosts,
      SUM(CASE WHEN status = 'Published' THEN 1 ELSE 0 END) as published,
      SUM(CASE WHEN status = 'Scheduled' THEN 1 ELSE 0 END) as scheduled,
      COALESCE(SUM(reach), 0) as totalReach,
      COALESCE(SUM(engagements), 0) as totalEngagements,
      COALESCE(SUM(clicks), 0) as totalClicks
    FROM social_media_posts
  `).get();
  res.json({ posts, totals });
});

router.post('/social-media', requirePermission('canManageSocialMedia'), (req, res) => {
  const schema = z.object({
    platform: z.enum(['Instagram', 'TikTok', 'X / Twitter', 'LinkedIn', 'Facebook']),
    campaign_name: z.string().min(2),
    caption: z.string().min(4),
    status: z.enum(['Draft', 'Scheduled', 'Published']).default('Scheduled'),
    scheduled_date: z.string().min(8),
    reach: z.number().min(0).default(0),
    engagements: z.number().min(0).default(0),
    clicks: z.number().min(0).default(0),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Complete all social media campaign fields' });
    return;
  }
  const db = getDb();
  const d = parsed.data;
  const r = db.prepare(
    `INSERT INTO social_media_posts (platform, campaign_name, caption, status, scheduled_date, reach, engagements, clicks, owner_name)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(d.platform, d.campaign_name, d.caption, d.status, d.scheduled_date, d.reach, d.engagements, d.clicks, req.user!.fullName);

  recordAudit({
    actorRole: req.user!.role,
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'SOCIAL_POST_CREATED',
    entityType: 'SocialMediaPost',
    entityId: String(r.lastInsertRowid),
    details: { platform: d.platform, campaign: d.campaign_name },
    ipAddress: req.ip,
  });

  res.status(201).json({ post: db.prepare('SELECT * FROM social_media_posts WHERE id = ?').get(r.lastInsertRowid) });
});

router.patch('/social-media/:id', requirePermission('canManageSocialMedia'), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const { status, reach, engagements, clicks } = req.body as Record<string, any>;
  db.prepare(
    `UPDATE social_media_posts SET status = COALESCE(?, status), reach = COALESCE(?, reach), engagements = COALESCE(?, engagements), clicks = COALESCE(?, clicks) WHERE id = ?`
  ).run(status ?? null, reach ?? null, engagements ?? null, clicks ?? null, id);
  res.json({ post: db.prepare('SELECT * FROM social_media_posts WHERE id = ?').get(id) });
});

// Department 3: SEO, Marketing & Research (Bianca, Branham & Patricia)
router.get('/marketing-seo', requirePermission('canManageMarketingSeo', 'canManageResearch'), (_req, res) => {
  const db = getDb();
  const items = db.prepare('SELECT * FROM marketing_seo_items ORDER BY id DESC').all();
  res.json({ items });
});

router.post('/marketing-seo', requirePermission('canManageMarketingSeo', 'canManageResearch'), (req, res) => {
  const schema = z.object({
    item_type: z.enum(['SEO Keyword', 'Marketing Campaign', 'Market Research', 'Expansion Brief']),
    title: z.string().min(3),
    channel_or_zone: z.string().min(2),
    status: z.enum(['Planned', 'Active', 'Completed']).default('Active'),
    metric_label: z.string().min(2),
    metric_value: z.string().min(1),
    budget_kes: z.number().min(0).default(0),
    notes: z.string().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Complete all marketing / SEO fields' });
    return;
  }
  const db = getDb();
  const d = parsed.data;
  const r = db.prepare(
    `INSERT INTO marketing_seo_items (item_type, title, channel_or_zone, status, metric_label, metric_value, budget_kes, notes, owner_name)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(d.item_type, d.title, d.channel_or_zone, d.status, d.metric_label, d.metric_value, d.budget_kes, d.notes, req.user!.fullName);

  recordAudit({
    actorRole: req.user!.role,
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'MARKETING_SEO_ITEM_CREATED',
    entityType: 'MarketingSeoItem',
    entityId: String(r.lastInsertRowid),
    details: { type: d.item_type, title: d.title },
    ipAddress: req.ip,
  });

  res.status(201).json({ item: db.prepare('SELECT * FROM marketing_seo_items WHERE id = ?').get(r.lastInsertRowid) });
});

router.patch('/marketing-seo/:id', requirePermission('canManageMarketingSeo', 'canManageResearch'), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const { status, metric_value, notes } = req.body as Record<string, any>;
  db.prepare(
    `UPDATE marketing_seo_items SET status = COALESCE(?, status), metric_value = COALESCE(?, metric_value), notes = COALESCE(?, notes) WHERE id = ?`
  ).run(status ?? null, metric_value ?? null, notes ?? null, id);
  res.json({ item: db.prepare('SELECT * FROM marketing_seo_items WHERE id = ?').get(id) });
});

// =========================================================================
// DISABLE / RE-ENABLE & DELETE ACCOUNTS (RIDERS & BUSINESSES)
// =========================================================================
router.post('/businesses/:id/toggle-active', requirePermission('canOnboardBusinesses'), (req, res) => {
  const db = getDb();
  const businessId = String(req.params.id);
  const biz = db.prepare('SELECT business_id, user_id, name, status FROM businesses WHERE business_id = ?').get(businessId) as
    | { business_id: string; user_id: number | null; name: string; status: string }
    | undefined;
  if (!biz) {
    res.status(404).json({ error: 'Business not found' });
    return;
  }
  const userRow = biz.user_id
    ? (db.prepare('SELECT is_active FROM users WHERE id = ?').get(biz.user_id) as { is_active: number } | undefined)
    : undefined;
  const currentlyActive = userRow ? Boolean(userRow.is_active) : biz.status !== 'Suspended';
  const nextActive = typeof req.body?.active === 'boolean' ? req.body.active : !currentlyActive;

  if (biz.user_id) {
    db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(nextActive ? 1 : 0, biz.user_id);
  }
  const nextStatus = nextActive ? (biz.status === 'Suspended' ? 'Approved' : biz.status) : 'Suspended';
  db.prepare('UPDATE businesses SET status = ? WHERE business_id = ?').run(nextStatus, businessId);

  recordAudit({
    actorRole: req.user!.role,
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: nextActive ? 'BUSINESS_ENABLED' : 'BUSINESS_DISABLED',
    entityType: 'Business',
    entityId: businessId,
    details: { name: biz.name, active: nextActive, status: nextStatus },
    ipAddress: req.ip,
  });

  broadcastEvent('registry:updated', { type: 'business', businessId });
  res.json({ businessId, active: nextActive, status: nextStatus });
});

router.delete('/businesses/:id', requireRole('ADMIN'), (req, res) => {
  const db = getDb();
  const businessId = String(req.params.id);
  const biz = db.prepare('SELECT business_id, user_id, name FROM businesses WHERE business_id = ?').get(businessId) as
    | { business_id: string; user_id: number | null; name: string }
    | undefined;
  if (!biz) {
    res.status(404).json({ error: 'Business not found' });
    return;
  }

  db.exec('BEGIN');
  try {
    const delIds = (
      db.prepare('SELECT delivery_id FROM deliveries WHERE business_id = ?').all(businessId) as Array<{ delivery_id: string }>
    ).map((r) => r.delivery_id);

    for (const delId of delIds) {
      db.prepare('DELETE FROM financial_adjustments WHERE delivery_id = ?').run(delId);
      db.prepare('DELETE FROM masked_messages WHERE delivery_id = ?').run(delId);
      db.prepare('DELETE FROM delivery_offers WHERE delivery_id = ?').run(delId);
    }
    db.prepare('DELETE FROM deliveries WHERE business_id = ?').run(businessId);
    db.prepare('DELETE FROM support_tickets WHERE business_id = ?').run(businessId);
    db.prepare('DELETE FROM engagement_events WHERE business_id = ?').run(businessId);
    db.prepare('DELETE FROM business_saved_addresses WHERE business_id = ?').run(businessId);
    db.prepare("DELETE FROM onboarding_documents WHERE entity_type = 'BUSINESS' AND entity_id = ?").run(businessId);
    db.prepare('DELETE FROM notifications WHERE target_entity_id = ?').run(businessId);
    db.prepare('DELETE FROM businesses WHERE business_id = ?').run(businessId);
    if (biz.user_id) {
      db.prepare('DELETE FROM users WHERE id = ?').run(biz.user_id);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  recordAudit({
    actorRole: req.user!.role,
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'BUSINESS_DELETED',
    entityType: 'Business',
    entityId: businessId,
    details: { name: biz.name },
    ipAddress: req.ip,
  });

  broadcastEvent('registry:updated', { type: 'business', businessId, deleted: true });
  res.json({ deleted: true, businessId, name: biz.name });
});

router.post('/riders/:id/toggle-active', requirePermission('canManageRiders'), (req, res) => {
  const db = getDb();
  const riderId = String(req.params.id);
  const rider = db.prepare('SELECT rider_id, user_id, name, status FROM riders WHERE rider_id = ?').get(riderId) as
    | { rider_id: string; user_id: number | null; name: string; status: string }
    | undefined;
  if (!rider) {
    res.status(404).json({ error: 'Rider not found' });
    return;
  }
  const userRow = rider.user_id
    ? (db.prepare('SELECT is_active FROM users WHERE id = ?').get(rider.user_id) as { is_active: number } | undefined)
    : undefined;
  const currentlyActive = userRow ? Boolean(userRow.is_active) : rider.status !== 'Suspended';
  const nextActive = typeof req.body?.active === 'boolean' ? req.body.active : !currentlyActive;

  if (rider.user_id) {
    db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(nextActive ? 1 : 0, rider.user_id);
  }
  const nextStatus = nextActive ? (rider.status === 'Suspended' ? 'Approved' : rider.status) : 'Suspended';
  db.prepare('UPDATE riders SET status = ?, availability = ? WHERE rider_id = ?').run(
    nextStatus,
    nextActive ? 'Offline' : 'Offline',
    riderId
  );

  recordAudit({
    actorRole: req.user!.role,
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: nextActive ? 'RIDER_ENABLED' : 'RIDER_DISABLED',
    entityType: 'Rider',
    entityId: riderId,
    details: { name: rider.name, active: nextActive, status: nextStatus },
    ipAddress: req.ip,
  });

  broadcastEvent('registry:updated', { type: 'rider', riderId });
  res.json({ riderId, active: nextActive, status: nextStatus });
});

router.delete('/riders/:id', requireRole('ADMIN'), (req, res) => {
  const db = getDb();
  const riderId = String(req.params.id);
  const rider = db.prepare('SELECT rider_id, user_id, name FROM riders WHERE rider_id = ?').get(riderId) as
    | { rider_id: string; user_id: number | null; name: string }
    | undefined;
  if (!rider) {
    res.status(404).json({ error: 'Rider not found' });
    return;
  }

  db.exec('BEGIN');
  try {
    // Preserve completed delivery history by detaching rider_id = NULL, remove rider offers/payments/docs
    db.prepare('UPDATE deliveries SET rider_id = NULL WHERE rider_id = ?').run(riderId);
    db.prepare('DELETE FROM delivery_offers WHERE rider_id = ?').run(riderId);
    db.prepare('DELETE FROM engagement_events WHERE rider_id = ?').run(riderId);
    db.prepare('DELETE FROM financial_adjustments WHERE rider_id = ?').run(riderId);
    db.prepare('DELETE FROM settlement_payments WHERE rider_id = ?').run(riderId);
    db.prepare("DELETE FROM onboarding_documents WHERE entity_type = 'RIDER' AND entity_id = ?").run(riderId);
    db.prepare('DELETE FROM notifications WHERE target_entity_id = ?').run(riderId);
    db.prepare('DELETE FROM riders WHERE rider_id = ?').run(riderId);
    if (rider.user_id) {
      db.prepare('DELETE FROM users WHERE id = ?').run(rider.user_id);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  recordAudit({
    actorRole: req.user!.role,
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'RIDER_DELETED',
    entityType: 'Rider',
    entityId: riderId,
    details: { name: rider.name },
    ipAddress: req.ip,
  });

  broadcastEvent('registry:updated', { type: 'rider', riderId, deleted: true });
  res.json({ deleted: true, riderId, name: rider.name });
});

// =========================================================================
// ADMIN STAFF USER & DEPARTMENT PERMISSION MANAGEMENT (Bianca ONLY)
// =========================================================================
const staffPermissionsSchema = z.object({
  canViewOverview: z.boolean().default(true),
  canViewInsights: z.boolean().default(false),
  canManageDispatch: z.boolean().default(false),
  canOnboardBusinesses: z.boolean().default(false),
  canManageRiders: z.boolean().default(false),
  canViewFinanceSummary: z.boolean().default(false),
  canViewFinanceDetailed: z.boolean().default(false),
  canApproveSettlements: z.boolean().default(false),
  canManageSocialMedia: z.boolean().default(false),
  canManageMarketingSeo: z.boolean().default(false),
  canManageResearch: z.boolean().default(false),
  canManageTechnical: z.boolean().default(false),
  canViewAuditLogs: z.boolean().default(false),
});

router.get('/staff', requireRole('ADMIN'), (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, username, email, role, full_name, entity_id, department, job_title,
              custom_permissions_json, must_change_password, is_active, created_at
       FROM users
       WHERE role IN ('ADMIN', 'STAFF_BRANHAM', 'STAFF_PATRICIA', 'STAFF_CUSTOM')
       ORDER BY id ASC`
    )
    .all() as Array<Record<string, any>>;

  const staff = rows.map((u) => ({
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
    fullName: u.full_name,
    entityId: u.entity_id,
    department: u.department,
    jobTitle: u.job_title,
    mustChangePassword: Boolean(u.must_change_password),
    isActive: Boolean(u.is_active),
    createdAt: u.created_at,
    permissions: resolveUserPermissions(u.role as UserRole, u.custom_permissions_json),
  }));

  res.json({ staff });
});

const createStaffSchema = z.object({
  fullName: z.string().min(2),
  username: z
    .string()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Username may contain letters, numbers, dots, underscores, or hyphens only'),
  email: z.string().email().optional().or(z.literal('')),
  department: z.string().min(2),
  jobTitle: z.string().min(2),
  temporaryPassword: z.string().min(6, 'Temporary password must be at least 6 characters'),
  permissions: staffPermissionsSchema,
  requirePasswordChange: z.boolean().default(true),
});

router.post('/staff', requireRole('ADMIN'), (req, res) => {
  const parsed = createStaffSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid staff details', issues: parsed.error.issues });
    return;
  }
  const d = parsed.data;
  const db = getDb();
  const cleanEmail = d.email && d.email.trim() ? d.email.trim().toLowerCase() : null;
  const cleanUsername = d.username.trim().toLowerCase();

  const dupUser = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(cleanUsername);
  if (dupUser) {
    res.status(409).json({ error: `Username "${cleanUsername}" is already taken.` });
    return;
  }
  if (cleanEmail) {
    const dupEmail = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(cleanEmail);
    if (dupEmail) {
      res.status(409).json({ error: `Email "${cleanEmail}" is already registered.` });
      return;
    }
  }

  const count = (
    db.prepare("SELECT COUNT(*) as c FROM users WHERE role IN ('ADMIN', 'STAFF_BRANHAM', 'STAFF_PATRICIA', 'STAFF_CUSTOM')").get() as {
      c: number;
    }
  ).c;
  const entityId = `HQ-STAFF-${String(count + 1).padStart(3, '0')}`;
  const passHash = hashPassword(d.temporaryPassword);
  const permsJson = JSON.stringify(d.permissions);

  const inserted = db
    .prepare(
      `INSERT INTO users (
        username, email, password_hash, role, full_name, entity_id,
        department, job_title, custom_permissions_json, must_change_password, is_active
      ) VALUES (?, ?, ?, 'STAFF_CUSTOM', ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(
      cleanUsername,
      cleanEmail,
      passHash,
      d.fullName.trim(),
      entityId,
      d.department.trim(),
      d.jobTitle.trim(),
      permsJson,
      d.requirePasswordChange ? 1 : 0
    );

  recordAudit({
    actorRole: req.user!.role,
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'HQ_STAFF_CREATED',
    entityType: 'StaffUser',
    entityId,
    details: { username: cleanUsername, email: cleanEmail || 'Optional (not set)', department: d.department, permissions: d.permissions },
    ipAddress: req.ip,
  });

  const emailNotice = cleanEmail
    ? `Credentials prepared for ${cleanEmail} (ready to send via email or share directly). Password change required on first login.`
    : `Account created without email (optional testing mode). Share username "${cleanUsername}" and temporary password directly - password change is required on first login.`;

  res.status(201).json({
    staff: {
      id: Number(inserted.lastInsertRowid),
      username: cleanUsername,
      email: cleanEmail,
      role: 'STAFF_CUSTOM',
      fullName: d.fullName.trim(),
      entityId,
      department: d.department.trim(),
      jobTitle: d.jobTitle.trim(),
      mustChangePassword: d.requirePasswordChange,
      isActive: true,
      permissions: d.permissions,
    },
    credentials: {
      loginUrl: '/coura-hq',
      username: cleanUsername,
      email: cleanEmail,
      temporaryPassword: d.temporaryPassword,
      mustChangePassword: d.requirePasswordChange,
    },
    emailNotice,
  });
});

router.patch('/staff/:id', requireRole('ADMIN'), (req, res) => {
  const db = getDb();
  const staffId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(staffId) as Record<string, any> | undefined;
  if (!existing || !HQ_ROLES.includes(existing.role as UserRole)) {
    res.status(404).json({ error: 'HQ staff user not found' });
    return;
  }

  const schema = z.object({
    fullName: z.string().min(2).optional(),
    username: z.string().min(3).max(40).optional(),
    email: z.string().email().optional().or(z.literal('')).nullable(),
    department: z.string().min(2).optional(),
    jobTitle: z.string().min(2).optional(),
    isActive: z.boolean().optional(),
    permissions: staffPermissionsSchema.optional(),
    resetPassword: z.string().min(6).optional(),
    requirePasswordChange: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid staff update' });
    return;
  }
  const d = parsed.data;

  if (existing.role === 'ADMIN' && d.isActive === false) {
    res.status(400).json({ error: 'You cannot disable the primary Owner Admin account.' });
    return;
  }

  const nextEmail = d.email === undefined ? existing.email : d.email && d.email.trim() ? d.email.trim().toLowerCase() : null;
  const nextUsername = d.username ? d.username.trim().toLowerCase() : existing.username;
  const nextPermsJson = d.permissions && existing.role !== 'ADMIN' ? JSON.stringify(d.permissions) : existing.custom_permissions_json;
  const nextHash = d.resetPassword ? hashPassword(d.resetPassword) : existing.password_hash;
  const nextMustChange =
    d.resetPassword !== undefined
      ? d.requirePasswordChange === false
        ? 0
        : 1
      : d.requirePasswordChange !== undefined
        ? d.requirePasswordChange
          ? 1
          : 0
        : existing.must_change_password;

  db.prepare(
    `UPDATE users SET
      full_name = ?,
      username = ?,
      email = ?,
      department = ?,
      job_title = ?,
      is_active = ?,
      custom_permissions_json = ?,
      password_hash = ?,
      must_change_password = ?
     WHERE id = ?`
  ).run(
    d.fullName ?? existing.full_name,
    nextUsername,
    nextEmail,
    d.department ?? existing.department,
    d.jobTitle ?? existing.job_title,
    d.isActive !== undefined ? (d.isActive ? 1 : 0) : existing.is_active,
    nextPermsJson,
    nextHash,
    nextMustChange,
    staffId
  );

  recordAudit({
    actorRole: req.user!.role,
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: d.resetPassword ? 'HQ_STAFF_PASSWORD_RESET' : 'HQ_STAFF_UPDATED',
    entityType: 'StaffUser',
    entityId: existing.entity_id,
    details: { username: nextUsername, isActive: d.isActive, passwordReset: Boolean(d.resetPassword) },
    ipAddress: req.ip,
  });

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(staffId) as Record<string, any>;
  res.json({
    staff: {
      id: updated.id,
      username: updated.username,
      email: updated.email,
      role: updated.role,
      fullName: updated.full_name,
      entityId: updated.entity_id,
      department: updated.department,
      jobTitle: updated.job_title,
      mustChangePassword: Boolean(updated.must_change_password),
      isActive: Boolean(updated.is_active),
      permissions: resolveUserPermissions(updated.role as UserRole, updated.custom_permissions_json),
    },
  });
});

router.delete('/staff/:id', requireRole('ADMIN'), (req, res) => {
  const db = getDb();
  const staffId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(staffId) as Record<string, any> | undefined;
  if (!existing || !HQ_ROLES.includes(existing.role as UserRole)) {
    res.status(404).json({ error: 'HQ staff user not found' });
    return;
  }
  if (existing.role === 'ADMIN' || existing.id === req.user!.userId) {
    res.status(400).json({ error: 'Cannot delete the primary Owner Admin account.' });
    return;
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(staffId);
  recordAudit({
    actorRole: req.user!.role,
    actorId: req.user!.entityId,
    actorName: req.user!.fullName,
    action: 'HQ_STAFF_DELETED',
    entityType: 'StaffUser',
    entityId: existing.entity_id,
    details: { username: existing.username, fullName: existing.full_name },
    ipAddress: req.ip,
  });
  res.json({ deleted: true, staffId });
});

// Department 4: Technical Owner Controls (Bianca ONLY)
router.get('/technical-status', requireRole('ADMIN'), (_req, res) => {
  const db = getDb();
  const tables = ['users', 'riders', 'businesses', 'deliveries', 'delivery_offers', 'masked_messages', 'engagement_events', 'audit_logs', 'social_media_posts', 'marketing_seo_items'];
  const tableCounts: Record<string, number> = {};
  for (const t of tables) {
    tableCounts[t] = (db.prepare(`SELECT COUNT(*) as c FROM ${t}`).get() as { c: number }).c;
  }
  const staff = db.prepare(
    `SELECT id, username, email, role, full_name, entity_id, department, job_title, is_active, must_change_password FROM users WHERE role IN ('ADMIN', 'STAFF_BRANHAM', 'STAFF_PATRICIA', 'STAFF_CUSTOM') ORDER BY id ASC`
  ).all();

  res.json({
    runtime: {
      nodeVersion: process.version,
      platform: process.platform,
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      databaseEngine: 'SQLite WAL (PostgreSQL/MySQL schema ready)',
      mobileTarget: 'Web PWA + Capacitor (iOS & Android)',
    },
    tableCounts,
    staff,
  });
});

export default router;
