import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

let dbInstance: DatabaseSync | null = null;

export function getDbPath(): string {
  if (process.env.DB_PATH) {
    return process.env.DB_PATH;
  }
  const dataDir = path.resolve(__dirname, '../../data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return path.join(dataDir, 'courier_nairobi.db');
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    const dbPath = getDbPath();
    dbInstance = new DatabaseSync(dbPath);
    const distSchemaPath = path.join(__dirname, 'schema.sql');
    const srcSchemaPath = path.resolve(__dirname, '../../src/db/schema.sql');
    const schemaPath = fs.existsSync(distSchemaPath) ? distSchemaPath : srcSchemaPath;
    const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
    dbInstance.exec(schemaSql);
    // Safe forward migration if upgrading from an earlier local DB schema
    const bizCols = dbInstance.prepare('PRAGMA table_info(businesses)').all() as Array<{ name: string }>;
    if (bizCols.length > 0 && !bizCols.some((c) => c.name === 'kra_pin')) {
      dbInstance.exec(`
        PRAGMA foreign_keys = OFF;
        DROP TABLE IF EXISTS onboarding_documents;
        DROP TABLE IF EXISTS marketing_seo_items;
        DROP TABLE IF EXISTS social_media_posts;
        DROP TABLE IF EXISTS engagement_events;
        DROP TABLE IF EXISTS audit_logs;
        DROP TABLE IF EXISTS support_tickets;
        DROP TABLE IF EXISTS notifications;
        DROP TABLE IF EXISTS masked_messages;
        DROP TABLE IF EXISTS financial_adjustments;
        DROP TABLE IF EXISTS settlement_payments;
        DROP TABLE IF EXISTS settlement_periods;
        DROP TABLE IF EXISTS delivery_offers;
        DROP TABLE IF EXISTS deliveries;
        DROP TABLE IF EXISTS business_saved_addresses;
        DROP TABLE IF EXISTS riders;
        DROP TABLE IF EXISTS businesses;
        DROP TABLE IF EXISTS system_config;
        DROP TABLE IF EXISTS users;
        PRAGMA foreign_keys = ON;
      `);
      dbInstance.exec(schemaSql);
    }
    // Non-destructive forward migration for distance pricing columns on deliveries & user staff fields
    const delCols = dbInstance.prepare('PRAGMA table_info(deliveries)').all() as Array<{ name: string }>;
    if (delCols.length > 0 && !delCols.some((c) => c.name === 'distance_km')) {
      dbInstance.exec('ALTER TABLE deliveries ADD COLUMN distance_km REAL NOT NULL DEFAULT 0');
    }
    if (delCols.length > 0 && !delCols.some((c) => c.name === 'pricing_summary')) {
      dbInstance.exec('ALTER TABLE deliveries ADD COLUMN pricing_summary TEXT');
    }
    if (delCols.length > 0 && !delCols.some((c) => c.name === 'payment_status')) {
      dbInstance.exec(`
        ALTER TABLE deliveries ADD COLUMN payment_mode TEXT NOT NULL DEFAULT 'ON_APP_WALLET';
        ALTER TABLE deliveries ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'Unpaid';
        ALTER TABLE deliveries ADD COLUMN business_payment_confirmed INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE deliveries ADD COLUMN business_payment_confirmed_at TEXT;
        ALTER TABLE deliveries ADD COLUMN business_payment_ref TEXT;
        ALTER TABLE deliveries ADD COLUMN rider_payment_confirmed INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE deliveries ADD COLUMN rider_payment_confirmed_at TEXT;
        ALTER TABLE deliveries ADD COLUMN rider_payment_note TEXT;
        ALTER TABLE deliveries ADD COLUMN commission_remitted INTEGER NOT NULL DEFAULT 0;
      `);
    }
    const riderCols = dbInstance.prepare('PRAGMA table_info(riders)').all() as Array<{ name: string }>;
    if (riderCols.length > 0 && !riderCols.some((c) => c.name === 'payout_preference')) {
      dbInstance.exec(`ALTER TABLE riders ADD COLUMN payout_preference TEXT NOT NULL DEFAULT 'ON_APP_WALLET'`);
    }
    const userCols = dbInstance.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
    if (userCols.length > 0 && !userCols.some((c) => c.name === 'must_change_password')) {
      dbInstance.exec(`
        PRAGMA foreign_keys = OFF;
        DROP TABLE IF EXISTS onboarding_documents;
        DROP TABLE IF EXISTS distance_pricing_tiers;
        DROP TABLE IF EXISTS distance_pricing_model;
        DROP TABLE IF EXISTS marketing_seo_items;
        DROP TABLE IF EXISTS social_media_posts;
        DROP TABLE IF EXISTS engagement_events;
        DROP TABLE IF EXISTS audit_logs;
        DROP TABLE IF EXISTS support_tickets;
        DROP TABLE IF EXISTS notifications;
        DROP TABLE IF EXISTS masked_messages;
        DROP TABLE IF EXISTS financial_adjustments;
        DROP TABLE IF EXISTS settlement_payments;
        DROP TABLE IF EXISTS settlement_periods;
        DROP TABLE IF EXISTS delivery_offers;
        DROP TABLE IF EXISTS deliveries;
        DROP TABLE IF EXISTS business_saved_addresses;
        DROP TABLE IF EXISTS riders;
        DROP TABLE IF EXISTS businesses;
        DROP TABLE IF EXISTS system_config;
        DROP TABLE IF EXISTS users;
        PRAGMA foreign_keys = ON;
      `);
      dbInstance.exec(schemaSql);
    }
  }
  return dbInstance;
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function resetDbConnection(): DatabaseSync {
  closeDb();
  return getDb();
}
