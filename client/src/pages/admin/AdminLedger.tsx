import React, { useEffect, useState, useCallback } from 'react';
import { Download, Eye, Filter } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { DeliveryDetailModal } from '../../components/DeliveryDetailModal';
import { MaskedChatDrawer } from '../../components/MaskedChatDrawer';
import { apiRequest, downloadCsv } from '../../lib/api';
import { formatKes, formatPct } from '../../lib/nairobi';

export function AdminLedger() {
  const [rows, setRows] = useState<any[]>([]);
  const [totals, setTotals] = useState<any>(null);
  const [periods, setPeriods] = useState<any[]>([]);
  const [riders, setRiders] = useState<any[]>([]);
  const [businesses, setBusinesses] = useState<any[]>([]);
  const [filters, setFilters] = useState({
    status: 'ALL',
    riderId: 'ALL',
    businessId: 'ALL',
    allocationMode: 'ALL',
    period: 'ALL',
    dateFrom: '',
    dateTo: '',
  });
  const [selectedDelivery, setSelectedDelivery] = useState<string | null>(null);
  const [chatDelivery, setChatDelivery] = useState<string | null>(null);

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v && v !== 'ALL') qs.set(k, v);
    });
    const data = await apiRequest(`/finance/ledger?${qs.toString()}`);
    setRows(data.rows);
    setTotals(data.totals);
    setPeriods(data.periods);
  }, [filters]);

  useEffect(() => {
    apiRequest<{ riders: any[]; businesses: any[] }>('/admin/registry').then((r) => {
      setRiders(r.riders);
      setBusinesses(r.businesses);
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const exportCsv = () => {
    const qs = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v && v !== 'ALL') qs.set(k, v);
    });
    qs.set('format', 'csv');
    downloadCsv(`/finance/ledger?${qs.toString()}`, 'nairobi-courier-commission-ledger.csv');
  };

  return (
    <Layout
      title="Delivery & Commission Ledger"
      subtitle="Every shilling of company commission and rider net earnings traces directly to a completed delivery row"
    >
      <div className="space-y-5">
        {/* Totals Strip */}
        {totals && (
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Rows Shown</div>
              <div className="mt-1 text-xl font-extrabold text-slate-900">{totals.count} <span className="text-xs font-normal text-emerald-700">({totals.completedCount} done)</span></div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Eligible Earnings</div>
              <div className="mt-1 text-xl font-extrabold text-slate-900">{formatKes(totals.eligibleEarnings)}</div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="text-xs font-medium text-emerald-800">Company Commission</div>
              <div className="mt-1 text-xl font-extrabold text-emerald-900">{formatKes(totals.companyCommission)}</div>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
              <div className="text-xs font-medium text-blue-800">Rider Net Earnings</div>
              <div className="mt-1 text-xl font-extrabold text-blue-900">{formatKes(totals.riderNet)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Effective Rate</div>
              <div className="mt-1 text-xl font-extrabold text-slate-900">
                {totals.eligibleEarnings > 0 ? formatPct(totals.companyCommission / totals.eligibleEarnings) : '0.0%'}
              </div>
            </div>
          </div>
        )}

        {/* Filter Bar */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-end gap-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mr-1 pb-2">
            <Filter className="h-4 w-4" /> Filters:
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Status</label>
            <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
              <option value="ALL">All Statuses</option>
              <option value="Delivered">Delivered</option>
              <option value="In Transit">In Transit</option>
              <option value="Order Picked">Order Picked</option>
              <option value="Order Assigned">Order Assigned</option>
              <option value="Awaiting Rider Approval">Awaiting Rider Approval</option>
              <option value="Failed">Failed</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Rider</label>
            <select value={filters.riderId} onChange={(e) => setFilters({ ...filters, riderId: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
              <option value="ALL">All Riders</option>
              {riders.map((r) => <option key={r.rider_id} value={r.rider_id}>{r.rider_id} - {r.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Business</label>
            <select value={filters.businessId} onChange={(e) => setFilters({ ...filters, businessId: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
              <option value="ALL">All Businesses</option>
              {businesses.map((b) => <option key={b.business_id} value={b.business_id}>{b.business_id} - {b.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Allocation</label>
            <select value={filters.allocationMode} onChange={(e) => setFilters({ ...filters, allocationMode: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
              <option value="ALL">All Modes</option>
              <option value="Auto-allocated">Auto-allocated</option>
              <option value="Business-selected">Business-selected</option>
              <option value="Admin-assigned">Admin-assigned</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Settlement Period</label>
            <select value={filters.period} onChange={(e) => setFilters({ ...filters, period: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
              <option value="ALL">All Periods</option>
              {periods.map((p) => <option key={p.period_code} value={p.period_code}>{p.period_code} ({p.status})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">From</label>
            <input type="date" value={filters.dateFrom} onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">To</label>
            <input type="date" value={filters.dateTo} onChange={(e) => setFilters({ ...filters, dateTo: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
          </div>
          <button
            onClick={exportCsv}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        </div>

        {/* Ledger Table */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-3 font-semibold">Date & ID</th>
                  <th className="px-3 py-3 font-semibold">Business</th>
                  <th className="px-3 py-3 font-semibold">Rider</th>
                  <th className="px-3 py-3 font-semibold">Allocation</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-3 py-3 font-semibold text-right">Gross</th>
                  <th className="px-3 py-3 font-semibold text-right">Eligible</th>
                  <th className="px-3 py-3 font-semibold text-right">Rate</th>
                  <th className="px-3 py-3 font-semibold text-right">Commission</th>
                  <th className="px-3 py-3 font-semibold text-right">Rider Net</th>
                  <th className="px-3 py-3 font-semibold">Period</th>
                  <th className="px-3 py-3 font-semibold text-right">Trace</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.delivery_id} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2.5">
                      <div className="font-mono font-bold text-slate-900">{r.delivery_id}</div>
                      <div className="text-[11px] text-slate-400">{r.delivery_date}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-900">{r.business_name}</div>
                      <div className="text-[10px] font-mono text-slate-400">{r.business_id}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-900">{r.rider_name || '-'}</div>
                      <div className="text-[10px] font-mono text-slate-400">{r.rider_id || 'Unassigned'}</div>
                    </td>
                    <td className="px-3 py-2.5"><StatusBadge value={r.allocation_mode} /></td>
                    <td className="px-3 py-2.5"><StatusBadge value={r.status} /></td>
                    <td className="px-3 py-2.5 text-right text-slate-500">{formatKes(r.rider_earnings)}</td>
                    <td className="px-3 py-2.5 text-right font-semibold text-slate-900">{formatKes(r.eligible_earnings)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-600">{formatPct(r.commission_rate_snapshot)}</td>
                    <td className="px-3 py-2.5 text-right font-bold text-emerald-700">{formatKes(r.company_commission)}</td>
                    <td className="px-3 py-2.5 text-right font-semibold text-blue-700">{formatKes(r.rider_net)}</td>
                    <td className="px-3 py-2.5">
                      <span className="font-mono text-[11px] bg-slate-100 px-2 py-0.5 rounded font-semibold">{r.settlement_period}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        onClick={() => setSelectedDelivery(r.delivery_id)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        title="Inspect full traceability"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {selectedDelivery && (
        <DeliveryDetailModal
          deliveryId={selectedDelivery}
          onClose={() => setSelectedDelivery(null)}
          onOpenChat={(id) => { setSelectedDelivery(null); setChatDelivery(id); }}
        />
      )}
      {chatDelivery && <MaskedChatDrawer deliveryId={chatDelivery} onClose={() => setChatDelivery(null)} />}
    </Layout>
  );
}
