import React, { useEffect, useState, useCallback } from 'react';
import { CheckCircle2, Smartphone, FileText, Plus, X } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { apiRequest } from '../../lib/api';
import { formatKes, formatPct } from '../../lib/nairobi';

export function AdminSettlements() {
  const [data, setData] = useState<any>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [receipts, setReceipts] = useState<any[]>([]);
  const [statementRider, setStatementRider] = useState<any>(null);
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjForm, setAdjForm] = useState({
    riderId: 'RID-001',
    adjustmentType: 'Bonus',
    amountKes: 200,
    reason: '',
  });

  const load = useCallback(async () => {
    const res = await apiRequest('/finance/settlements');
    setData(res);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const approvePeriod = async (code: string) => {
    setNotice(null);
    await apiRequest(`/finance/periods/${code}/approve`, { method: 'POST' });
    setNotice(`Settlement period ${code} approved and locked for disbursement.`);
    load();
  };

  const payPeriod = async (code: string) => {
    setNotice(null);
    const method = data?.commissionCollection?.startsWith('Deduct') ? 'M-Pesa B2C' : 'M-Pesa Paybill';
    const res = await apiRequest<{ receipts: any[] }>(`/finance/periods/${code}/pay`, {
      method: 'POST',
      body: { paymentMethod: method },
    });
    setReceipts(res.receipts || []);
    setNotice(`Settlement period ${code} settled via ${method}! ${res.receipts.length} M-Pesa transactions recorded.`);
    load();
  };

  const openStatement = async (riderId: string) => {
    const res = await apiRequest(`/finance/statements/${riderId}`);
    setStatementRider(res);
  };

  const createAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/finance/adjustments', {
      method: 'POST',
      body: { ...adjForm, amountKes: Number(adjForm.amountKes) },
    });
    setAdjOpen(false);
    setAdjForm({ riderId: 'RID-001', adjustmentType: 'Bonus', amountKes: 200, reason: '' });
    setNotice('Financial adjustment logged to rider statement & audit trail.');
    load();
  };

  if (!data) {
    return (
      <Layout title="Settlements & Rider Statements" subtitle="Weekly/monthly settlement cycles, approval & M-Pesa payment recording">
        <div className="py-16 text-center text-sm text-slate-500">Loading settlement engine...</div>
      </Layout>
    );
  }

  return (
    <Layout
      title="Settlements & Rider Statements"
      subtitle={`Collection policy: ${data.commissionCollection}`}
    >
      <div className="space-y-6">
        {/* Reconciliation Check Banner */}
        <div className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
          data.reconciliation.status === 'OK'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
            : 'border-rose-200 bg-rose-50 text-rose-900'
        }`}>
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Ledger Reconciliation Check: <strong>{data.reconciliation.status}</strong> - Period Totals ({formatKes(data.reconciliation.periodCommissionTotal)}) = Commission Ledger Total ({formatKes(data.reconciliation.ledgerCommissionTotal)})
          </div>
          <button
            onClick={() => setAdjOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" /> Record Adjustment
          </button>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
            {notice}
          </div>
        )}

        {receipts.length > 0 && (
          <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                <Smartphone className="h-4 w-4" /> Latest M-Pesa Disbursement Receipts
              </h3>
              <button onClick={() => setReceipts([])} className="text-xs text-slate-400 hover:text-slate-700">Dismiss</button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {receipts.map((r, i) => (
                <div key={i} className="rounded-lg bg-emerald-50/70 border border-emerald-200 p-3 text-xs">
                  <div className="flex justify-between font-bold text-slate-900">
                    <span>{r.riderName} ({r.riderId})</span>
                    <span className="font-mono text-emerald-700">{r.mpesaReference}</span>
                  </div>
                  <div className="text-slate-600 mt-1">{formatKes(r.amountKes)} • {r.channel} ({r.maskedPhone})</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Settlement Periods Table */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 mb-1">Settlement Periods (Approve & Pay via M-Pesa)</h2>
          <p className="text-xs text-slate-500 mb-4">Period grouping dynamically follows the Settlement Cycle Policy in Decisions & Projections</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Period</th>
                  <th className="px-3 py-2.5 font-semibold">Type</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Completed</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Eligible Earnings</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Company Commission</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Rider Net</th>
                  <th className="px-3 py-2.5 font-semibold">Status & Ref</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Settlement Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.periods.map((p: any) => (
                  <tr key={p.period_code} className="hover:bg-slate-50">
                    <td className="px-3 py-3 font-mono font-bold text-slate-900">{p.period_code}</td>
                    <td className="px-3 py-3 text-slate-600">{p.period_type}</td>
                    <td className="px-3 py-3 text-right font-medium">{p.completed_deliveries || 0}</td>
                    <td className="px-3 py-3 text-right font-medium">{formatKes(p.eligible_earnings)}</td>
                    <td className="px-3 py-3 text-right font-bold text-emerald-700">{formatKes(p.company_commission)}</td>
                    <td className="px-3 py-3 text-right font-semibold text-blue-700">{formatKes(p.rider_net)}</td>
                    <td className="px-3 py-3">
                      <StatusBadge value={p.status} />
                      {p.mpesa_reference && <div className="font-mono text-[10px] text-slate-500 mt-0.5">{p.mpesa_reference}</div>}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        {p.status === 'Pending' && Number(p.completed_deliveries) > 0 && (
                          <button
                            onClick={() => approvePeriod(p.period_code)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Approve
                          </button>
                        )}
                        {p.status !== 'Paid' && Number(p.completed_deliveries) > 0 && (
                          <button
                            onClick={() => payPeriod(p.period_code)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            <Smartphone className="h-3.5 w-3.5" /> Pay M-Pesa
                          </button>
                        )}
                        {Number(p.completed_deliveries) === 0 && (
                          <span className="text-[11px] text-slate-400">No completed jobs</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Per-Rider Statements Summary */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 mb-1">Per-Rider Statements Summary</h2>
          <p className="text-xs text-slate-500 mb-4">Click any rider to inspect every underlying delivery line item</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Rider</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Logged</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Completed</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Failed/Canc</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Eligible (KES)</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Commission</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Rider Net</th>
                  <th className="px-3 py-2.5 font-semibold">Action Rule</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Statement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.riderStatements.map((r: any) => (
                  <tr key={r.rider_id} className="hover:bg-slate-50">
                    <td className="px-3 py-3 font-semibold text-slate-900">
                      {r.rider_name} <span className="font-mono text-[10px] text-slate-400">{r.rider_id}</span>
                    </td>
                    <td className="px-3 py-3 text-right">{r.deliveries_logged}</td>
                    <td className="px-3 py-3 text-right font-semibold text-emerald-700">{r.completed}</td>
                    <td className="px-3 py-3 text-right text-rose-600">{r.failed_cancelled}</td>
                    <td className="px-3 py-3 text-right font-medium">{formatKes(r.eligible_earnings)}</td>
                    <td className="px-3 py-3 text-right font-bold text-emerald-700">{formatKes(r.company_commission)}</td>
                    <td className="px-3 py-3 text-right font-bold text-blue-700">{formatKes(r.rider_net)}</td>
                    <td className="px-3 py-3 text-slate-600">{r.settlement_action}</td>
                    <td className="px-3 py-3 text-right">
                      <button
                        onClick={() => openStatement(r.rider_id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <FileText className="h-3.5 w-3.5" /> View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Payment History & Adjustments */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 mb-3">Recorded Settlement Payments ({data.payments.length})</h3>
            {data.payments.length === 0 ? (
              <p className="text-xs text-slate-500">Click "Pay M-Pesa" on any settlement period above to record disbursements.</p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {data.payments.map((p: any) => (
                  <div key={p.id} className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs flex justify-between items-center">
                    <div>
                      <div className="font-bold text-slate-900">{p.rider_name} ({p.rider_id}) • <span className="font-mono">{p.period_code}</span></div>
                      <div className="text-slate-500 mt-0.5">{p.payment_method} • Ref: <span className="font-mono font-semibold text-emerald-700">{p.mpesa_reference}</span></div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-slate-900">{formatKes(p.amount_settled)}</div>
                      <div className="text-[10px] text-slate-400">{p.direction}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 mb-3">Financial Adjustments ({data.adjustments.length})</h3>
            {data.adjustments.length === 0 ? (
              <p className="text-xs text-slate-500">No bonuses, deductions, or dispute credits recorded yet.</p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {data.adjustments.map((a: any) => (
                  <div key={a.id} className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs flex justify-between items-center">
                    <div>
                      <div className="font-bold text-slate-900">{a.rider_name} ({a.rider_id}) - {a.adjustment_type}</div>
                      <div className="text-slate-600 mt-0.5">{a.reason}</div>
                    </div>
                    <div className={`font-bold ${a.amount_kes >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {a.amount_kes >= 0 ? '+' : ''}{formatKes(a.amount_kes)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Traceable Rider Statement Modal */}
      {statementRider && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[88vh] w-full max-w-3xl flex flex-col rounded-2xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Traceable Rider Statement - {statementRider.rider.name} ({statementRider.rider.rider_id})
                </h3>
                <p className="text-xs text-slate-500">{statementRider.rider.service_area} • Preferred cycle: {statementRider.rider.preferred_cycle}</p>
              </div>
              <button onClick={() => setStatementRider(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </div>
            <div className="p-6 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Date / ID</th>
                    <th className="px-3 py-2">Business</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Eligible</th>
                    <th className="px-3 py-2 text-right">Rate</th>
                    <th className="px-3 py-2 text-right">Commission</th>
                    <th className="px-3 py-2 text-right">Rider Net</th>
                    <th className="px-3 py-2">Period</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {statementRider.deliveries.map((d: any) => (
                    <tr key={d.delivery_id}>
                      <td className="px-3 py-2 font-mono">{d.delivery_id}<div className="text-[10px] text-slate-400">{d.delivery_date}</div></td>
                      <td className="px-3 py-2">{d.business_name}</td>
                      <td className="px-3 py-2"><StatusBadge value={d.status} /></td>
                      <td className="px-3 py-2 text-right">{formatKes(d.eligible_earnings)}</td>
                      <td className="px-3 py-2 text-right font-mono">{formatPct(d.commission_rate_snapshot)}</td>
                      <td className="px-3 py-2 text-right text-emerald-700 font-semibold">{formatKes(d.company_commission)}</td>
                      <td className="px-3 py-2 text-right text-blue-700 font-semibold">{formatKes(d.rider_net)}</td>
                      <td className="px-3 py-2 font-mono">{d.settlement_period}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Financial Adjustment Modal */}
      {adjOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={createAdjustment} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">Record Financial Adjustment</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Rider</label>
                <select value={adjForm.riderId} onChange={(e) => setAdjForm({ ...adjForm, riderId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  {data.riderStatements.map((r: any) => <option key={r.rider_id} value={r.rider_id}>{r.rider_id} - {r.rider_name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Adjustment Type</label>
                <select value={adjForm.adjustmentType} onChange={(e) => setAdjForm({ ...adjForm, adjustmentType: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  <option value="Bonus">Bonus</option>
                  <option value="Deduction">Deduction</option>
                  <option value="Dispute Credit">Dispute Credit</option>
                  <option value="Commission Adjustment">Commission Adjustment</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (KES - negative for deduction)</label>
                <input type="number" required value={adjForm.amountKes} onChange={(e) => setAdjForm({ ...adjForm, amountKes: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Audit Reason</label>
                <input required value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} placeholder="e.g. Peak hour incentive or dispute resolution" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAdjOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700">Save Adjustment</button>
            </div>
          </form>
        </div>
      )}
    </Layout>
  );
}
