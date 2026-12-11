import { getDb } from '../db/database';

export function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function hasActiveConflictingDelivery(riderId: string, excludeDeliveryId?: string): boolean {
  const db = getDb();
  const activeSql = `status IN ('Order Assigned', 'Order Picked', 'In Transit', 'Assigned', 'In transit')`;
  const row = excludeDeliveryId
    ? (db.prepare(
        `SELECT COUNT(*) as cnt FROM deliveries
         WHERE rider_id = ? AND ${activeSql} AND delivery_id != ?`
      ).get(riderId, excludeDeliveryId) as { cnt: number })
    : (db.prepare(
        `SELECT COUNT(*) as cnt FROM deliveries
         WHERE rider_id = ? AND ${activeSql}`
      ).get(riderId) as { cnt: number });
  return row.cnt > 0;
}

export interface RiderCandidate {
  rider_id: string;
  name: string;
  service_area: string;
  availability: string;
  rating: number | null;
  lat: number;
  lng: number;
  distanceKm: number;
  score: number;
}

export function findBestAvailableRider(
  pickupLat: number,
  pickupLng: number,
  excludeRiderIds: string[] = []
): RiderCandidate | null {
  const db = getDb();
  const candidates = db.prepare(
    `SELECT rider_id, name, service_area, availability, rating, lat, lng
     FROM riders
     WHERE status = 'Approved' AND verified = 1 AND availability = 'Available'`
  ).all() as Array<{
    rider_id: string;
    name: string;
    service_area: string;
    availability: string;
    rating: number | null;
    lat: number;
    lng: number;
  }>;

  const eligible: RiderCandidate[] = [];
  for (const r of candidates) {
    if (excludeRiderIds.includes(r.rider_id)) continue;
    if (hasActiveConflictingDelivery(r.rider_id)) continue;
    const distanceKm = haversineDistanceKm(pickupLat, pickupLng, r.lat, r.lng);
    const ratingBoost = (r.rating ?? 4.0) * 0.4;
    // Lower score = better match (primarily nearest GPS distance, tie-broken by higher rating)
    const score = distanceKm - ratingBoost;
    eligible.push({ ...r, distanceKm, score });
  }

  eligible.sort((a, b) => a.score - b.score);
  return eligible[0] || null;
}

export function estimateDeliveryFeeKes(pickupLat: number, pickupLng: number, dropoffLat: number, dropoffLng: number, weightKg = 1.5): {
  distanceKm: number;
  estimatedFeeKes: number;
} {
  const distanceKm = Math.max(1.2, haversineDistanceKm(pickupLat, pickupLng, dropoffLat, dropoffLng));
  const baseFee = 160;
  const perKm = 28;
  const weightSurcharge = weightKg > 5 ? (weightKg - 5) * 20 : 0;
  const raw = baseFee + distanceKm * perKm + weightSurcharge;
  // Round to nearest KES 10
  const estimatedFeeKes = Math.max(180, Math.round(raw / 10) * 10);
  return { distanceKm, estimatedFeeKes };
}

export function generateNextDeliveryId(): string {
  const db = getDb();
  const rows = db.prepare('SELECT delivery_id FROM deliveries').all() as Array<{ delivery_id: string }>;
  let maxNum = 0;
  for (const row of rows) {
    const match = row.delivery_id.match(/DEL-(\d+)/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `DEL-${String(maxNum + 1).padStart(4, '0')}`;
}

export function generateNextEntityId(prefix: 'RID' | 'BUS'): string {
  const db = getDb();
  const table = prefix === 'RID' ? 'riders' : 'businesses';
  const col = prefix === 'RID' ? 'rider_id' : 'business_id';
  const rows = db.prepare(`SELECT ${col} as id FROM ${table}`).all() as Array<{ id: string }>;
  let maxNum = 0;
  for (const row of rows) {
    const match = row.id.match(new RegExp(`${prefix}-(\\d+)`));
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;
}
