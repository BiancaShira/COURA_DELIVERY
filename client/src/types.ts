export type UserRole = 'ADMIN' | 'STAFF_BRANHAM' | 'STAFF_PATRICIA' | 'STAFF_CUSTOM' | 'BUSINESS' | 'RIDER';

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

export interface AuthUser {
  userId: number;
  username?: string | null;
  email: string;
  role: UserRole;
  fullName: string;
  entityId: string;
  department?: string;
  jobTitle?: string;
  accountStatus: string;
  mustChangePassword?: boolean;
  permissions?: StaffPermissions;
}

export function isHqRole(role: UserRole | undefined): boolean {
  return role === 'ADMIN' || role === 'STAFF_BRANHAM' || role === 'STAFF_PATRICIA' || role === 'STAFF_CUSTOM';
}

export interface Delivery {
  delivery_id: string;
  delivery_date: string;
  created_at: string;
  business_id: string;
  business_name?: string;
  business_area?: string;
  rider_id: string | null;
  rider_name?: string | null;
  rider_service_area?: string | null;
  rider_availability?: string | null;
  rider_rating?: number | null;
  rider_vehicle_type?: string | null;
  rider_vehicle_plate?: string | null;
  rider_lat?: number | null;
  rider_lng?: number | null;
  allocation_mode: 'Auto-allocated' | 'Business-selected' | 'Admin-assigned';
  status:
    | 'Awaiting Rider Approval'
    | 'Order Assigned'
    | 'Order Picked'
    | 'In Transit'
    | 'Delivered'
    | 'Offer Declined'
    | 'Failed'
    | 'Cancelled'
    | 'Pending Offer'
    | 'Assigned'
    | 'In transit'
    | 'Completed';
  pickup_area: string;
  pickup_address: string;
  pickup_lat: number;
  pickup_lng: number;
  dropoff_area: string;
  dropoff_address: string;
  dropoff_lat: number;
  dropoff_lng: number;
  distance_km?: number;
  pricing_summary?: string | null;
  package_description: string;
  package_weight_kg: number;
  recipient_name: string;
  recipient_phone_masked: string;
  pod_pin: string;
  rider_earnings: number;
  eligible_earnings?: number;
  commission_rate_snapshot?: number;
  company_commission?: number;
  rider_net?: number;
  iso_week: string;
  month_key: string;
  settlement_period: string;
  pickup_confirmed_at: string | null;
  delivered_at: string | null;
  pod_recipient_signed_by: string | null;
  pod_notes: string | null;
  pod_photo_ref: string | null;
  exception_reason: string | null;
  rating_given: number | null;
  payment_mode?: 'ON_APP_WALLET' | 'DIRECT_SEPARATE';
  payment_status?: 'Unpaid' | 'Business Confirmed' | 'Rider Confirmed' | 'Paid & Confirmed';
  business_payment_confirmed?: number;
  business_payment_confirmed_at?: string | null;
  business_payment_ref?: string | null;
  rider_payment_confirmed?: number;
  rider_payment_confirmed_at?: string | null;
  commission_remitted?: number;
}

export interface NotificationItem {
  id: number;
  target_role: string;
  target_entity_id: string | null;
  event_type: string;
  title: string;
  message: string;
  delivery_id: string | null;
  is_read: number;
  created_at: string;
}

export interface MaskedMessage {
  id: number;
  delivery_id: string;
  sender_role: UserRole;
  sender_id: string;
  sender_alias: string;
  body: string;
  created_at: string;
}

export interface SystemConfig {
  commission_model: string;
  commission_model_status: string;
  settlement_cycle_policy: string;
  settlement_cycle_status: string;
  company_cycle_choice: string;
  hosting_decision: string;
  hosting_status: string;
  commission_collection: string;
  commission_collection_status: string;
  default_commission_rate: number;
  currency: string;
  launch_city: string;
  working_days_per_month: number;
  active_scenario: 'Conservative' | 'Base' | 'Optimistic';
  scenarios_json: string;
  updated_at: string;
  updated_by: string;
}
