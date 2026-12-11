import React, { useEffect, useState, useCallback } from 'react';
import { Eye, MessageSquare, Sparkles, XCircle, RefreshCw, Download, CheckCircle2, X } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { StarRating, InteractiveStarPicker } from '../../components/StarRating';
import { DeliveryDetailModal } from '../../components/DeliveryDetailModal';
import { MaskedChatDrawer } from '../../components/MaskedChatDrawer';
import { apiRequest, downloadFile } from '../../lib/api';
import { getSocket } from '../../lib/socket';
import { Delivery } from '../../types';
import { formatKes, shortArea } from '../../lib/nairobi';

export function BusinessDeliveries() {
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedDelivery, setSelectedDelivery] = useState<string | null>(null);
  const [chatDelivery, setChatDelivery] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [payModal, setPayModal] = useState<Delivery | null>(null);
  const [payMode, setPayMode] = useState<'ON_APP_WALLET' | 'DIRECT_SEPARATE'>('ON_APP_WALLET');
  const [payRef, setPayRef] = useState('');
  const [paySubmitting, setPaySubmitting] = useState(false);

  const submitPaymentConfirmation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModal) return;
    setPaySubmitting(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ paymentStatus: string }>(`/deliveries/${payModal.delivery_id}/confirm-payment`, {
        method: 'POST',
        body: {
          paymentMode: payMode,
          paymentRef: payRef.trim() || `MPESA-${payModal.delivery_id.replace('-', '')}`,
        },
      });
      setNotice(`Payment confirmed for ${payModal.delivery_id} (Status: ${res.paymentStatus}). Official receipt is ready to download.`);
      setPayModal(null);
      setPayRef('');
      load();
    } catch (err: any) {
      setNotice(err.message);
    } finally {
      setPaySubmitting(false);
    }
  };

  const load = useCallback(async () => {
    const qs = statusFilter !== 'ALL' ? `?status=${encodeURIComponent(statusFilter)}` : '';
    const data = await apiRequest<{ deliveries: Delivery[] }>(`/deliveries${qs}`);
    setDeliveries(data.deliveries);
  }, [statusFilter]);

  useEffect(() => {
    load();
    const s = getSocket();
    if (!s) return;
    s.on('delivery:updated', load);
    return () => {
      s.off('delivery:updated', load);
    };
  }, [load]);

  const triggerAutoFallback = async (id: string) => {
    setNotice(null);
    try {
      const res = await apiRequest<{ message: string }>(`/deliveries/${id}/fallback`, {
        method: 'POST',
        body: { mode: 'Auto-allocated' },
      });
      setNotice(res.message);
      load();
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const cancelDelivery = async (id: string) => {
    await apiRequest(`/deliveries/${id}/cancel`, { method: 'POST', body: { reason: 'Cancelled by business' } });
    load();
  };

  const rateDelivery = async (id: string, rating: number) => {
    await apiRequest(`/deliveries/${id}/rate`, { method: 'POST', body: { rating } });
    setNotice(`Rated delivery ${id} ${rating}/5 stars - rider reliability score updated!`);
    load();
  };

  return (
    <Layout
      title="Deliveries, Live Tracking & Star Ratings"
      subtitle="Track your riders live, handle declined offers with instant fallback, and rate completed deliveries 1-5 stars"
    >
      <div className="space-y-5">
        {notice && (
          <div className="rounded-xl border border-purple-200 bg-purple-50 px-4 py-3 text-xs font-semibold text-purple-900">
            {notice}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {['ALL', 'Awaiting Rider Approval', 'Order Assigned', 'Order Picked', 'In Transit', 'Delivered', 'Offer Declined', 'Failed', 'Cancelled'].map((s) => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold border transition ${
                  statusFilter === s
                    ? 'bg-purple-700 text-white border-purple-700'
                    : 'bg-white text-purple-900 border-purple-200 hover:bg-purple-50'
                }`}
              >
                {s === 'ALL' ? 'All Orders' : s}
              </button>
            ))}
          </div>
          <button onClick={load} className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-white px-3 py-1.5 text-xs font-semibold text-purple-800 hover:bg-purple-50">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        <div className="rounded-2xl border border-purple-200 bg-white shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-purple-50/80 border-b border-purple-100 text-purple-900">
                <tr>
                  <th className="px-4 py-3 font-semibold">Delivery</th>
                  <th className="px-4 py-3 font-semibold">Route & Package</th>
                  <th className="px-4 py-3 font-semibold">Assigned Rider</th>
                  <th className="px-4 py-3 font-semibold">Mode / Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Charge</th>
                  <th className="px-4 py-3 font-semibold text-right">Rating & Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-purple-50">
                {deliveries.map((d) => (
                  <tr key={d.delivery_id} className="hover:bg-purple-50/40">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-purple-950">{d.delivery_id}</div>
                      <div className="text-[11px] text-slate-400">{d.delivery_date}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">
                        {shortArea(d.pickup_area)} → {shortArea(d.dropoff_area)}
                        {Number(d.distance_km) > 0 && (
                          <span className="ml-1.5 rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                            {d.distance_km} km
                          </span>
                        )}
                      </div>
                      <div className="text-slate-500">{d.package_description}</div>
                    </td>
                    <td className="px-4 py-3">
                      {d.rider_id ? (
                        <div>
                          <div className="font-bold text-purple-950">{d.rider_name} ({d.rider_id})</div>
                          <div className="mt-0.5"><StarRating rating={d.rider_rating} size="xs" /></div>
                        </div>
                      ) : (
                        <span className="text-orange-600 italic font-medium">Awaiting rider acceptance</span>
                      )}
                    </td>
                    <td className="px-4 py-3 space-y-1">
                      <div className="space-x-1">
                        <StatusBadge value={d.allocation_mode} />
                        <StatusBadge value={d.status} />
                      </div>
                      {(d.status === 'Delivered' || d.status === 'Completed') && (
                        <div className="flex items-center gap-1">
                          <StatusBadge value={d.payment_status || 'Unpaid'} />
                          <span className="text-[10px] text-slate-500">
                            {d.payment_mode === 'DIRECT_SEPARATE' ? 'Direct' : 'On-App'}
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-purple-950">{formatKes(d.rider_earnings)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                        {d.status === 'Offer Declined' && (
                          <button
                            onClick={() => triggerAutoFallback(d.delivery_id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-orange-500 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-orange-600"
                          >
                            <Sparkles className="h-3.5 w-3.5" /> Auto-Allocate Fallback
                          </button>
                        )}
                        {(d.status === 'Delivered' || d.status === 'Completed') && !d.business_payment_confirmed && (
                          <button
                            onClick={() => {
                              setPayModal(d);
                              setPayMode(d.payment_mode || 'ON_APP_WALLET');
                              setPayRef(`MPESA-${d.delivery_id.replace('-', '')}`);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3 w-3" /> Confirm Paid
                          </button>
                        )}
                        {(d.status === 'Delivered' || d.status === 'Completed') && !d.rating_given && (
                          <InteractiveStarPicker onSelect={(stars) => rateDelivery(d.delivery_id, stars)} />
                        )}
                        {(d.status === 'Delivered' || d.status === 'Completed') && d.rating_given && (
                          <span className="rounded-lg bg-purple-50 border border-purple-200 px-2 py-1">
                            <StarRating rating={d.rating_given} size="xs" />
                          </span>
                        )}
                        {d.rider_id && (
                          <button
                            onClick={() => setChatDelivery(d.delivery_id)}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                              d.status === 'Delivered' || d.status === 'Completed'
                                ? 'border-slate-200 text-slate-600 hover:bg-slate-50'
                                : 'border-purple-200 bg-purple-50 text-purple-800 hover:bg-purple-100'
                            }`}
                            title={d.status === 'Delivered' ? 'View Read-Only Chat & Receipt' : 'Live Chat with Rider'}
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            {d.status === 'Delivered' || d.status === 'Completed' ? 'Chat Archive' : 'Chat'}
                          </button>
                        )}
                        {(d.status === 'Delivered' || d.status === 'Completed') && (
                          <button
                            onClick={() =>
                              downloadFile(`/deliveries/${d.delivery_id}/receipt?format=html`, `Coura-Receipt-${d.delivery_id}.html`)
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-2 py-1 text-[11px] font-bold text-purple-800 hover:bg-purple-100"
                            title="Download Official Receipt"
                          >
                            <Download className="h-3 w-3" /> Receipt
                          </button>
                        )}
                        <button
                          onClick={() => setSelectedDelivery(d.delivery_id)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                          title="Inspect Delivery"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {['Awaiting Rider Approval', 'Pending Offer', 'Offer Declined', 'Order Assigned', 'Assigned'].includes(d.status) && (
                          <button
                            onClick={() => cancelDelivery(d.delivery_id)}
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                            title="Cancel Request"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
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

      {/* Business Pay-Upon-Delivery Confirmation Modal */}
      {payModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPayModal(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">
                Confirm Payment Upon Delivery - {payModal.delivery_id}
              </h3>
              <button onClick={() => setPayModal(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="rounded-xl bg-purple-50 border border-purple-200 p-3 text-xs text-purple-950">
              Rider: <strong>{payModal.rider_name}</strong> | Amount: <strong>{formatKes(payModal.rider_earnings)}</strong>
            </div>
            <form onSubmit={submitPaymentConfirmation} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Payment Method Used</label>
                <select
                  value={payMode}
                  onChange={(e) => setPayMode(e.target.value as any)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                >
                  <option value="ON_APP_WALLET">Paid via Coura App (Credits Rider Wallet for Withdrawal)</option>
                  <option value="DIRECT_SEPARATE">Paid Rider Directly / Separately (M-Pesa / Cash)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">M-Pesa / Payment Reference *</label>
                <input
                  required
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="e.g. SLK88412AB"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono uppercase"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPayModal(null)} className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={paySubmitting}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {paySubmitting ? 'Confirming...' : 'Confirm Payment Made'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
