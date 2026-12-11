import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';
import { getDb } from '../db/database';

const JWT_SECRET = process.env.JWT_SECRET || 'coura-deliveries-company-owned-secret-key-2026';
const JWT_EXPIRES_IN = '24h';

export type UserRole = 'ADMIN' | 'STAFF_BRANHAM' | 'STAFF_PATRICIA' | 'STAFF_CUSTOM' | 'BUSINESS' | 'RIDER';

export const HQ_ROLES: UserRole[] = ['ADMIN', 'STAFF_BRANHAM', 'STAFF_PATRICIA', 'STAFF_CUSTOM'];

export interface StaffPermissions {
  canViewOverview: boolean;
  canViewInsights: boolean;
  canManageDispatch: boolean;
  canOnboardBusinesses: boolean;
  canManageRiders: boolean;
  canViewFinanceSummary: boolean;
  canViewFinanceDetailed: boolean;
  canApproveSettlements: boolean;
  canManageSocialMedia: boolean;
  canManageMarketingSeo: boolean;
  canManageResearch: boolean;
  canManageTechnical: boolean;
  canViewAuditLogs: boolean;
}

export function getPermissionsForRole(role: UserRole): StaffPermissions {
  if (role === 'ADMIN') {
    // Bianca: Full Owner + Technical Admin + All Departments
    return {
      canViewOverview: true,
      canViewInsights: true,
      canManageDispatch: true,
      canOnboardBusinesses: true,
      canManageRiders: true,
      canViewFinanceSummary: true,
      canViewFinanceDetailed: true,
      canApproveSettlements: true,
      canManageSocialMedia: true,
      canManageMarketingSeo: true,
      canManageResearch: true,
      canManageTechnical: true,
      canViewAuditLogs: true,
    };
  }
  if (role === 'STAFF_BRANHAM') {
    // Branham: Marketing, Research, SEO, Sales & Detailed Financials/Expansion
    return {
      canViewOverview: true,
      canViewInsights: true,
      canManageDispatch: false,
      canOnboardBusinesses: false,
      canManageRiders: false,
      canViewFinanceSummary: true,
      canViewFinanceDetailed: true,
      canApproveSettlements: false,
      canManageSocialMedia: false,
      canManageMarketingSeo: true,
      canManageResearch: true,
      canManageTechnical: false,
      canViewAuditLogs: false,
    };
  }
  if (role === 'STAFF_PATRICIA') {
    // Patricia: Social Media, Marketing, Sales Overview, Business Onboarding & Finance Summary ONLY (not detailed)
    return {
      canViewOverview: true,
      canViewInsights: true,
      canManageDispatch: false,
      canOnboardBusinesses: true,
      canManageRiders: false,
      canViewFinanceSummary: true,
      canViewFinanceDetailed: false,
      canApproveSettlements: false,
      canManageSocialMedia: true,
      canManageMarketingSeo: true,
      canManageResearch: false,
      canManageTechnical: false,
      canViewAuditLogs: false,
    };
  }
  if (role === 'STAFF_CUSTOM') {
    return {
      canViewOverview: true,
      canViewInsights: false,
      canManageDispatch: false,
      canOnboardBusinesses: false,
      canManageRiders: false,
      canViewFinanceSummary: false,
      canViewFinanceDetailed: false,
      canApproveSettlements: false,
      canManageSocialMedia: false,
      canManageMarketingSeo: false,
      canManageResearch: false,
      canManageTechnical: false,
      canViewAuditLogs: false,
    };
  }
  return {
    canViewOverview: false,
    canViewInsights: false,
    canManageDispatch: false,
    canOnboardBusinesses: false,
    canManageRiders: false,
    canViewFinanceSummary: false,
    canViewFinanceDetailed: false,
    canApproveSettlements: false,
    canManageSocialMedia: false,
    canManageMarketingSeo: false,
    canManageResearch: false,
    canManageTechnical: false,
    canViewAuditLogs: false,
  };
}

export function resolveUserPermissions(role: UserRole, customPermissionsJson?: string | null): StaffPermissions {
  const base = getPermissionsForRole(role);
  if (role === 'ADMIN') return base;
  if (!customPermissionsJson) return base;
  try {
    const parsed = JSON.parse(customPermissionsJson) as Partial<StaffPermissions>;
    return {
      ...base,
      ...parsed,
      canViewOverview: parsed.canViewOverview !== undefined ? Boolean(parsed.canViewOverview) : true,
    };
  } catch {
    return base;
  }
}

export interface AuthUser {
  userId: number;
  username?: string | null;
  email: string;
  role: UserRole;
  fullName: string;
  entityId: string;
  department?: string;
  jobTitle?: string;
  mustChangePassword?: boolean;
  permissions?: StaffPermissions;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, key] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function signToken(payload: AuthUser): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

export function verifyToken(token: string): AuthUser {
  return jwt.verify(token, JWT_SECRET) as AuthUser;
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = authHeader.slice(7);
  try {
    const decoded = verifyToken(token);
    const db = getDb();
    const row = db
      .prepare('SELECT id, username, email, role, full_name, entity_id, department, job_title, custom_permissions_json, must_change_password, is_active FROM users WHERE id = ?')
      .get(decoded.userId) as
      | {
          id: number;
          username: string | null;
          email: string | null;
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

    if (!row) {
      res.status(401).json({ error: 'Account no longer exists' });
      return;
    }
    if (!row.is_active) {
      res.status(403).json({ error: 'Account has been disabled by Coura Deliveries administration' });
      return;
    }
    req.user = {
      userId: row.id,
      username: row.username,
      email: row.email || '',
      role: row.role,
      fullName: row.full_name,
      entityId: row.entity_id,
      department: row.department,
      jobTitle: row.job_title,
      mustChangePassword: Boolean(row.must_change_password),
      permissions: resolveUserPermissions(row.role, row.custom_permissions_json),
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: `Access denied for role ${req.user.role}.` });
      return;
    }
    next();
  };
}

export function requirePermission(...perms: Array<keyof StaffPermissions>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (req.user.role === 'ADMIN') {
      next();
      return;
    }
    const p = req.user.permissions || getPermissionsForRole(req.user.role);
    const allowed = perms.some((k) => Boolean(p[k]));
    if (!allowed) {
      res.status(403).json({ error: 'Your HQ account does not have permission to access this department.' });
      return;
    }
    next();
  };
}
