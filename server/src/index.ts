import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { Server as SocketServer } from 'socket.io';
import { seedDatabase } from './db/seed';
import { verifyToken } from './services/auth';
import { setSocketServer } from './services/notifications';
import authRoutes from './routes/auth.routes';
import adminRoutes from './routes/admin.routes';
import businessRoutes from './routes/business.routes';
import riderRoutes from './routes/rider.routes';
import deliveriesRoutes from './routes/deliveries.routes';
import financeRoutes from './routes/finance.routes';
import messagingRoutes from './routes/messaging.routes';
import publicRoutes from './routes/public.routes';

export function createApp() {
  seedDatabase(false);

  const app = express();
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    })
  );
  app.use(cors());
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      platform: 'Coura Deliveries - Nairobi Courier & Delivery Management Platform',
      launchCity: 'Nairobi',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/business', businessRoutes);
  app.use('/api/rider', riderRoutes);
  app.use('/api/deliveries', deliveriesRoutes);
  app.use('/api/finance', financeRoutes);
  app.use('/api/comms', messagingRoutes);
  app.use('/api/public', publicRoutes);

  // Serve built React frontend + PWA + Coura HQ portal all on ONE single port!
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist, { dotfiles: 'allow' }));
    app.get(/^(?!\/api\/|\/socket\.io\/).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'), { dotfiles: 'allow' });
    });
  }

  return app;
}

function isPortAvailable(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const tester = net
      .createServer()
      .once('error', () => resolve(false))
      .once('listening', () => {
        tester.close(() => resolve(true));
      })
      .listen(port, host);
  });
}

async function pickAvailablePort(preferred: number, host: string): Promise<number> {
  const candidates = [preferred, 4000, 4001, 4040, 8080, 8081, 8082, 8888, 9000];
  const seen = new Set<number>();
  for (const p of candidates) {
    if (seen.has(p)) continue;
    seen.add(p);
    if (await isPortAvailable(p, host)) {
      return p;
    }
  }
  return 0; // Let OS assign any free port
}

function getNetworkIPv4Addresses(): Array<{ iface: string; ip: string }> {
  const nets = os.networkInterfaces();
  const list: Array<{ iface: string; ip: string }> = [];
  for (const [iface, addrs] of Object.entries(nets)) {
    for (const a of addrs || []) {
      if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) {
        list.push({ iface, ip: a.address });
      }
    }
  }
  return list;
}

async function startServer() {
  const HOST = process.env.HOST || '0.0.0.0';
  const PREFERRED_PORT = Number(process.env.PORT || 4000);
  const PORT = await pickAvailablePort(PREFERRED_PORT, HOST);

  const app = createApp();
  const server = http.createServer(app);
  const io = new SocketServer(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) {
      next();
      return;
    }
    try {
      const user = verifyToken(String(token));
      (socket as any).user = user;
      next();
    } catch {
      next();
    }
  });

  io.on('connection', (socket) => {
    const user = (socket as any).user;
    if (user) {
      socket.join(`role:${user.role}`);
      if (['ADMIN', 'STAFF_BRANHAM', 'STAFF_PATRICIA', 'STAFF_CUSTOM'].includes(user.role)) {
        socket.join('role:ADMIN');
      }
      socket.join(`entity:${user.entityId}`);
    }
    socket.on('disconnect', () => {
      // clean disconnect
    });
  });

  setSocketServer(io);

  server.listen(PORT, HOST, () => {
    const addr = server.address();
    const activePort = typeof addr === 'object' && addr ? addr.port : PORT;
    const lanIps = getNetworkIPv4Addresses();

    console.log('\n============================================================');
    console.log('  COURA DELIVERIES - UNIFIED SINGLE-PORT SERVER RUNNING');
    console.log('============================================================');
    console.log(`  Bound Interface : ${HOST} (ALL network IPs enabled)`);
    console.log(`  Active Port     : ${activePort}`);
    console.log('');
    console.log('  LOCAL ACCESS (This Laptop):');
    console.log(`    Public Site & Customer Login : http://localhost:${activePort}/`);
    console.log(`    Business & Rider Login       : http://localhost:${activePort}/login`);
    console.log(`    Coura HQ Admin & Staff URL   : http://localhost:${activePort}/coura-hq`);
    console.log(`    API Health Check             : http://localhost:${activePort}/api/health`);
    if (lanIps.length > 0) {
      console.log('');
      console.log('  NETWORK ACCESS (Phones, Tablets & Other Laptops on Wi-Fi/LAN):');
      for (const item of lanIps) {
        console.log(`    [${item.iface}] Public Site : http://${item.ip}:${activePort}/`);
        console.log(`    [${item.iface}] Coura HQ    : http://${item.ip}:${activePort}/coura-hq`);
      }
    }
    console.log('============================================================\n');
  });
}

if (require.main === module) {
  startServer();
}
