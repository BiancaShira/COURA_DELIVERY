import { getDb } from '../db/database';

export interface GrowthScenario {
  ridersAtLaunch: number;
  monthlyRiderGrowth: number;
  deliveriesPerRiderPerDay: number;
  avgEarningsPerDelivery: number;
  completionRate: number;
}

export interface SystemConfigRow {
  id: number;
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
  active_scenario: string;
  scenarios_json: string;
  updated_at: string;
  updated_by: string;
}

export function getSystemConfig(): SystemConfigRow {
  const db = getDb();
  const row = db.prepare('SELECT * FROM system_config WHERE id = 1').get() as unknown as SystemConfigRow | undefined;
  if (!row) {
    throw new Error('System configuration not initialized. Run seed first.');
  }
  return row;
}

export function computeIsoWeek(dateStr: string): string {
  // Parse YYYY-MM-DD in UTC to avoid timezone shifts
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function computeMonthKey(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function resolveCommissionRate(
  config: SystemConfigRow,
  riderOverride: number | null | undefined,
  businessOverride: number | null | undefined
): number {
  if (config.commission_model === 'Same percentage for all riders') {
    return config.default_commission_rate;
  }
  if (config.commission_model === 'Different rates per rider') {
    return riderOverride !== null && riderOverride !== undefined ? riderOverride : config.default_commission_rate;
  }
  // Different rates by business
  return businessOverride !== null && businessOverride !== undefined ? businessOverride : config.default_commission_rate;
}

export function resolveSettlementPeriod(
  config: SystemConfigRow,
  isoWeek: string,
  monthKey: string,
  riderPreferredCycle: string | null | undefined
): string {
  if (config.settlement_cycle_policy === 'Weekly only') {
    return isoWeek;
  }
  if (config.settlement_cycle_policy === 'Monthly only') {
    return monthKey;
  }
  if (config.settlement_cycle_policy === 'Each rider chooses their preferred cycle') {
    return riderPreferredCycle === 'Monthly' ? monthKey : isoWeek;
  }
  // Company chooses weekly or monthly
  return config.company_cycle_choice === 'Monthly' ? monthKey : isoWeek;
}

export function isCompletedStatus(status: string): boolean {
  return status === 'Delivered' || status === 'Completed';
}

export function calculateDeliveryFinancials(params: {
  status: string;
  riderEarnings: number;
  deliveryDate: string;
  riderOverride?: number | null;
  businessOverride?: number | null;
  riderPreferredCycle?: string | null;
  config?: SystemConfigRow;
}) {
  const config = params.config || getSystemConfig();
  const isoWeek = computeIsoWeek(params.deliveryDate);
  const monthKey = computeMonthKey(params.deliveryDate);
  const eligibleEarnings = isCompletedStatus(params.status) ? Number(params.riderEarnings) : 0;
  const commissionRate = resolveCommissionRate(config, params.riderOverride, params.businessOverride);
  const companyCommission = Math.round(eligibleEarnings * commissionRate * 100) / 100;
  const riderNet = Math.round((eligibleEarnings - companyCommission) * 100) / 100;
  const settlementPeriod = resolveSettlementPeriod(config, isoWeek, monthKey, params.riderPreferredCycle);

  return {
    eligibleEarnings,
    commissionRate,
    companyCommission,
    riderNet,
    isoWeek,
    monthKey,
    settlementPeriod,
  };
}

export function ensureSettlementPeriodExists(periodCode: string): void {
  const db = getDb();
  const existing = db.prepare('SELECT period_code FROM settlement_periods WHERE period_code = ?').get(periodCode);
  if (!existing) {
    const periodType = periodCode.includes('-W') ? 'Weekly' : 'Monthly';
    db.prepare(
      `INSERT INTO settlement_periods (period_code, period_type, status) VALUES (?, ?, 'Pending')`
    ).run(periodCode, periodType);
  }
}

export function recalculateAllLedgerRows(): void {
  const db = getDb();
  const config = getSystemConfig();

  const riders = db.prepare('SELECT rider_id, commission_rate_override, preferred_cycle FROM riders').all() as Array<{
    rider_id: string;
    commission_rate_override: number | null;
    preferred_cycle: string;
  }>;
  const riderMap = new Map(riders.map((r) => [r.rider_id, r]));

  const businesses = db.prepare('SELECT business_id, commission_rate_override FROM businesses').all() as Array<{
    business_id: string;
    commission_rate_override: number | null;
  }>;
  const businessMap = new Map(businesses.map((b) => [b.business_id, b]));

  const deliveries = db.prepare(
    'SELECT delivery_id, delivery_date, business_id, rider_id, status, rider_earnings FROM deliveries'
  ).all() as Array<{
    delivery_id: string;
    delivery_date: string;
    business_id: string;
    rider_id: string | null;
    status: string;
    rider_earnings: number;
  }>;

  const updateStmt = db.prepare(
    `UPDATE deliveries
     SET eligible_earnings = ?, commission_rate_snapshot = ?, company_commission = ?,
         rider_net = ?, iso_week = ?, month_key = ?, settlement_period = ?, updated_at = datetime('now')
     WHERE delivery_id = ?`
  );

  for (const d of deliveries) {
    const rider = d.rider_id ? riderMap.get(d.rider_id) : undefined;
    const biz = businessMap.get(d.business_id);
    const fin = calculateDeliveryFinancials({
      status: d.status,
      riderEarnings: d.rider_earnings,
      deliveryDate: d.delivery_date,
      riderOverride: rider?.commission_rate_override,
      businessOverride: biz?.commission_rate_override,
      riderPreferredCycle: rider?.preferred_cycle,
      config,
    });
    updateStmt.run(
      fin.eligibleEarnings,
      fin.commissionRate,
      fin.companyCommission,
      fin.riderNet,
      fin.isoWeek,
      fin.monthKey,
      fin.settlementPeriod,
      d.delivery_id
    );
    ensureSettlementPeriodExists(fin.settlementPeriod);
  }
}

export function compute12MonthProjection(config?: SystemConfigRow) {
  const cfg = config || getSystemConfig();
  const scenarios = JSON.parse(cfg.scenarios_json) as Record<string, GrowthScenario>;
  const active = scenarios[cfg.active_scenario] || scenarios.Base;

  const months = [];
  let totalDeliveries = 0;
  let totalRiderEarnings = 0;
  let totalCompanyCommission = 0;
  let totalRiderNet = 0;

  for (let month = 1; month <= 12; month++) {
    const activeRiders = Math.round(active.ridersAtLaunch * Math.pow(1 + active.monthlyRiderGrowth, month - 1));
    const completedDeliveries = Math.round(
      activeRiders * active.deliveriesPerRiderPerDay * cfg.working_days_per_month * active.completionRate
    );
    const riderEarnings = completedDeliveries * active.avgEarningsPerDelivery;
    const companyCommission = Math.round(riderEarnings * cfg.default_commission_rate * 100) / 100;
    const riderNet = Math.round((riderEarnings - companyCommission) * 100) / 100;

    totalDeliveries += completedDeliveries;
    totalRiderEarnings += riderEarnings;
    totalCompanyCommission += companyCommission;
    totalRiderNet += riderNet;

    months.push({
      month,
      label: `M${month}`,
      activeRiders,
      completedDeliveries,
      riderEarnings,
      companyCommission,
      riderNet,
    });
  }

  return {
    activeScenario: cfg.active_scenario,
    defaultCommissionRate: cfg.default_commission_rate,
    workingDaysPerMonth: cfg.working_days_per_month,
    currency: cfg.currency,
    scenarios,
    activeInputs: active,
    months,
    totals: {
      completedDeliveries: totalDeliveries,
      riderEarnings: totalRiderEarnings,
      companyCommission: Math.round(totalCompanyCommission * 100) / 100,
      riderNet: Math.round(totalRiderNet * 100) / 100,
    },
  };
}
