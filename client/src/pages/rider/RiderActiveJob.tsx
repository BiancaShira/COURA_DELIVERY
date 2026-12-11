import React, { useEffect, useState, useCallback } from 'react';
import { PackageCheck, Truck, AlertTriangle, MessageSquare, CheckCircle2, Box } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { NairobiMap, MapMarker } from '../../components/NairobiMap';
import { MaskedChatDrawer } from '../../components/MaskedChatDrawer';
import { apiRequest } from '../../lib/api';
import { formatKes } from '../../lib/nairobi';

const FLOW_STEPS = ['Awaiting Rider Approval', 'Order Assigned', 'Order Picked', 'In Transit', 'Delivered'];

function getStepIndex(status: string): number {
  if (status === 'Awaiting Rider Approval' || status === 'Pending Offer') return 0;
  if (status === 'Order Assigned' || status === 'Assigned') return 1;
  if (status === 'Order Picked') return 2;
  if (status === 'In Transit' || status === 'In transit') return 3;
  if (status === 'Delivered' || status === 'Completed') return 4;
  return 1;
}

export function RiderActiveJob() {
  const [profile, setProfile] = useState<any>(null);
  const [podForm, setPodForm] = useState({
    dropoffConfirmBy: '',
    podNotes: '',
    paymentMode: 'ON_APP_WALLET' as 'ON_APP_WALLET' | 'DIRECT_SEPARATE',
    riderPaymentConfirmed: true,
  });
  const [failReason, setFailReason] = useState('');
  const [showFail, setShowFail] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const p = await apiRequest('/rider/profile');
    setProfile(p);
    if (p.rider?.payout_preference) {
      setPodForm((prev) => ({ ...prev, paymentMode: p.rider.payout_preference }));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const d = profile?.activeDelivery;
  const rider = profile?.rider;

  const confirmPicked = async () => {
    if (!d) return;
    setError(null);
    await apiRequest(`/deliveries/${d.delivery_id}/pickup`, { method: 'POST' });
    setNotice(`Order ${d.delivery_id} marked Order Picked. Next step: start In Transit!`);
    load();
  };

  const startTransit = async () => {
    if (!d) return;
    setError(null);
    await apiRequest(`/deliveries/${d.delivery_id}/transit`, { method: 'POST' });
    setNotice(`Order ${d.delivery_id} is now In Transit! Business can track live and chat with you.`);
    load();
  };

  const completeDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!d) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ financials: any }>(`/deliveries/${d.delivery_id}/complete`, {
        method: 'POST',
        body: {
          recipientSignedBy: podForm.dropoffConfirmBy || 'Confirmed at Dropoff',
          podNotes: podForm.podNotes,
          paymentMode: podForm.paymentMode,
          riderPaymentConfirmed: podForm.riderPaymentConfirmed,
        },
      });
      setNotice(
        `Order ${d.delivery_id} marked Delivered! Eligible: ${formatKes(res.financials.eligibleEarnings)}, Commission: ${formatKes(res.financials.companyCommission)}, Your Net: ${formatKes(res.financials.riderNet)}. Business notified to confirm payment upon delivery.`
      );
      setPodForm((prev) => ({ ...prev, dropoffConfirmBy: '', podNotes: '' }));
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const reportFailed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!d) return;
    setError(null);
    await apiRequest(`/deliveries/${d.delivery_id}/fail`, { method: 'POST', body: { reason: failReason } });
    setShowFail(false);
    setFailReason('');
    setNotice(`Delivery ${d.delivery_id} marked Failed. Eligible earnings and commission set to KES 0.`);
    load();
  };

  const markers: MapMarker[] = [];
  if (d) {
    markers.push({ id: 'p', lat: d.pickup_lat, lng: d.pickup_lng, label: `Pickup: ${d.pickup_area}`, sublabel: d.pickup_address, kind: 'pickup' });
    markers.push({ id: 'd', lat: d.dropoff_lat, lng: d.dropoff_lng, label: `Dropoff: ${d.dropoff_area}`, sublabel: d.dropoff_address, kind: 'dropoff' });
    if (rider) {
      markers.push({ id: 'r', lat: rider.lat, lng: rider.lng, label: 'Your Current GPS', kind: 'rider-busy' });
    }
  }

  const currentIdx = d ? getStepIndex(d.status) : 0;

  return (
    <Layout title="Active Delivery Flow" subtitle="Step-by-step flow: Order Assigned -> Order Picked -> In Transit -> Delivered (Archives Chat & Receipt)">
      <div className="max-w-3xl space-y-5">
        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" /> {notice}
          </div>
        )}
        {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">{error}</div>}

        {!d ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center space-y-2">
            <div className="text-base font-bold text-slate-900">No Active Delivery Assigned</div>
            <p className="text-xs text-slate-500">Accept an incoming offer on Dispatch & Offers to start a delivery.</p>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
            {/* 5-Step Progress Flow Bar */}
            <div className="grid grid-cols-5 gap-1.5">
              {FLOW_STEPS.map((step, i) => {
                const done = i <= currentIdx;
                return (
                  <div key={step} className="space-y-1.5">
                    <div className={`h-2 rounded-full transition ${done ? (i === currentIdx ? 'bg-orange-500' : 'bg-purple-700') : 'bg-slate-200'}`} />
                    <div className={`text-[10px] font-semibold leading-tight ${done ? 'text-slate-900' : 'text-slate-400'}`}>
                      {step}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-lg font-extrabold text-slate-900">{d.delivery_id}</span>
                  <StatusBadge value={d.status} />
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Business: <strong>{d.business_name}</strong> - Gross Earnings: <strong className="text-orange-600">{formatKes(d.rider_earnings)}</strong>
                </div>
              </div>
              <button
                onClick={() => setChatOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white hover:bg-purple-800"
              >
                <MessageSquare className="h-3.5 w-3.5" /> Live Chat with Business
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-orange-50/70 border border-orange-200 p-3.5">
                <div className="font-bold text-orange-950">1. Business Pickup</div>
                <div className="text-orange-900 mt-1 font-medium">{d.pickup_area}</div>
                <div className="text-orange-800">{d.pickup_address}</div>
              </div>
              <div className="rounded-xl bg-purple-50/70 border border-purple-200 p-3.5">
                <div className="font-bold text-purple-950">2. Dropoff & Package</div>
                <div className="text-purple-900 mt-1 font-medium">{d.dropoff_area} - {d.dropoff_address}</div>
                <div className="text-purple-800">{d.package_description} ({d.package_weight_kg} kg)</div>
              </div>
            </div>

            <NairobiMap
              markers={markers}
              routes={[{ id: d.delivery_id, from: [d.pickup_lat, d.pickup_lng], to: [d.dropoff_lat, d.dropoff_lng], color: '#7c3aed' }]}
              height="240px"
            />

            {/* Step Action Buttons */}
            {(d.status === 'Order Assigned' || d.status === 'Assigned') && (
              <button
                onClick={confirmPicked}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-purple-700 py-3 text-sm font-bold text-white hover:bg-purple-800 transition"
              >
                <Box className="h-5 w-5" /> Step 1: Confirm Order Picked at Store
              </button>
            )}

            {d.status === 'Order Picked' && (
              <button
                onClick={startTransit}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 py-3 text-sm font-bold text-white hover:bg-orange-600 transition"
              >
                <Truck className="h-5 w-5" /> Step 2: Start Delivery (Mark In Transit)
              </button>
            )}

            <form onSubmit={completeDelivery} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <PackageCheck className="h-4 w-4 text-orange-500" /> Final Step: Mark Delivered (Locks Chat & Receipt to Read-Only)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Dropoff Note (Optional)</label>
                  <input
                    placeholder="e.g. Handed over at Reception / Gate B"
                    value={podForm.dropoffConfirmBy}
                    onChange={(e) => setPodForm({ ...podForm, dropoffConfirmBy: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Delivery Comments (Optional)</label>
                  <input
                    placeholder="e.g. Package intact, delivered smoothly"
                    value={podForm.podNotes}
                    onChange={(e) => setPodForm({ ...podForm, podNotes: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">How You Want To Be Paid For This Delivery</label>
                  <select
                    value={podForm.paymentMode}
                    onChange={(e) => setPodForm({ ...podForm, paymentMode: e.target.value as any })}
                    className="w-full rounded-lg border border-purple-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                  >
                    <option value="ON_APP_WALLET">Paid on Coura App First (Withdraw to M-Pesa)</option>
                    <option value="DIRECT_SEPARATE">Paid Separately / Direct (Send Commission Later)</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-emerald-900 self-end cursor-pointer">
                  <input
                    type="checkbox"
                    checked={podForm.riderPaymentConfirmed}
                    onChange={(e) => setPodForm({ ...podForm, riderPaymentConfirmed: e.target.checked })}
                    className="accent-emerald-600"
                  />
                  <span>Confirm I received payment upon delivery</span>
                </label>
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 transition"
              >
                Mark Delivered & Archive Receipt
              </button>
            </form>

            <div className="pt-2 border-t border-slate-100">
              {!showFail ? (
                <button
                  onClick={() => setShowFail(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700"
                >
                  <AlertTriangle className="h-3.5 w-3.5" /> Report Delivery Exception / Failed Attempt
                </button>
              ) : (
                <form onSubmit={reportFailed} className="rounded-xl border border-rose-200 bg-rose-50 p-4 space-y-2.5">
                  <div className="text-xs font-bold text-rose-900">Report Failed Delivery (KES 0 eligible earnings & commission)</div>
                  <input
                    required
                    placeholder="Reason (e.g. Location closed / wrong dropoff address)"
                    value={failReason}
                    onChange={(e) => setFailReason(e.target.value)}
                    className="w-full rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs"
                  />
                  <div className="flex gap-2">
                    <button type="submit" className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white">Mark Failed</button>
                    <button type="button" onClick={() => setShowFail(false)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs">Cancel</button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>

      {chatOpen && d && <MaskedChatDrawer deliveryId={d.delivery_id} onClose={() => setChatOpen(false)} />}
    </Layout>
  );
}
