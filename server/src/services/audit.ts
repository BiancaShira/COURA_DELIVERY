import { getDb } from '../db/database';

export interface AuditEntryInput {
  actorRole: string;
  actorId: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}

export function recordAudit(entry: AuditEntryInput): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO audit_logs (actor_role, actor_id, actor_name, action, entity_type, entity_id, details_json, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    entry.actorRole,
    entry.actorId,
    entry.actorName,
    entry.action,
    entry.entityType,
    entry.entityId,
    JSON.stringify(entry.details ?? {}),
    entry.ipAddress || '127.0.0.1'
  );
}
