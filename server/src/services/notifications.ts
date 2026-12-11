import type { Server as SocketServer } from 'socket.io';
import { getDb } from '../db/database';

let ioInstance: SocketServer | null = null;

export function setSocketServer(io: SocketServer): void {
  ioInstance = io;
}

export function getSocketServer(): SocketServer | null {
  return ioInstance;
}

export interface NotificationInput {
  targetRole: 'ADMIN' | 'BUSINESS' | 'RIDER' | 'ALL';
  targetEntityId?: string | null;
  eventType: string;
  title: string;
  message: string;
  deliveryId?: string | null;
}

export function emitNotification(input: NotificationInput): void {
  const db = getDb();
  const result = db.prepare(
    `INSERT INTO notifications (target_role, target_entity_id, event_type, title, message, delivery_id)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    input.targetRole,
    input.targetEntityId ?? null,
    input.eventType,
    input.title,
    input.message,
    input.deliveryId ?? null
  );

  const created = db.prepare('SELECT * FROM notifications WHERE id = ?').get(result.lastInsertRowid);

  if (ioInstance) {
    if (input.targetRole === 'ADMIN') {
      ioInstance.to('role:ADMIN').emit('notification', created);
    } else if (input.targetEntityId) {
      ioInstance.to(`entity:${input.targetEntityId}`).emit('notification', created);
    } else if (input.targetRole === 'ALL') {
      ioInstance.emit('notification', created);
    }
  }
}

export function broadcastEvent(event: string, payload: unknown, rooms?: string[]): void {
  if (!ioInstance) return;
  if (!rooms || rooms.length === 0) {
    ioInstance.emit(event, payload);
    return;
  }
  for (const room of rooms) {
    ioInstance.to(room).emit(event, payload);
  }
}
