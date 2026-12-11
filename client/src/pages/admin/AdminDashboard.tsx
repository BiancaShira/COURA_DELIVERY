import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  Building2,
  PackageCheck,
  Wallet,
  TrendingUp,
  AlertTriangle,
  Percent,
  ArrowUpRight,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { StarRating } from '../../components/StarRating';
import { apiRequest } from '../../lib/api';
import { getSocket } from '../../lib/socket';
import { formatKes, formatPct, shortArea } from '../../lib/nairobi';

const PIE_COLORS = ['#6d28d9', '#f97316', '#9333ea', '#fb923c', '#c084fc', '#e11d48', '#94a3b8'];

export function AdminDashboard() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest('/admin/dashboard');
      setData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const s = getSocket();
    if (!s) return;
    const refresh = () => load();
    s.on('delivery:updated', refresh);
    s.on('settlement:updated', refresh);
    s.on('registry:updated', refresh);
    s.on('config:updated', refresh);
    return () => {
      s.off('delivery:updated', refresh);
      s.off('settlement:updated', refresh);
      s.off('registry:updated', refresh);
      s.off('config:updated', refresh);
    };
  }, [load]);

  if (loading || !data) {
    return (
      <Layout title="Management Dashboard" subtitle="Live Nairobi operations & commission overview">
        <div className="py-16 text-center text-sm text-slate-500">Loading real-time dashboard metrics...</div>
      </Layout>
    );
  }

  const k = data.kpis;
  const activeStatusChart = (data.statusBreakdown || []).filter((s: any) => s.count > 0);
  const areaChart = (data.areaDistribution || []).map((a: any) => ({
    ...a,
    shortArea: shortArea(a.area),
  }));

  return (
    <Layout
      title="Management Dashboard"
      subtitle={`Centralised Nairobi Courier Operations • ${k.commissionModel} • ${k.hostingDecision}`}
    >
      <div className="space-y-6">
        {/* Pending Actions Banner */}
        {(k.pendingRiders > 0 || k.pendingBusinesses > 0 || k.decisionsConfirmed < 4) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              <span>
                Action queue: <strong>{k.pendingRiders} pending rider KYC</strong>,{' '}
                <strong>{k.pendingBusinesses} pending business</strong>, and{' '}
                <strong>{k.decisionsConfirmed} of 4 management decisions confirmed</strong>.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Link to="/admin/insights" className="rounded-lg bg-gradient-to-r from-purple-700 to-orange-500 px-3 py-1.5 font-bold text-white hover:from-purple-800 hover:to-orange-600">
                Company Insights →
              </Link>
              <Link to="/admin/registry" className="rounded-lg bg-purple-800 px-3 py-1.5 font-semibold text-white hover:bg-purple-900">
                Review Approvals
              </Link>
              <Link to="/admin/config" className="rounded-lg border border-purple-300 bg-white px-3 py-1.5 font-semibold text-purple-900 hover:bg-purple-50">
                Confirm Decisions
              </Link>
              <button onClick={load} className="rounded-lg border border-purple-300 bg-white p-1.5 text-purple-800 hover:bg-purple-50" title="Refresh">
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Primary Financial & Operational KPI Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Company Commission</span>
              <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600"><Wallet className="h-4 w-4" /></div>
            </div>
            <div className="mt-3 text-2xl font-extrabold text-slate-900">{formatKes(k.totalCompanyCommission)}</div>
            <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
              <span>Effective rate: <strong className="text-emerald-700">{formatPct(k.effectiveCommissionRate)}</strong></span>
              <span>On {formatKes(k.totalEligibleEarnings)}</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Settlements Status</span>
              <div className="rounded-lg bg-amber-50 p-2 text-amber-600"><Percent className="h-4 w-4" /></div>
            </div>
            <div className="mt-3 text-2xl font-extrabold text-slate-900">{formatKes(k.commissionOutstanding)}</div>
            <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
              <span>Outstanding</span>
              <span className="text-emerald-700 font-semibold">Paid: {formatKes(k.commissionSettled)}</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Deliveries Logged</span>
              <div className="rounded-lg bg-blue-50 p-2 text-blue-600"><PackageCheck className="h-4 w-4" /></div>
            </div>
            <div className="mt-3 text-2xl font-extrabold text-slate-900">{k.deliveriesLogged}</div>
            <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
              <span>{k.completedDeliveries} completed ({formatPct(k.completionRate)})</span>
              <span className="text-rose-600">{k.failedPlusCancelled} failed/canc</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Projected Year-1 Comm.</span>
              <div className="rounded-lg bg-violet-50 p-2 text-violet-600"><TrendingUp className="h-4 w-4" /></div>
            </div>
            <div className="mt-3 text-2xl font-extrabold text-slate-900">{formatKes(k.projectedYear1Commission)}</div>
            <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
              <span>Business-selected: <strong>{formatPct(k.businessSelectedShare)}</strong></span>
              <Link to="/admin/config" className="text-emerald-700 hover:underline inline-flex items-center">Model <ArrowUpRight className="h-3 w-3" /></Link>
            </div>
          </div>
        </div>

        {/* Network Readiness Row */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 flex items-center gap-3">
            <div className="rounded-lg bg-emerald-100 p-2.5 text-emerald-700"><Users className="h-5 w-5" /></div>
            <div>
              <div className="text-xs text-slate-500">Approved Riders</div>
              <div className="text-lg font-bold text-slate-900">{k.approvedRiders} <span className="text-xs font-normal text-amber-600">(+{k.pendingRiders} pending)</span></div>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 flex items-center gap-3">
            <div className="rounded-lg bg-violet-100 p-2.5 text-violet-700"><Building2 className="h-5 w-5" /></div>
            <div>
              <div className="text-xs text-slate-500">Approved Businesses</div>
              <div className="text-lg font-bold text-slate-900">{k.approvedBusinesses} <span className="text-xs font-normal text-amber-600">(+{k.pendingBusinesses} pending)</span></div>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Live Rider Availability</div>
            <div className="mt-1.5 flex items-center gap-2 text-xs font-semibold">
              <span className="text-emerald-700">{k.availableRiders} Available</span> •
              <span className="text-blue-700">{k.busyRiders} Busy</span> •
              <span className="text-slate-500">{k.offlineRiders} Offline</span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Total Rider Net Earnings</div>
            <div className="mt-1 text-lg font-bold text-slate-900">{formatKes(k.totalRiderNet)}</div>
          </div>
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Nairobi Neighbourhood Activity & Commission</h2>
                <p className="text-xs text-slate-500">Deliveries and company commission generated by pickup zone</p>
              </div>
              <Link to="/admin/dispatch" className="text-xs font-semibold text-emerald-700 hover:underline">Open Live Map →</Link>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={areaChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3e8ff" />
                  <XAxis dataKey="shortArea" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar yAxisId="left" dataKey="deliveries" name="Deliveries" fill="#6d28d9" radius={[6, 6, 0, 0]} />
                  <Bar yAxisId="right" dataKey="commission" name="Commission (KES)" fill="#f97316" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Deliveries by Status</h2>
            <p className="text-xs text-slate-500 mb-2">Live breakdown across the dispatch lifecycle</p>
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={activeStatusChart} dataKey="count" nameKey="status" cx="50%" cy="50%" innerRadius={48} outerRadius={78} paddingAngle={3}>
                    {activeStatusChart.map((_: any, i: number) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="grid grid-cols-2 gap-1.5 mt-2">
              {activeStatusChart.map((s: any, i: number) => (
                <div key={s.status} className="flex items-center justify-between text-xs px-2 py-1 rounded bg-slate-50">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                    {s.status}
                  </span>
                  <strong className="text-slate-900">{s.count}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Detailed Business Sector Breakdown (Category-Level Unit Economics) */}
        {data.sectorBreakdown && data.sectorBreakdown.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">Detailed Business Sector Performance Breakdown</h2>
                <p className="text-xs text-slate-500">Revenue, Coura commission yield, completion rate, and average order value across Nairobi merchant sectors</p>
              </div>
              <Link to="/admin/insights" className="text-xs font-bold text-purple-700 hover:underline">Deep Insights -&gt;</Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Business Sector</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Businesses</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Orders</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Delivered</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Avg Order Value</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Gross Volume</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Coura Commission</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.sectorBreakdown.map((sec: any) => (
                    <tr key={sec.sector} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5 font-bold text-slate-900">{sec.sector}</td>
                      <td className="px-3 py-2.5 text-right">{sec.businesses}</td>
                      <td className="px-3 py-2.5 text-right font-semibold">{sec.totalDeliveries}</td>
                      <td className="px-3 py-2.5 text-right text-emerald-700 font-semibold">{sec.delivered}</td>
                      <td className="px-3 py-2.5 text-right">{formatKes(sec.avgOrderKes)}</td>
                      <td className="px-3 py-2.5 text-right font-semibold">{formatKes(sec.revenueKes)}</td>
                      <td className="px-3 py-2.5 text-right font-extrabold text-purple-700">{formatKes(sec.commissionKes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Rider Performance & Business Activity */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-900">Rider Performance & Commission Contribution</h2>
              <Link to="/admin/settlements" className="text-xs font-semibold text-emerald-700 hover:underline">Statements →</Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 text-slate-500">
                  <tr>
                    <th className="py-2 font-semibold">Rider</th>
                    <th className="py-2 font-semibold">Status</th>
                    <th className="py-2 font-semibold text-right">Done</th>
                    <th className="py-2 font-semibold text-right">Eligible</th>
                    <th className="py-2 font-semibold text-right">Comm.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.riderLeaderboard.map((r: any) => (
                    <tr key={r.rider_id} className="hover:bg-slate-50">
                      <td className="py-2.5">
                        <div className="font-semibold text-purple-950">{r.name} <span className="font-mono text-[10px] text-slate-400">{r.rider_id}</span></div>
                        <div className="flex items-center gap-1.5 mt-0.5"><StarRating rating={r.rating} size="xs" /><span className="text-[11px] text-slate-500">• {shortArea(r.service_area)}</span></div>
                      </td>
                      <td className="py-2.5"><StatusBadge value={r.availability} /></td>
                      <td className="py-2.5 text-right font-medium">{r.completed}/{r.totalDeliveries}</td>
                      <td className="py-2.5 text-right font-medium">{formatKes(r.eligibleEarnings)}</td>
                      <td className="py-2.5 text-right font-bold text-emerald-700">{formatKes(r.commission)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-900">Registered Nairobi Businesses</h2>
              <Link to="/admin/ledger" className="text-xs font-semibold text-emerald-700 hover:underline">Full Ledger →</Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 text-slate-500">
                  <tr>
                    <th className="py-2 font-semibold">Business</th>
                    <th className="py-2 font-semibold text-right">Orders</th>
                    <th className="py-2 font-semibold text-right">Pref. Rider</th>
                    <th className="py-2 font-semibold text-right">Completed Vol.</th>
                    <th className="py-2 font-semibold text-right">Comm.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.businessActivity.map((b: any) => (
                    <tr key={b.business_id} className="hover:bg-slate-50">
                      <td className="py-2.5">
                        <div className="font-semibold text-slate-900">{b.name}</div>
                        <div className="text-[11px] text-slate-500">{b.business_id} • {shortArea(b.area)}</div>
                      </td>
                      <td className="py-2.5 text-right font-medium">{b.completed}/{b.totalDeliveries}</td>
                      <td className="py-2.5 text-right text-violet-700 font-medium">{b.preferredRequests}</td>
                      <td className="py-2.5 text-right font-medium">{formatKes(b.totalSpend)}</td>
                      <td className="py-2.5 text-right font-bold text-emerald-700">{formatKes(b.commissionGenerated)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
