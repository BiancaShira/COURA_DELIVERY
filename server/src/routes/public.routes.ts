import { Router } from 'express';
import os from 'node:os';
import { getDb } from '../db/database';
import { NAIROBI_AREAS } from '../db/seed';

const router = Router();

router.get('/app-info', (req, res) => {
  const port = req.socket.localPort || 4000;
  const nets = os.networkInterfaces();
  const lanUrls: string[] = [];
  for (const list of Object.values(nets)) {
    for (const n of list || []) {
      if (n.family === 'IPv4' && !n.internal) {
        lanUrls.push(`http://${n.address}:${port}`);
      }
    }
  }
  const host = req.get('host') || `localhost:${port}`;
  const origin = `${req.protocol}://${host}`;
  res.json({
    appName: 'Coura Deliveries',
    origin,
    lanUrls,
    pwaReady: true,
    desktopDownloadUrl: '/api/public/download-app?platform=windows',
    mobileLauncherUrl: '/api/public/download-app?platform=mobile',
  });
});

router.get('/download-app', (req, res) => {
  const platform = String(req.query.platform || 'windows').toLowerCase();
  const host = req.get('host') || 'localhost:4000';
  const origin = `${req.protocol}://${host}`;

  if (platform === 'windows' || platform === 'desktop') {
    const shortcut = `[InternetShortcut]\r\nURL=${origin}/\r\nIconIndex=0\r\n`;
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="Coura-Deliveries-App.url"');
    res.send(shortcut);
    return;
  }

  // Standalone HTML app launcher for macOS / Linux / Android / iOS bookmarks
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Coura Deliveries App Launcher</title>
<meta http-equiv="refresh" content="0;url=${origin}/" />
</head>
<body style="font-family:Arial,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#faf5ff;color:#1e293b;">
  <div style="text-align:center;padding:24px;background:#fff;border-radius:16px;border:1px solid #e9d5ff;max-width:360px;">
    <h2 style="color:#6d28d9;margin:0 0 8px;">Coura Deliveries</h2>
    <p style="font-size:14px;margin:0 0 16px;">Opening Coura Deliveries App...</p>
    <a href="${origin}/" style="display:inline-block;padding:10px 20px;background:#f97316;color:#fff;text-decoration:none;border-radius:10px;font-weight:bold;">Launch App Now</a>
  </div>
</body>
</html>`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="Coura-Deliveries-Launcher.html"');
  res.send(html);
});

router.get('/areas', (_req, res) => {
  const areas = Object.entries(NAIROBI_AREAS).map(([name, info]) => ({
    name,
    lat: info.lat,
    lng: info.lng,
    sampleAddress: info.sampleAddress,
  }));
  res.json({ launchCity: 'Nairobi', areas });
});

// Recipient Live Tracking - exposes ONLY recipient-safe delivery progress & POD PIN
router.get('/track/:deliveryId', (req, res) => {
  const db = getDb();
  const row = db.prepare(`
    SELECT d.delivery_id, d.delivery_date, d.status, d.pickup_area, d.dropoff_area, d.dropoff_address,
      d.package_description, d.recipient_name, d.pod_pin,
      d.created_at, d.pickup_confirmed_at, d.delivered_at, d.pod_recipient_signed_by, d.pod_notes,
      d.pickup_lat, d.pickup_lng, d.dropoff_lat, d.dropoff_lng,
      b.name as business_name,
      r.name as rider_first_name, r.vehicle_type, r.vehicle_plate,
      r.lat as rider_lat, r.lng as rider_lng
    FROM deliveries d
    JOIN businesses b ON b.business_id = d.business_id
    LEFT JOIN riders r ON r.rider_id = d.rider_id
    WHERE UPPER(d.delivery_id) = UPPER(?)
  `).get(String(req.params.deliveryId)) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Tracking number not found. Check your Delivery ID (e.g., DEL-0015).' });
    return;
  }

  const showLiveRiderCoords = row.status === 'Assigned' || row.status === 'In transit';

  res.json({
    tracking: {
      deliveryId: row.delivery_id,
      deliveryDate: row.delivery_date,
      status: row.status,
      senderBusiness: row.business_name,
      pickupArea: row.pickup_area,
      dropoffArea: row.dropoff_area,
      dropoffAddress: row.dropoff_address,
      packageDescription: row.package_description,
      recipientName: row.recipient_name,
      podPin: row.pod_pin,
      riderName: row.rider_first_name || 'Awaiting assignment',
      vehicleType: row.vehicle_type || null,
      vehiclePlate: row.vehicle_plate || null,
      createdAt: row.created_at,
      pickupConfirmedAt: row.pickup_confirmed_at,
      deliveredAt: row.delivered_at,
      podSignedBy: row.pod_recipient_signed_by,
      podNotes: row.pod_notes,
      pickupCoords: { lat: row.pickup_lat, lng: row.pickup_lng },
      dropoffCoords: { lat: row.dropoff_lat, lng: row.dropoff_lng },
      riderCoords: showLiveRiderCoords && row.rider_lat ? { lat: row.rider_lat, lng: row.rider_lng } : null,
    },
  });
});

export default router;
