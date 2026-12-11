-- Company-Owned Courier & Delivery Management System (Nairobi)
-- Relational SQL Schema (SQLite / PostgreSQL-compatible design)

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE,
  email TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('ADMIN', 'STAFF_BRANHAM', 'STAFF_PATRICIA', 'STAFF_CUSTOM', 'BUSINESS', 'RIDER')),
  full_name TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT 'Operations',
  job_title TEXT NOT NULL DEFAULT 'Member',
  custom_permissions_json TEXT,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS system_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  commission_model TEXT NOT NULL DEFAULT 'Same percentage for all riders',
  commission_model_status TEXT NOT NULL DEFAULT 'Open',
  settlement_cycle_policy TEXT NOT NULL DEFAULT 'Company chooses weekly or monthly',
  settlement_cycle_status TEXT NOT NULL DEFAULT 'Open',
  company_cycle_choice TEXT NOT NULL DEFAULT 'Weekly',
  hosting_decision TEXT NOT NULL DEFAULT 'Company cloud with on-premises backup',
  hosting_status TEXT NOT NULL DEFAULT 'Open',
  commission_collection TEXT NOT NULL DEFAULT 'Deduct from rider earnings and settle with company',
  commission_collection_status TEXT NOT NULL DEFAULT 'Open',
  default_commission_rate REAL NOT NULL DEFAULT 0.15,
  currency TEXT NOT NULL DEFAULT 'KES',
  launch_city TEXT NOT NULL DEFAULT 'Nairobi',
  working_days_per_month INTEGER NOT NULL DEFAULT 26,
  active_scenario TEXT NOT NULL DEFAULT 'Base',
  scenarios_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT NOT NULL DEFAULT 'ADM-001'
);

CREATE TABLE IF NOT EXISTS distance_pricing_model (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  pricing_mode TEXT NOT NULL DEFAULT 'TIERED' CHECK (pricing_mode IN ('TIERED', 'PER_KM')),
  base_fee_kes REAL NOT NULL DEFAULT 150,
  included_km REAL NOT NULL DEFAULT 3,
  per_km_rate_kes REAL NOT NULL DEFAULT 35,
  beyond_max_tier_per_km_kes REAL NOT NULL DEFAULT 30,
  minimum_fee_kes REAL NOT NULL DEFAULT 150,
  rounding_step_kes INTEGER NOT NULL DEFAULT 10,
  weight_free_limit_kg REAL NOT NULL DEFAULT 5,
  extra_kg_rate_kes REAL NOT NULL DEFAULT 20,
  road_distance_factor REAL NOT NULL DEFAULT 1.25,
  pickup_boundary_label TEXT NOT NULL DEFAULT 'Nairobi & Environs',
  pickup_max_radius_km REAL NOT NULL DEFAULT 55,
  dropoff_coverage_label TEXT NOT NULL DEFAULT 'Deliver Anywhere (Nairobi, Environs & Nationwide)',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT NOT NULL DEFAULT 'HQ-BIANCA'
);

CREATE TABLE IF NOT EXISTS distance_pricing_tiers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT NOT NULL,
  min_km REAL NOT NULL,
  max_km REAL NOT NULL,
  price_kes REAL NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS riders (
  rider_id TEXT PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  name TEXT NOT NULL,
  service_area TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Approved', 'Pending', 'Under Review', 'Documents Verified', 'Changes Requested', 'Rejected', 'Suspended')),
  availability TEXT NOT NULL DEFAULT 'Offline' CHECK (availability IN ('Available', 'Busy', 'Offline')),
  verified INTEGER NOT NULL DEFAULT 0,
  rating REAL,
  commission_rate_override REAL,
  preferred_cycle TEXT NOT NULL DEFAULT 'Weekly' CHECK (preferred_cycle IN ('Weekly', 'Monthly')),
  payout_preference TEXT NOT NULL DEFAULT 'ON_APP_WALLET' CHECK (payout_preference IN ('ON_APP_WALLET', 'DIRECT_SEPARATE')),
  phone_private TEXT NOT NULL,
  mpesa_phone_private TEXT NOT NULL,
  national_id_number TEXT NOT NULL,
  licence_number TEXT NOT NULL,
  licence_expiry TEXT NOT NULL DEFAULT '2028-12-31',
  next_of_kin_name TEXT NOT NULL DEFAULT '',
  next_of_kin_phone TEXT NOT NULL DEFAULT '',
  vehicle_type TEXT NOT NULL DEFAULT 'Motorcycle',
  vehicle_plate TEXT NOT NULL,
  avatar_approved INTEGER NOT NULL DEFAULT 1,
  review_notes TEXT,
  reviewed_by TEXT,
  lat REAL NOT NULL DEFAULT -1.286389,
  lng REAL NOT NULL DEFAULT 36.817223,
  last_gps_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS businesses (
  business_id TEXT PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Retail & E-Commerce',
  area TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Approved', 'Pending', 'Under Review', 'Documents Verified', 'Changes Requested', 'Rejected', 'Suspended')),
  commission_rate_override REAL,
  contact_person TEXT NOT NULL,
  phone_private TEXT NOT NULL,
  business_reg_no TEXT NOT NULL,
  kra_pin TEXT NOT NULL DEFAULT '',
  estimated_weekly_orders TEXT NOT NULL DEFAULT '10 - 30',
  default_pickup_address TEXT NOT NULL,
  review_notes TEXT,
  reviewed_by TEXT,
  default_lat REAL NOT NULL DEFAULT -1.286389,
  default_lng REAL NOT NULL DEFAULT 36.817223,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS onboarding_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('BUSINESS', 'RIDER')),
  entity_id TEXT NOT NULL,
  doc_type TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL,
  data_url TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'Pending' CHECK (verification_status IN ('Pending', 'Verified', 'Flagged')),
  reviewer_note TEXT,
  verified_by TEXT,
  verified_at TEXT,
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS business_saved_addresses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id TEXT NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  area TEXT NOT NULL,
  address TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  contact_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS deliveries (
  delivery_id TEXT PRIMARY KEY,
  delivery_date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  business_id TEXT NOT NULL REFERENCES businesses(business_id),
  rider_id TEXT REFERENCES riders(rider_id),
  allocation_mode TEXT NOT NULL CHECK (allocation_mode IN ('Auto-allocated', 'Business-selected', 'Admin-assigned')),
  status TEXT NOT NULL CHECK (status IN ('Awaiting Rider Approval', 'Order Assigned', 'Order Picked', 'In Transit', 'Delivered', 'Offer Declined', 'Failed', 'Cancelled', 'Pending Offer', 'Assigned', 'In transit', 'Completed')),
  pickup_area TEXT NOT NULL,
  pickup_address TEXT NOT NULL,
  pickup_lat REAL NOT NULL,
  pickup_lng REAL NOT NULL,
  dropoff_area TEXT NOT NULL,
  dropoff_address TEXT NOT NULL,
  dropoff_lat REAL NOT NULL,
  dropoff_lng REAL NOT NULL,
  distance_km REAL NOT NULL DEFAULT 0,
  pricing_summary TEXT,
  package_description TEXT NOT NULL DEFAULT 'Standard Parcel',
  package_weight_kg REAL NOT NULL DEFAULT 1.5,
  recipient_name TEXT NOT NULL DEFAULT 'Recipient',
  recipient_phone_masked TEXT NOT NULL DEFAULT '07•• ••• 000',
  pod_pin TEXT NOT NULL DEFAULT '4829',
  rider_earnings REAL NOT NULL,
  eligible_earnings REAL NOT NULL DEFAULT 0,
  commission_rate_snapshot REAL NOT NULL DEFAULT 0.15,
  company_commission REAL NOT NULL DEFAULT 0,
  rider_net REAL NOT NULL DEFAULT 0,
  iso_week TEXT NOT NULL,
  month_key TEXT NOT NULL,
  settlement_period TEXT NOT NULL,
  pickup_confirmed_at TEXT,
  delivered_at TEXT,
  pod_recipient_signed_by TEXT,
  pod_notes TEXT,
  pod_photo_ref TEXT,
  exception_reason TEXT,
  rating_given REAL,
  payment_mode TEXT NOT NULL DEFAULT 'ON_APP_WALLET' CHECK (payment_mode IN ('ON_APP_WALLET', 'DIRECT_SEPARATE')),
  payment_status TEXT NOT NULL DEFAULT 'Unpaid' CHECK (payment_status IN ('Unpaid', 'Business Confirmed', 'Rider Confirmed', 'Paid & Confirmed')),
  business_payment_confirmed INTEGER NOT NULL DEFAULT 0,
  business_payment_confirmed_at TEXT,
  business_payment_ref TEXT,
  rider_payment_confirmed INTEGER NOT NULL DEFAULT 0,
  rider_payment_confirmed_at TEXT,
  rider_payment_note TEXT,
  commission_remitted INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rider_wallet_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rider_id TEXT NOT NULL REFERENCES riders(rider_id),
  tx_type TEXT NOT NULL CHECK (tx_type IN ('EARNING_CREDIT', 'WITHDRAWAL', 'COMMISSION_REMITTANCE')),
  delivery_id TEXT REFERENCES deliveries(delivery_id),
  amount_kes REAL NOT NULL,
  mpesa_phone TEXT,
  mpesa_reference TEXT,
  status TEXT NOT NULL DEFAULT 'Completed' CHECK (status IN ('Pending', 'Completed', 'Failed')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS delivery_offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  delivery_id TEXT NOT NULL REFERENCES deliveries(delivery_id) ON DELETE CASCADE,
  rider_id TEXT NOT NULL REFERENCES riders(rider_id),
  offered_by_role TEXT NOT NULL,
  offered_by_id TEXT NOT NULL,
  offer_type TEXT NOT NULL CHECK (offer_type IN ('Business-selected', 'Auto-allocated', 'Admin-assigned')),
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Accepted', 'Declined', 'Expired', 'Superseded')),
  decline_reason TEXT,
  response_time_seconds INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  responded_at TEXT
);

CREATE TABLE IF NOT EXISTS engagement_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL CHECK (event_type IN ('AREA_CLICK', 'RIDER_PROFILE_CLICK', 'OFFER_CLICK', 'DIRECTORY_SEARCH')),
  business_id TEXT REFERENCES businesses(business_id),
  rider_id TEXT REFERENCES riders(rider_id),
  area TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS social_media_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL CHECK (platform IN ('Instagram', 'TikTok', 'X / Twitter', 'LinkedIn', 'Facebook')),
  campaign_name TEXT NOT NULL,
  caption TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Draft', 'Scheduled', 'Published')),
  scheduled_date TEXT NOT NULL,
  reach INTEGER NOT NULL DEFAULT 0,
  engagements INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  owner_name TEXT NOT NULL DEFAULT 'Patricia',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS marketing_seo_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_type TEXT NOT NULL CHECK (item_type IN ('SEO Keyword', 'Marketing Campaign', 'Market Research', 'Expansion Brief')),
  title TEXT NOT NULL,
  channel_or_zone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Planned', 'Active', 'Completed')),
  metric_label TEXT NOT NULL,
  metric_value TEXT NOT NULL,
  budget_kes REAL NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  owner_name TEXT NOT NULL DEFAULT 'Branham',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settlement_periods (
  period_code TEXT PRIMARY KEY,
  period_type TEXT NOT NULL CHECK (period_type IN ('Weekly', 'Monthly')),
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Paid')),
  approved_by TEXT,
  approved_at TEXT,
  paid_at TEXT,
  payment_method TEXT,
  mpesa_reference TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settlement_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  period_code TEXT NOT NULL REFERENCES settlement_periods(period_code),
  rider_id TEXT NOT NULL REFERENCES riders(rider_id),
  direction TEXT NOT NULL CHECK (direction IN ('Company->Rider', 'Rider->Company')),
  gross_eligible REAL NOT NULL,
  commission_amount REAL NOT NULL,
  net_amount REAL NOT NULL,
  amount_settled REAL NOT NULL,
  payment_method TEXT NOT NULL,
  mpesa_reference TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Paid',
  recorded_by TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS financial_adjustments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rider_id TEXT NOT NULL REFERENCES riders(rider_id),
  delivery_id TEXT REFERENCES deliveries(delivery_id),
  period_code TEXT,
  adjustment_type TEXT NOT NULL CHECK (adjustment_type IN ('Bonus', 'Deduction', 'Dispute Credit', 'Commission Adjustment')),
  amount_kes REAL NOT NULL,
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS masked_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  delivery_id TEXT NOT NULL REFERENCES deliveries(delivery_id) ON DELETE CASCADE,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('ADMIN', 'BUSINESS', 'RIDER')),
  sender_id TEXT NOT NULL,
  sender_alias TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target_role TEXT NOT NULL CHECK (target_role IN ('ADMIN', 'BUSINESS', 'RIDER', 'ALL')),
  target_entity_id TEXT,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  delivery_id TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id TEXT NOT NULL REFERENCES businesses(business_id),
  delivery_id TEXT,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In Progress', 'Resolved')),
  admin_response TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp TEXT NOT NULL DEFAULT (datetime('now')),
  actor_role TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  ip_address TEXT NOT NULL DEFAULT '127.0.0.1'
);

CREATE INDEX IF NOT EXISTS idx_deliveries_business ON deliveries(business_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_rider ON deliveries(rider_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_status ON deliveries(status);
CREATE INDEX IF NOT EXISTS idx_deliveries_period ON deliveries(settlement_period);
CREATE INDEX IF NOT EXISTS idx_offers_rider_status ON delivery_offers(rider_id, status);
CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_logs(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_target ON notifications(target_role, target_entity_id, is_read);
CREATE INDEX IF NOT EXISTS idx_engagement_type_area ON engagement_events(event_type, area);
CREATE INDEX IF NOT EXISTS idx_engagement_rider ON engagement_events(rider_id);
