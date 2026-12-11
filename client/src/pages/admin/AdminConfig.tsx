import React, { useEffect, useState } from 'react';
import { Save, TrendingUp, Sliders } from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { apiRequest } from '../../lib/api';
import { SystemConfig } from '../../types';
import { formatKes, formatPct } from '../../lib/nairobi';

export function AdminConfig() {
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [projection, setProjection] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ config: SystemConfig; projection: any }>('/admin/config').then((res) => {
      setConfig(res.config);
      setProjection(res.projection);
    });
  }, []);

  const saveConfig = async (patch: Partial<SystemConfig>) => {
    if (!config) return;
    setSaving(true);
    setSavedNotice(null);
    try {
      const merged = { ...config, ...patch };
      const res = await apiRequest<{ config: SystemConfig; projection: any }>('/admin/config', {
        method: 'PUT',
        body: {
          commission_model: merged.commission_model,
          commission_model_status: merged.commission_model_status,
          settlement_cycle_policy: merged.settlement_cycle_policy,
          settlement_cycle_status: merged.settlement_cycle_status,
          company_cycle_choice: merged.company_cycle_choice,
          hosting_decision: merged.hosting_decision,
          hosting_status: merged.hosting_status,
          commission_collection: merged.commission_collection,
          commission_collection_status: merged.commission_collection_status,
          default_commission_rate: Number(merged.default_commission_rate),
          working_days_per_month: Number(merged.working_days_per_month),
          active_scenario: merged.active_scenario,
        },
      });
      setConfig(res.config);
      setProjection(res.projection);
      setSavedNotice('Saved & dynamically recalculated the entire Commission Ledger, Settlement Periods, and 12-Month Projections!');
    } finally {
      setSaving(false);
    }
  };

  if (!config || !projection) {
    return (
      <Layout title="Management Decisions & 12-Month Projection" subtitle="Configure the 4 open decisions and simulate Year-1 commission revenue">
        <div className="py-16 text-center text-sm text-slate-500">Loading configuration...</div>
      </Layout>
    );
  }

  return (
    <Layout
      title="Management Decisions & 12-Month Projection"
      subtitle="Switching any option recalculates the live Commission Ledger, Settlement Periods, and Year-1 Projections instantly"
    >
      <div className="space-y-6">
        {savedNotice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
            {savedNotice}
          </div>
        )}

        {/* The 4 Management Decisions */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Sliders className="h-4 w-4 text-emerald-600" /> The 4 Management Decisions (Inputs Control)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Directly mirrors the workbook Inputs sheet - confirm decisions as management signs off</p>
            </div>
            <button
              onClick={() => saveConfig(config)}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" /> {saving ? 'Recalculating...' : 'Apply & Recalculate Ledger'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Decision 1 */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-slate-50/50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">1. Commission Rate Model</span>
                <button
                  onClick={() => saveConfig({ commission_model_status: config.commission_model_status === 'Confirmed' ? 'Open' : 'Confirmed' })}
                >
                  <StatusBadge value={config.commission_model_status} />
                </button>
              </div>
              <select
                value={config.commission_model}
                onChange={(e) => saveConfig({ commission_model: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
              >
                <option value="Same percentage for all riders">Same percentage for all riders</option>
                <option value="Different rates per rider">Different rates per rider</option>
                <option value="Different rates by business">Different rates by business</option>
              </select>
              <p className="text-[11px] text-slate-500">Controls whether default %, rider overrides, or business overrides apply on every ledger row.</p>
            </div>

            {/* Decision 2 */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-slate-50/50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">2. Settlement Cycle Policy</span>
                <button
                  onClick={() => saveConfig({ settlement_cycle_status: config.settlement_cycle_status === 'Confirmed' ? 'Open' : 'Confirmed' })}
                >
                  <StatusBadge value={config.settlement_cycle_status} />
                </button>
              </div>
              <div className="flex gap-2">
                <select
                  value={config.settlement_cycle_policy}
                  onChange={(e) => saveConfig({ settlement_cycle_policy: e.target.value })}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                >
                  <option value="Company chooses weekly or monthly">Company chooses weekly or monthly</option>
                  <option value="Each rider chooses their preferred cycle">Each rider chooses their preferred cycle</option>
                  <option value="Weekly only">Weekly only</option>
                  <option value="Monthly only">Monthly only</option>
                </select>
                {config.settlement_cycle_policy === 'Company chooses weekly or monthly' && (
                  <select
                    value={config.company_cycle_choice}
                    onChange={(e) => saveConfig({ company_cycle_choice: e.target.value })}
                    className="w-28 rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-semibold"
                  >
                    <option value="Weekly">Weekly</option>
                    <option value="Monthly">Monthly</option>
                  </select>
                )}
              </div>
              <p className="text-[11px] text-slate-500">Regroups ledger rows into ISO Weekly (e.g. 2026-W45) or Monthly (2026-11) settlement periods.</p>
            </div>

            {/* Decision 3 */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-slate-50/50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">3. Infrastructure & Hosting</span>
                <button
                  onClick={() => saveConfig({ hosting_status: config.hosting_status === 'Confirmed' ? 'Open' : 'Confirmed' })}
                >
                  <StatusBadge value={config.hosting_status} />
                </button>
              </div>
              <select
                value={config.hosting_decision}
                onChange={(e) => saveConfig({ hosting_decision: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
              >
                <option value="Company-owned cloud infrastructure">Company-owned cloud infrastructure</option>
                <option value="Physical servers at company premises">Physical servers at company premises</option>
                <option value="Company cloud with on-premises backup">Company cloud with on-premises backup</option>
              </select>
              <p className="text-[11px] text-slate-500">Company owns source code, hosting accounts, database, and automated backups.</p>
            </div>

            {/* Decision 4 */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-slate-50/50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">4. Commission Collection Method</span>
                <button
                  onClick={() => saveConfig({ commission_collection_status: config.commission_collection_status === 'Confirmed' ? 'Open' : 'Confirmed' })}
                >
                  <StatusBadge value={config.commission_collection_status} />
                </button>
              </div>
              <select
                value={config.commission_collection}
                onChange={(e) => saveConfig({ commission_collection: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
              >
                <option value="Deduct from rider earnings and settle with company">Deduct from rider earnings and settle with company</option>
                <option value="Riders remit accumulated commission">Riders remit accumulated commission</option>
              </select>
              <p className="text-[11px] text-slate-500">Controls settlement action labels & M-Pesa B2C vs Paybill remittance workflow.</p>
            </div>
          </div>

          {/* Core Financial Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Default Commission Rate (%)</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  max="50"
                  value={Math.round(config.default_commission_rate * 1000) / 10}
                  onChange={(e) => setConfig({ ...config, default_commission_rate: Number(e.target.value) / 100 })}
                  className="w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold"
                />
                <span className="text-xs text-slate-500">Default placeholder: 15.0%</span>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Working Days / Month</label>
              <input
                type="number"
                min="15"
                max="31"
                value={config.working_days_per_month}
                onChange={(e) => setConfig({ ...config, working_days_per_month: Number(e.target.value) })}
                className="w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Growth Scenario</label>
              <div className="flex gap-1.5">
                {(['Conservative', 'Base', 'Optimistic'] as const).map((sc) => (
                  <button
                    key={sc}
                    onClick={() => saveConfig({ active_scenario: sc })}
                    className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold border transition ${
                      config.active_scenario === sc
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {sc}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* 12-Month Growth Projection */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-emerald-600" /> 12-Month Commission Projection ({projection.activeScenario} Scenario)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {projection.activeInputs.ridersAtLaunch} launch riders • {formatPct(projection.activeInputs.monthlyRiderGrowth)} monthly growth • {projection.activeInputs.deliveriesPerRiderPerDay} deliveries/day • Avg {formatKes(projection.activeInputs.avgEarningsPerDelivery)} • {formatPct(projection.activeInputs.completionRate)} completion
              </p>
            </div>
            <div className="flex gap-4">
              <div className="text-right">
                <div className="text-[11px] text-slate-500">Year-1 Deliveries</div>
                <div className="text-lg font-extrabold text-slate-900">{projection.totals.completedDeliveries.toLocaleString()}</div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-emerald-700 font-semibold">Year-1 Company Commission</div>
                <div className="text-lg font-extrabold text-emerald-700">{formatKes(projection.totals.companyCommission)}</div>
              </div>
            </div>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={projection.months}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                <Tooltip formatter={(val: any) => formatKes(Number(val))} />
                <Area type="monotone" dataKey="riderNet" name="Rider Net (KES)" stroke="#2563eb" fill="#dbeafe" />
                <Area type="monotone" dataKey="companyCommission" name="Company Commission (KES)" stroke="#059669" fill="#a7f3d0" />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Month</th>
                  <th className="px-3 py-2 text-right">Active Riders</th>
                  <th className="px-3 py-2 text-right">Completed Deliveries</th>
                  <th className="px-3 py-2 text-right">Gross Rider Earnings</th>
                  <th className="px-3 py-2 text-right">Company Commission</th>
                  <th className="px-3 py-2 text-right">Rider Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {projection.months.map((m: any) => (
                  <tr key={m.month} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-semibold">Month {m.month}</td>
                    <td className="px-3 py-2 text-right">{m.activeRiders}</td>
                    <td className="px-3 py-2 text-right">{m.completedDeliveries.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right">{formatKes(m.riderEarnings)}</td>
                    <td className="px-3 py-2 text-right font-bold text-emerald-700">{formatKes(m.companyCommission)}</td>
                    <td className="px-3 py-2 text-right text-blue-700">{formatKes(m.riderNet)}</td>
                  </tr>
                ))}
                <tr className="bg-slate-900 text-white font-bold">
                  <td className="px-3 py-2.5">Year 1 Total</td>
                  <td className="px-3 py-2.5 text-right">-</td>
                  <td className="px-3 py-2.5 text-right">{projection.totals.completedDeliveries.toLocaleString()}</td>
                  <td className="px-3 py-2.5 text-right">{formatKes(projection.totals.riderEarnings)}</td>
                  <td className="px-3 py-2.5 text-right text-emerald-300">{formatKes(projection.totals.companyCommission)}</td>
                  <td className="px-3 py-2.5 text-right text-blue-200">{formatKes(projection.totals.riderNet)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Layout>
  );
}
