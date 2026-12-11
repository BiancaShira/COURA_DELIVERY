import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database';
import { requireAuth, HQ_ROLES } from '../services/auth';
import { recordAudit } from '../services/audit';
import { broadcastEvent, emitNotification } from '../services/notifications';

const router = Router();
router.use(requireAuth);

const READ_ONLY_STATUSES = ['Delivered', 'Completed', 'Cancelled', 'Failed'];

function redactPhoneNumbers(text: string): { sanitized: string; redacted: boolean } {
  const phoneRegex = /(\+?254|0)[\s-]?[17]\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/g;
  let redacted = false;
  const sanitized = text.replace(phoneRegex, () => {
    redacted = true;
    return '[PHONE REDACTED - USE COURA CHAT]';
  });
  return { sanitized, redacted };
}

router.get('/messages/:deliveryId', (req, res) => {
  const db = getDb();
  const user = req.user!;
  const deliveryId = String(req.params.deliveryId);
  const delivery = db.prepare(
    `SELECT d.delivery_id, d.business_id, d.rider_id, d.status, d.delivery_date, d.pickup_area, d.dropoff_area,
      d.distance_km, d.package_description, d.rider_earnings, d.company_commission, d.rider_net,
      d.payment_mode, d.payment_status, d.business_payment_confirmed, d.business_payment_confirmed_at,
      d.business_payment_ref, d.rider_payment_confirmed, d.rider_payment_confirmed_at,
      d.delivered_at, d.pod_recipient_signed_by, d.pod_notes,
      b.name as business_name, r.name as rider_name
     FROM deliveries d
     JOIN businesses b ON b.business_id = d.business_id
     LEFT JOIN riders r ON r.rider_id = d.rider_id
     WHERE d.delivery_id = ?`
  ).get(deliveryId) as Record<string, any> | undefined;

  if (!delivery) {
    res.status(404).json({ error: 'Delivery not found' });
    return;
  }
  if (user.role === 'BUSINESS' && delivery.business_id !== user.entityId) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }
  if (user.role === 'RIDER' && delivery.rider_id !== user.entityId) {
    const hasOffer = db
      .prepare('SELECT id FROM delivery_offers WHERE delivery_id = ? AND rider_id = ?')
      .get(deliveryId, user.entityId);
    if (!hasOffer) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }
  }

  const messages = db.prepare('SELECT * FROM masked_messages WHERE delivery_id = ? ORDER BY id ASC').all(deliveryId);
  const readOnly = READ_ONLY_STATUSES.includes(String(delivery.status));

  res.json({
    messages,
    readOnly,
    deliveryStatus: delivery.status,
    receipt: {
      deliveryId: delivery.delivery_id,
      date: delivery.delivery_date,
      businessName: delivery.business_name,
      riderName: delivery.rider_name || 'Awaiting Rider',
      route: `${delivery.pickup_area} -> ${delivery.dropoff_area}`,
      distanceKm: delivery.distance_km || 0,
      packageDescription: delivery.package_description,
      amountKes: delivery.rider_earnings,
      companyCommission: user.role === 'BUSINESS' ? undefined : delivery.company_commission,
      riderNet: user.role === 'BUSINESS' ? undefined : delivery.rider_net,
      paymentMode: delivery.payment_mode || 'ON_APP_WALLET',
      paymentStatus: delivery.payment_status || 'Unpaid',
      businessPaymentConfirmed: Boolean(delivery.business_payment_confirmed),
      businessPaymentConfirmedAt: delivery.business_payment_confirmed_at,
      businessPaymentRef: delivery.business_payment_ref,
      riderPaymentConfirmed: Boolean(delivery.rider_payment_confirmed),
      riderPaymentConfirmedAt: delivery.rider_payment_confirmed_at,
      status: delivery.status,
      deliveredAt: delivery.delivered_at,
      confirmation: delivery.pod_recipient_signed_by,
      notes: delivery.pod_notes,
    },
  });
});

router.post('/messages/:deliveryId', (req, res) => {
  const schema = z.object({ body: z.string().min(1).max(1000) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Message cannot be empty' });
    return;
  }
  const db = getDb();
  const user = req.user!;
  const deliveryId = String(req.params.deliveryId);
  const delivery = db.prepare('SELECT delivery_id, business_id, rider_id, status FROM deliveries WHERE delivery_id = ?').get(deliveryId) as
    | { delivery_id: string; business_id: string; rider_id: string | null; status: string }
    | undefined;
  if (!delivery) {
    res.status(404).json({ error: 'Delivery not found' });
    return;
  }
  if (user.role === 'BUSINESS' && delivery.business_id !== user.entityId) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }
  if (user.role === 'RIDER' && delivery.rider_id !== user.entityId) {
    const hasOffer = db
      .prepare('SELECT id FROM delivery_offers WHERE delivery_id = ? AND rider_id = ?')
      .get(deliveryId, user.entityId);
    if (!hasOffer) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }
  }

  // Strictly enforce Read-Only lock once Delivered / Closed!
  if (READ_ONLY_STATUSES.includes(delivery.status)) {
    res.status(403).json({
      error: `Delivery is marked ${delivery.status}. Live chat and receipt are now archived in read-only mode.`,
      readOnly: true,
    });
    return;
  }

  const { sanitized, redacted } = redactPhoneNumbers(parsed.data.body.trim());
  const isHq = HQ_ROLES.includes(user.role);
  const senderRoleDb = isHq ? 'ADMIN' : user.role;
  const senderAlias = isHq
    ? `Coura HQ Support - ${user.fullName}`
    : user.role === 'BUSINESS'
      ? `${user.fullName} (Relay #${user.entityId})`
      : `${user.fullName} (${user.entityId})`;

  const result = db.prepare(
    `INSERT INTO masked_messages (delivery_id, sender_role, sender_id, sender_alias, body) VALUES (?, ?, ?, ?, ?)`
  ).run(delivery.delivery_id, senderRoleDb, user.entityId, senderAlias, sanitized);

  const message = db.prepare('SELECT * FROM masked_messages WHERE id = ?').get(result.lastInsertRowid);

  recordAudit({
    actorRole: user.role,
    actorId: user.entityId,
    actorName: user.fullName,
    action: redacted ? 'MASKED_MESSAGE_PHONE_REDACTED' : 'MASKED_MESSAGE_SENT',
    entityType: 'Delivery',
    entityId: delivery.delivery_id,
    details: { redacted },
    ipAddress: req.ip,
  });

  const rooms = ['role:ADMIN', `entity:${delivery.business_id}`];
  if (delivery.rider_id) rooms.push(`entity:${delivery.rider_id}`);
  broadcastEvent('masked:message', message, rooms);

  if (user.role === 'BUSINESS' && delivery.rider_id) {
    emitNotification({
      targetRole: 'RIDER',
      targetEntityId: delivery.rider_id,
      eventType: 'MASKED_MESSAGE',
      title: `New Chat Message on ${delivery.delivery_id}`,
      message: `${senderAlias}: ${sanitized.slice(0, 80)}`,
      deliveryId: delivery.delivery_id,
    });
  } else if (user.role === 'RIDER') {
    emitNotification({
      targetRole: 'BUSINESS',
      targetEntityId: delivery.business_id,
      eventType: 'MASKED_MESSAGE',
      title: `Rider Message on ${delivery.delivery_id}`,
      message: `${senderAlias}: ${sanitized.slice(0, 80)}`,
      deliveryId: delivery.delivery_id,
    });
  }

  res.status(201).json({ message, phoneRedacted: redacted, readOnly: false });
});

router.get('/notifications', (req, res) => {
  const db = getDb();
  const user = req.user!;
  const isHq = HQ_ROLES.includes(user.role);
  const notifications = isHq
    ? db.prepare(`SELECT * FROM notifications WHERE target_role IN ('ADMIN', 'ALL') ORDER BY id DESC LIMIT 40`).all()
    : db.prepare(
        `SELECT * FROM notifications WHERE (target_role = ? AND target_entity_id = ?) OR target_role = 'ALL' ORDER BY id DESC LIMIT 40`
      ).all(user.role, user.entityId);

  const unreadCount = (notifications as Array<{ is_read: number }>).filter((n) => !n.is_read).length;
  res.json({ notifications, unreadCount });
});

router.patch('/notifications/:id/read', (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

router.post('/notifications/read-all', (req, res) => {
  const db = getDb();
  const user = req.user!;
  if (HQ_ROLES.includes(user.role)) {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE target_role IN ('ADMIN', 'ALL')`).run();
  } else {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE target_role = ? AND target_entity_id = ?`).run(user.role, user.entityId);
  }
  res.json({ ok: true });
});

export default router;
