import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TrendingUp, Wallet, Lock, ArrowRight, Building2, Bike } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { Layout } from '../../components/Layout';
import { StarRating } from '../../components/StarRating';
import { apiRequest } from '../../lib/api';
import { formatKes, formatPct, shortArea } from '../../lib/nairobi';

export function AdminFinanceHub() {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    apiRequest('/admin/finance-overview').then(setData).catch(() => {});
  }, []);

  if (!data) {
    return (
      <Layout title="Finance & Expansion Hub" subtitle="Sales performance, commissions & business expansion intelligence">
        <div className="py-16 text-center text-sm text-slate-500">Loading financial metrics...</div>
      </Layout>
    );
  }

  const isDetailed = data.accessLevel === 'DETAILED';
  const s = data.summary;

  return (
    <Layout
      title={isDetailed ? 'Finance, Rider Commissions & Expansion Hub' : 'Finance & Sales Overview'}
      subtitle={
        isDetailed
          ? 'Full rider commission breakdown, sales trends & Year-1 expansion metrics for strategic decisions'
          : 'High-level company sales and commission summary (detailed per-rider ledger restricted to Finance & Admin)'
      }
    >
      <div className="space-y-6">
        {!isDetailed && (
          <div className="rounded-xl border border-purple-200 bg-purple-50 px-4 py-3 text-xs text-purple-900 flex items-center gap-2">
            <Lock className="h-4 w-4 text-purple-700 shrink-0" />
            <span>
              <strong>Overview Access Level:</strong> You are viewing the executive sales and finance summary. Detailed per-rider payout ledgers and settlement execution are managed by Branham and Bianca.
            </span>
          </div>
        )}

        {/* Top KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-2xs">
            <div className="text-xs font-semibold text-slate-500 uppercase">Delivered Sales Volume</div>
            <div className="mt-2 text-2xl font-extrabold text-slate-900">{formatKes(s.totalSalesVolumeKes)}</div>
            <div className="mt-1 text-xs text-slate-500">{s.deliveredCount} delivered of {s.totalDeliveries} orders</div>
          </div>

          <div className="rounded-2xl bg-white border border-purple-200 p-5 shadow-2xs">
            <div className="text-xs font-semibold text-purple-700 uppercase">Coura Commission Earned</div>
            <div className="mt-2 text-2xl font-extrabold text-purple-800">{formatKes(s.totalCompanyCommissionKes)}</div>
            <div className="mt-1 text-xs text-slate-500">Effective rate: {formatPct(s.effectiveRate)}</div>
          </div>

          <div className="rounded-2xl bg-white border border-orange-200 p-5 shadow-2xs">
            <div className="text-xs font-semibold text-orange-700 uppercase">Projected Year-1 Commission</div>
            <div className="mt-2 text-2xl font-extrabold text-orange-600">{formatKes(s.projectedYear1CommissionKes)}</div>
            <div className="mt-1 text-xs text-slate-500">Based on active growth scenario</div>
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-2xs flex flex-col justify-between">
            <div className="text-xs font-semibold text-slate-500 uppercase">Rider Net Pool</div>
            <div className="mt-2 text-2xl font-extrabold text-slate-900">{formatKes(s.totalRiderNetKes)}</div>
            {isDetailed ? (
              <div className="mt-2 flex gap-2">
                <Link to="/admin/ledger" className="text-xs font-bold text-purple-700 hover:underline inline-flex items-center gap-0.5">
                  Full Ledger <ArrowRight className="h-3 w-3" />
                </Link>
                <Link to="/admin/settlements" className="text-xs font-bold text-orange-600 hover:underline inline-flex items-center gap-0.5">
                  Settlements <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            ) : (
              <div className="mt-1 text-xs text-slate-400">Net rider earnings summary</div>
            )}
          </div>
        </div>

        {/* Weekly Trend & Business Sales Overview */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-2xs">
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2 mb-4">
              <TrendingUp className="h-4 w-4 text-orange-500" /> Weekly Sales & Commission Trend
            </h2>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.weeklyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v: any) => formatKes(Number(v))} />
                  <Bar dataKey="salesKes" name="Sales Volume (KES)" fill="#6d28d9" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="commissionKes" name="Coura Commission (KES)" fill="#f97316" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-2xs">
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2 mb-4">
              <Building2 className="h-4 w-4 text-purple-700" /> Sales Overview by Registered Business
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Business</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Orders</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Delivered</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Sales Volume</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.businessSalesSummary.map((b: any) => (
                    <tr key={b.business_id} className="hover:bg-slate-50">
                      <td className="px-3 py-3">
                        <div className="font-bold text-slate-900">{b.name}</div>
                        <div className="text-[11px] text-slate-500">{b.business_id} - {shortArea(b.area)}</div>
                      </td>
                      <td className="px-3 py-3 text-right font-semibold">{b.orders}</td>
                      <td className="px-3 py-3 text-right">{b.delivered}</td>
                      <td className="px-3 py-3 text-right font-extrabold text-purple-800">{formatKes(b.salesVolumeKes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Detailed Rider Commissions Table (ONLY for Branham & Bianca!) */}
        {isDetailed && data.detailedRiderCommissions && (
          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Bike className="h-4 w-4 text-orange-500" /> Detailed Rider Sales & Commission Performance (Branham & Bianca View)
                </h2>
                <p className="text-xs text-slate-500">Use per-rider unit economics and zone yield to guide fleet expansion & pricing decisions</p>
              </div>
              <Link to="/admin/config" className="inline-flex items-center gap-1 rounded-xl bg-purple-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-purple-800">
                <Wallet className="h-3.5 w-3.5" /> Open 12-Month Expansion Modeler
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Rider & Zone</th>
                    <th className="px-3 py-2.5 font-semibold">Reliability Stars</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Delivered</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Gross Sales</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Coura Commission</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Rider Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.detailedRiderCommissions.map((r: any) => (
                    <tr key={r.rider_id} className="hover:bg-slate-50">
                      <td className="px-3 py-3">
                        <div className="font-bold text-slate-900">{r.name} <span className="font-mono text-[10px] text-slate-400">{r.rider_id}</span></div>
                        <div className="text-[11px] text-slate-500">{shortArea(r.service_area)}</div>
                      </td>
                      <td className="px-3 py-3"><StarRating rating={r.rating} size="xs" /></td>
                      <td className="px-3 py-3 text-right">{r.deliveredJobs}/{r.totalJobs}</td>
                      <td className="px-3 py-3 text-right font-medium">{formatKes(r.grossSalesKes)}</td>
                      <td className="px-3 py-3 text-right font-extrabold text-purple-700">{formatKes(r.companyCommissionKes)}</td>
                      <td className="px-3 py-3 text-right font-semibold text-orange-600">{formatKes(r.riderNetKes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
