import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database';
import { hashPassword, verifyPassword, signToken, requireAuth, UserRole, getPermissionsForRole, resolveUserPermissions } from '../services/auth';
import { recordAudit } from '../services/audit';
import { generateNextEntityId } from '../services/dispatch';
import { emitNotification, broadcastEvent } from '../services/notifications';
import { NAIROBI_AREAS } from '../db/seed';
import { resolveLocalPlace } from '../services/pricing';

const router = Router();

const MAX_DOC_BYTES = 2 * 1024 * 1024; // 2 MB per file strict limit
const MAX_DOCS_PER_APP = 4;
const ALLOWED_MIME = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'];

const documentUploadSchema = z.object({
  docType: z.string().min(2),
  fileName: z.string().min(2).max(160),
  mimeType: z.string().refine((m) => ALLOWED_MIME.includes(m), 'Allowed file formats: PDF, JPG, PNG, or WEBP only'),
  fileSizeBytes: z.number().int().min(10).max(MAX_DOC_BYTES, 'Each file must be 2 MB or smaller'),
  dataUrl: z.string().min(20).max(3_200_000, 'Encoded file exceeds the 2 MB upload limit'),
});

const loginSchema = z.object({
  email: z.string().min(2).optional(),
  identifier: z.string().min(2).optional(),
  password: z.string().min(1),
});

router.post('/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  const rawLogin = (parsed.success ? parsed.data.identifier || parsed.data.email || '' : '').trim();
  if (!parsed.success || !rawLogin) {
    res.status(400).json({ error: 'Valid username or email and password are required' });
    return;
  }
  const db = getDb();
  const user = db
    .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)')
    .get(rawLogin, rawLogin) as
    | {
        id: number;
        username: string | null;
        email: string | null;
        password_hash: string;
        role: UserRole;
        full_name: string;
        entity_id: string;
        department: string;
        job_title: string;
        custom_permissions_json: string | null;
        must_change_password: number;
        is_active: number;
      }
    | undefined;

  if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid username/email or password' });
    return;
  }
  if (!user.is_active) {
    res.status(403).json({ error: 'This account has been disabled by Coura Deliveries administration.' });
    return;
  }

  let accountStatus = 'Approved';
  if (user.role === 'RIDER') {
    const r = db.prepare('SELECT status FROM riders WHERE rider_id = ?').get(user.entity_id) as { status: string } | undefined;
    accountStatus = r?.status || 'Pending';
    if (accountStatus === 'Suspended') {
      res.status(403).json({ error: 'This rider account has been disabled by Coura Deliveries administration.' });
      return;
    }
  } else if (user.role === 'BUSINESS') {
    const b = db.prepare('SELECT status FROM businesses WHERE business_id = ?').get(user.entity_id) as { status: string } | undefined;
    accountStatus = b?.status || 'Pending';
    if (accountStatus === 'Suspended') {
      res.status(403).json({ error: 'This business account has been disabled by Coura Deliveries administration.' });
      return;
    }
  }

  const permissions = resolveUserPermissions(user.role, user.custom_permissions_json);
  const authUser = {
    userId: user.id,
    username: user.username,
    email: user.email || '',
    role: user.role,
    fullName: user.full_name,
    entityId: user.entity_id,
    department: user.department,
    jobTitle: user.job_title,
    mustChangePassword: Boolean(user.must_change_password),
  };
  const token = signToken(authUser);

  recordAudit({
    actorRole: user.role,
    actorId: user.entity_id,
    actorName: user.full_name,
    action: 'USER_LOGIN',
    entityType: 'User',
    entityId: user.entity_id,
    details: { identifier: rawLogin, accountStatus },
    ipAddress: req.ip,
  });

  res.json({
    token,
    user: { ...authUser, accountStatus, permissions },
  });
});

router.post('/change-password', requireAuth, (req, res) => {
  const schema = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(6, 'New password must be at least 6 characters long'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please provide current password and a new password (min 6 chars).' });
    return;
  }
  const db = getDb();
  const u = req.user!;
  const row = db.prepare('SELECT id, password_hash FROM users WHERE id = ?').get(u.userId) as
    | { id: number; password_hash: string }
    | undefined;
  if (!row || !verifyPassword(parsed.data.currentPassword, row.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }
  if (parsed.data.currentPassword === parsed.data.newPassword) {
    res.status(400).json({ error: 'New password must be different from your current password.' });
    return;
  }

  const newHash = hashPassword(parsed.data.newPassword);
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(newHash, u.userId);

  recordAudit({
    actorRole: u.role,
    actorId: u.entityId,
    actorName: u.fullName,
    action: 'PASSWORD_CHANGED',
    entityType: 'User',
    entityId: u.entityId,
    details: { selfService: true },
    ipAddress: req.ip,
  });

  res.json({
    updated: true,
    mustChangePassword: false,
    message: 'Your password has been updated securely.',
  });
});

const registerBusinessSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  businessName: z.string().min(2),
  category: z.string().min(2).default('Retail & E-Commerce'),
  contactPerson: z.string().min(2),
  phone: z.string().min(8),
  businessRegNo: z.string().min(3),
  kraPin: z.string().min(5).default('P051000000A'),
  estimatedWeeklyOrders: z.string().default('10 - 30 orders/week'),
  area: z.string().min(2),
  pickupAddress: z.string().min(4),
  documents: z.array(documentUploadSchema).min(1, 'Please upload your Business Registration Certificate (PDF/JPG/PNG, max 2 MB)').max(MAX_DOCS_PER_APP, `Maximum ${MAX_DOCS_PER_APP} documents allowed`),
});

router.post('/register-business', (req, res) => {
  const parsed = registerBusinessSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message || 'Please complete all required business fields and upload your certificate';
    res.status(400).json({ error: firstMsg, issues: parsed.error.issues });
    return;
  }

  const hasCert = parsed.data.documents.some((d) => d.docType === 'Business Registration Certificate');
  if (!hasCert) {
    res.status(400).json({ error: 'Business Registration Certificate is mandatory for Coura onboarding review.' });
    return;
  }

  const db = getDb();
  const exists = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(parsed.data.email);
  if (exists) {
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const businessId = generateNextEntityId('BUS');
  const geo = NAIROBI_AREAS[parsed.data.area] || resolveLocalPlace(`${parsed.data.area} ${parsed.data.pickupAddress}`) || NAIROBI_AREAS['Nairobi - CBD'];
  const passHash = hashPassword(parsed.data.password);

  const uRes = db.prepare(
    `INSERT INTO users (email, password_hash, role, full_name, entity_id, department, job_title) VALUES (?, ?, 'BUSINESS', ?, ?, 'Business Partner', 'Partner Account')`
  ).run(parsed.data.email, passHash, parsed.data.businessName, businessId);

  db.prepare(
    `INSERT INTO businesses (
      business_id, user_id, name, category, area, status, contact_person, phone_private,
      business_reg_no, kra_pin, estimated_weekly_orders, default_pickup_address, default_lat, default_lng
    ) VALUES (?, ?, ?, ?, ?, 'Pending', ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    businessId,
    Number(uRes.lastInsertRowid),
    parsed.data.businessName,
    parsed.data.category,
    parsed.data.area,
    parsed.data.contactPerson,
    parsed.data.phone,
    parsed.data.businessRegNo,
    parsed.data.kraPin.toUpperCase(),
    parsed.data.estimatedWeeklyOrders,
    parsed.data.pickupAddress,
    geo.lat,
    geo.lng
  );

  db.prepare(
    `INSERT INTO business_saved_addresses (business_id, label, area, address, lat, lng, contact_name)
     VALUES (?, 'Primary Dispatch Store', ?, ?, ?, ?, ?)`
  ).run(businessId, parsed.data.area, parsed.data.pickupAddress, geo.lat, geo.lng, parsed.data.contactPerson);

  const insertDoc = db.prepare(
    `INSERT INTO onboarding_documents (entity_type, entity_id, doc_type, file_name, mime_type, file_size_bytes, data_url, verification_status)
     VALUES ('BUSINESS', ?, ?, ?, ?, ?, ?, 'Pending')`
  );
  for (const doc of parsed.data.documents) {
    insertDoc.run(businessId, doc.docType, doc.fileName, doc.mimeType, doc.fileSizeBytes, doc.dataUrl);
  }

  recordAudit({
    actorRole: 'BUSINESS',
    actorId: businessId,
    actorName: parsed.data.businessName,
    action: 'BUSINESS_REGISTERED',
    entityType: 'Business',
    entityId: businessId,
    details: { area: parsed.data.area, regNo: parsed.data.businessRegNo, documentsUploaded: parsed.data.documents.length },
    ipAddress: req.ip,
  });

  emitNotification({
    targetRole: 'ADMIN',
    targetEntityId: 'HQ-BIANCA',
    eventType: 'BUSINESS_REGISTRATION',
    title: 'New Business Onboarding Package Submitted',
    message: `${parsed.data.businessName} (${businessId}) submitted ${parsed.data.documents.length} verification document(s) for review.`,
  });
  broadcastEvent('registry:updated', { type: 'business', businessId });

  const authUser = {
    userId: Number(uRes.lastInsertRowid),
    email: parsed.data.email,
    role: 'BUSINESS' as UserRole,
    fullName: parsed.data.businessName,
    entityId: businessId,
  };
  res.status(201).json({
    token: signToken(authUser),
    user: { ...authUser, accountStatus: 'Pending', permissions: getPermissionsForRole('BUSINESS') },
    message: 'Application and registration documents submitted! Coura Onboarding will review and verify your files before activating dispatch.',
  });
});

const registerRiderSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  fullName: z.string().min(2),
  phone: z.string().min(8),
  serviceArea: z.string().min(2),
  nationalIdNumber: z.string().min(5),
  licenceNumber: z.string().min(5),
  licenceExpiry: z.string().min(8).default('2028-12-31'),
  nextOfKinName: z.string().min(2).default('Next of Kin'),
  nextOfKinPhone: z.string().min(8).default('+254700000000'),
  vehicleType: z.enum(['Motorcycle', 'Van', 'Bicycle']),
  vehiclePlate: z.string().min(3),
  preferredCycle: z.enum(['Weekly', 'Monthly']).default('Weekly'),
  documents: z.array(documentUploadSchema).min(2, 'Please upload both your Driving Licence and National ID (PDF/JPG/PNG, max 2 MB each)').max(MAX_DOCS_PER_APP, `Maximum ${MAX_DOCS_PER_APP} documents allowed`),
});

router.post('/register-rider', (req, res) => {
  const parsed = registerRiderSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message || 'Please complete all required rider KYC fields and upload your Driving Licence & National ID';
    res.status(400).json({ error: firstMsg, issues: parsed.error.issues });
    return;
  }

  const hasDl = parsed.data.documents.some((d) => d.docType === 'Driving Licence');
  const hasId = parsed.data.documents.some((d) => d.docType === 'National ID');
  if (!hasDl || !hasId) {
    res.status(400).json({ error: 'Both Driving Licence and Kenya National ID uploads are mandatory for rider KYC.' });
    return;
  }

  const db = getDb();
  const exists = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(parsed.data.email);
  if (exists) {
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const riderId = generateNextEntityId('RID');
  const geo = NAIROBI_AREAS[parsed.data.serviceArea] || resolveLocalPlace(parsed.data.serviceArea) || NAIROBI_AREAS['Nairobi - CBD'];
  const passHash = hashPassword(parsed.data.password);

  const uRes = db.prepare(
    `INSERT INTO users (email, password_hash, role, full_name, entity_id, department, job_title) VALUES (?, ?, 'RIDER', ?, ?, 'Fleet Operations', 'Coura Rider')`
  ).run(parsed.data.email, passHash, parsed.data.fullName, riderId);

  db.prepare(
    `INSERT INTO riders (
      rider_id, user_id, name, service_area, status, availability, verified, preferred_cycle,
      phone_private, mpesa_phone_private, national_id_number, licence_number, licence_expiry,
      next_of_kin_name, next_of_kin_phone, vehicle_type, vehicle_plate, lat, lng
    ) VALUES (?, ?, ?, ?, 'Pending', 'Offline', 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    riderId,
    Number(uRes.lastInsertRowid),
    parsed.data.fullName,
    parsed.data.serviceArea,
    parsed.data.preferredCycle,
    parsed.data.phone,
    parsed.data.phone,
    parsed.data.nationalIdNumber,
    parsed.data.licenceNumber,
    parsed.data.licenceExpiry,
    parsed.data.nextOfKinName,
    parsed.data.nextOfKinPhone,
    parsed.data.vehicleType,
    parsed.data.vehiclePlate.toUpperCase(),
    geo.lat,
    geo.lng
  );

  const insertDoc = db.prepare(
    `INSERT INTO onboarding_documents (entity_type, entity_id, doc_type, file_name, mime_type, file_size_bytes, data_url, verification_status)
     VALUES ('RIDER', ?, ?, ?, ?, ?, ?, 'Pending')`
  );
  for (const doc of parsed.data.documents) {
    insertDoc.run(riderId, doc.docType, doc.fileName, doc.mimeType, doc.fileSizeBytes, doc.dataUrl);
  }

  recordAudit({
    actorRole: 'RIDER',
    actorId: riderId,
    actorName: parsed.data.fullName,
    action: 'RIDER_REGISTERED_KYC',
    entityType: 'Rider',
    entityId: riderId,
    details: { serviceArea: parsed.data.serviceArea, vehiclePlate: parsed.data.vehiclePlate, documentsUploaded: parsed.data.documents.length },
    ipAddress: req.ip,
  });

  emitNotification({
    targetRole: 'ADMIN',
    targetEntityId: 'HQ-BIANCA',
    eventType: 'KYC_PENDING',
    title: 'New Rider KYC Package Submitted',
    message: `${parsed.data.fullName} (${riderId}) uploaded ${parsed.data.documents.length} KYC documents for verification.`,
  });
  broadcastEvent('registry:updated', { type: 'rider', riderId });

  const authUser = {
    userId: Number(uRes.lastInsertRowid),
    email: parsed.data.email,
    role: 'RIDER' as UserRole,
    fullName: parsed.data.fullName,
    entityId: riderId,
  };
  res.status(201).json({
    token: signToken(authUser),
    user: { ...authUser, accountStatus: 'Pending', permissions: getPermissionsForRole('RIDER') },
    message: 'Rider KYC submitted! Coura Onboarding will verify your Driving Licence, National ID & Vehicle details before activation.',
  });
});

// Allow Pending / Changes Requested applicants to upload additional/corrected documents (strictly <= 4 docs, <= 2 MB)
router.post('/upload-document', requireAuth, (req, res) => {
  const u = req.user!;
  if (u.role !== 'BUSINESS' && u.role !== 'RIDER') {
    res.status(403).json({ error: 'Only Business or Rider accounts can upload onboarding documents' });
    return;
  }
  const parsed = documentUploadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid document upload (max 2 MB, PDF/JPG/PNG)' });
    return;
  }
  const db = getDb();
  const count = (
    db.prepare('SELECT COUNT(*) as c FROM onboarding_documents WHERE entity_type = ? AND entity_id = ?').get(u.role, u.entityId) as { c: number }
  ).c;
  if (count >= MAX_DOCS_PER_APP) {
    res.status(400).json({ error: `Document upload limit reached (maximum ${MAX_DOCS_PER_APP} documents per application).` });
    return;
  }

  const doc = parsed.data;
  const r = db.prepare(
    `INSERT INTO onboarding_documents (entity_type, entity_id, doc_type, file_name, mime_type, file_size_bytes, data_url, verification_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending')`
  ).run(u.role, u.entityId, doc.docType, doc.fileName, doc.mimeType, doc.fileSizeBytes, doc.dataUrl);

  // If changes were requested, move back to Pending for re-review
  if (u.role === 'BUSINESS') {
    db.prepare(`UPDATE businesses SET status = 'Pending' WHERE business_id = ? AND status = 'Changes Requested'`).run(u.entityId);
  } else {
    db.prepare(`UPDATE riders SET status = 'Pending' WHERE rider_id = ? AND status = 'Changes Requested'`).run(u.entityId);
  }

  recordAudit({
    actorRole: u.role,
    actorId: u.entityId,
    actorName: u.fullName,
    action: 'ONBOARDING_DOC_UPLOADED',
    entityType: u.role === 'BUSINESS' ? 'Business' : 'Rider',
    entityId: u.entityId,
    details: { docType: doc.docType, fileName: doc.fileName, fileSizeBytes: doc.fileSizeBytes },
    ipAddress: req.ip,
  });

  res.status(201).json({
    document: db.prepare('SELECT id, doc_type, file_name, mime_type, file_size_bytes, verification_status, uploaded_at FROM onboarding_documents WHERE id = ?').get(r.lastInsertRowid),
  });
});

router.get('/me', requireAuth, (req, res) => {
  const db = getDb();
  const u = req.user!;
  let profile: unknown = null;
  let accountStatus = 'Approved';
  let documents: unknown[] = [];

  if (u.role === 'RIDER') {
    const r = db.prepare('SELECT * FROM riders WHERE rider_id = ?').get(u.entityId) as Record<string, unknown> | undefined;
    profile = r || null;
    accountStatus = (r?.status as string) || 'Pending';
    documents = db.prepare(
      'SELECT id, doc_type, file_name, mime_type, file_size_bytes, verification_status, reviewer_note, uploaded_at FROM onboarding_documents WHERE entity_type = ? AND entity_id = ? ORDER BY id ASC'
    ).all('RIDER', u.entityId);
  } else if (u.role === 'BUSINESS') {
    const b = db.prepare('SELECT * FROM businesses WHERE business_id = ?').get(u.entityId) as Record<string, unknown> | undefined;
    profile = b || null;
    accountStatus = (b?.status as string) || 'Pending';
    documents = db.prepare(
      'SELECT id, doc_type, file_name, mime_type, file_size_bytes, verification_status, reviewer_note, uploaded_at FROM onboarding_documents WHERE entity_type = ? AND entity_id = ? ORDER BY id ASC'
    ).all('BUSINESS', u.entityId);
  }
  res.json({ user: { ...u, accountStatus, permissions: u.permissions || getPermissionsForRole(u.role) }, profile, documents });
});

export default router;
