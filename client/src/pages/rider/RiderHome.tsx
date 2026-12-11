import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Power, Navigation, CheckCircle2, XCircle, Compass, ShieldAlert } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { apiRequest } from '../../lib/api';
import { getSocket } from '../../lib/socket';
import { formatKes, formatPct, NAIROBI_AREAS, shortArea } from '../../lib/nairobi';

export function RiderHome() {
  const [profile, setProfile] = useState<any>(null);
  const [offers, setOffers] = useState<any[]>([]);
  const [declineReasons, setDeclineReasons] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gpsArea, setGpsArea] = useState('Nairobi - Westlands');

  const load = useCallback(async () => {
    const [p, o] = await Promise.all([
      apiRequest('/rider/profile'),
      apiRequest<{ offers: any[] }>('/rider/offers'),
    ]);
    setProfile(p);
    setOffers(o.offers);
    if (p.rider?.service_area) setGpsArea(p.rider.service_area);
  }, []);

  useEffect(() => {
    load();
    const s = getSocket();
    if (!s) return;
    s.on('delivery:updated', load);
    s.on('notification', load);
    return () => {
      s.off('delivery:updated', load);
      s.off('notification', load);
    };
  }, [load]);

  const toggleAvailability = async () => {
    if (!profile?.rider) return;
    setError(null);
    setNotice(null);
    const next = profile.rider.availability === 'Available' ? 'Offline' : 'Available';
    try {
      await apiRequest('/rider/availability', { method: 'PATCH', body: { availability: next } });
      setNotice(`Availability switched to ${next}.`);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const broadcastGps = async (areaName: string) => {
    setError(null);
    setNotice(null);
    const found = NAIROBI_AREAS.find((a) => a.name === areaName) || NAIROBI_AREAS[0];
    // Add slight realistic GPS jitter (~100m)
    const lat = found.lat + (Math.random() - 0.5) * 0.002;
    const lng = found.lng + (Math.random() - 0.5) * 0.002;
    await apiRequest('/rider/location', { method: 'PATCH', body: { lat, lng, serviceArea: areaName } });
    setGpsArea(areaName);
    setNotice(`Live GPS updated to ${areaName} (${lat.toFixed(4)}, ${lng.toFixed(4)}). Visible to HQ Admin & active assigned delivery only.`);
    load();
  };

  const respondOffer = async (deliveryId: string, decision: 'Accept' | 'Decline') => {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/deliveries/${deliveryId}/respond`, {
        method: 'POST',
        body: { decision, reason: declineReasons[deliveryId] || 'Unavailable for this route' },
      });
      setNotice(
        decision === 'Accept'
          ? `Accepted ${deliveryId}! Head to Active Delivery & POD to confirm pickup.`
          : `Declined ${deliveryId}. Business has been notified for fallback dispatch.`
      );
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const rider = profile?.rider;
  const activeDelivery = profile?.activeDelivery;
  const pendingOffers = offers.filter(
    (o) => o.status === 'Pending' && (o.delivery_status === 'Awaiting Rider Approval' || o.delivery_status === 'Pending Offer')
  );

  return (
    <Layout
      title={rider ? `${rider.name} (${rider.rider_id})` : 'Rider Dispatch Hub'}
      subtitle="Manage your availability, live Nairobi GPS position, and incoming delivery offers"
    >
      <div className="max-w-3xl space-y-6">
        {rider && rider.status !== 'Approved' && (
          <div className="rounded-2xl border border-orange-300 bg-orange-50/80 p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="h-5 w-5 text-orange-600 shrink-0 mt-0.5" />
                <div className="text-xs text-orange-950">
                  <div className="font-extrabold text-sm">Rider Onboarding & KYC Status: {rider.status}</div>
                  <p className="mt-1">
                    {rider.review_notes || `Your Driving Licence (${rider.licence_number}), National ID (${rider.national_id_number}), and Vehicle (${rider.vehicle_plate}) are being reviewed by Coura Admin.`}
                  </p>
                </div>
              </div>
              <StatusBadge value={rider.status} />
            </div>
            <div className="grid grid-cols-4 gap-2 text-[11px] font-bold">
              {['Submitted (Pending)', 'Under Review', 'Documents Verified', 'Approved'].map((st, i) => {
                const rank = rider.status === 'Pending' ? 0 : rider.status === 'Under Review' || rider.status === 'Changes Requested' ? 1 : rider.status === 'Documents Verified' ? 2 : 3;
                return (
                  <div key={st} className={`rounded-lg px-2.5 py-1.5 text-center border ${i <= rank ? 'bg-purple-700 text-white border-purple-700' : 'bg-white text-slate-400 border-slate-200'}`}>
                    {st}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">{notice}</div>}
        {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">{error}</div>}

        {/* Active Delivery Callout */}
        {activeDelivery && (
          <div className="rounded-2xl bg-gradient-to-r from-[#4c1d95] to-orange-500 text-white p-5 shadow-md flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-orange-200">Active Job In Progress</div>
              <div className="mt-1 text-lg font-extrabold">
                {activeDelivery.delivery_id} - {shortArea(activeDelivery.pickup_area)} → {shortArea(activeDelivery.dropoff_area)}
              </div>
              <div className="text-xs text-purple-100 mt-0.5">
                {activeDelivery.business_name} • Status: <strong>{activeDelivery.status}</strong> • Gross {formatKes(activeDelivery.rider_earnings)}
              </div>
            </div>
            <Link
              to="/rider/active"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-extrabold text-purple-900 hover:bg-purple-50"
            >
              <Compass className="h-4 w-4 text-orange-500" /> Open Active Delivery
            </Link>
          </div>
        )}

        {/* Availability & Live GPS Control Card */}
        {rider && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs text-slate-500">Current Dispatch Availability</div>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge value={rider.availability} />
                  <span className="text-xs text-slate-500">
                    {rider.vehicle_type} • {rider.vehicle_plate} • ★ {rider.rating ?? 'New'}
                  </span>
                </div>
              </div>
              <button
                disabled={rider.status !== 'Approved' || rider.availability === 'Busy'}
                onClick={toggleAvailability}
                className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold transition disabled:opacity-50 ${
                  rider.availability === 'Available'
                    ? 'bg-slate-900 text-white hover:bg-slate-800'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                }`}
              >
                <Power className="h-4 w-4" />
                {rider.availability === 'Busy'
                  ? 'Busy on Active Delivery'
                  : rider.availability === 'Available'
                    ? 'Go Offline'
                    : 'Go Online & Available'}
              </button>
            </div>

            <div className="pt-4 border-t border-slate-100 flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[200px]">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Broadcast Live Nairobi GPS Position (Current: {Number(rider.lat).toFixed(4)}, {Number(rider.lng).toFixed(4)})
                </label>
                <select value={gpsArea} onChange={(e) => setGpsArea(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                  {NAIROBI_AREAS.map((a) => <option key={a.name} value={a.name}>{a.name}</option>)}
                </select>
              </div>
              <button
                onClick={() => broadcastGps(gpsArea)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Navigation className="h-3.5 w-3.5" /> Update GPS Ping
              </button>
            </div>
          </div>
        )}

        {/* Incoming Pending Delivery Offers */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Incoming Delivery Offers ({pendingOffers.length})</h2>
              <p className="text-xs text-slate-500">Review gross fee, transparent commission deduction, and net payout before accepting</p>
            </div>
          </div>

          {pendingOffers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
              No pending delivery offers right now. Stay <strong>Available</strong> to receive Nairobi auto-dispatch or preferred-rider requests.
            </div>
          ) : (
            <div className="space-y-3">
              {pendingOffers.map((o) => (
                <div key={o.id} className="rounded-xl border-2 border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm text-slate-900">{o.delivery_id}</span>
                      <StatusBadge value={o.offer_type} />
                    </div>
                    <span className="text-xs font-semibold text-slate-600">{o.business_name}</span>
                  </div>

                  <div className="text-xs text-slate-700 space-y-1">
                    <div><strong>Pickup:</strong> {o.pickup_area} - {o.pickup_address}</div>
                    <div><strong>Dropoff:</strong> {o.dropoff_area} - {o.dropoff_address}</div>
                    <div><strong>Parcel:</strong> {o.package_description} ({o.package_weight_kg} kg)</div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-white border border-slate-200 p-3 text-xs">
                    <div>
                      <div className="text-[10px] text-slate-500">Gross Earnings</div>
                      <div className="font-bold text-slate-900">{formatKes(o.rider_earnings)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-amber-700">Commission ({formatPct(o.estimated_commission_rate)})</div>
                      <div className="font-bold text-amber-800">-{formatKes(o.estimated_company_commission)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-emerald-700">Your Net Earnings</div>
                      <div className="font-extrabold text-emerald-700">{formatKes(o.estimated_rider_net)}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => respondOffer(o.delivery_id, 'Accept')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-4 w-4" /> Accept Delivery
                    </button>
                    <input
                      placeholder="Decline reason (optional)"
                      value={declineReasons[o.delivery_id] || ''}
                      onChange={(e) => setDeclineReasons({ ...declineReasons, [o.delivery_id]: e.target.value })}
                      className="flex-1 min-w-[140px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    <button
                      onClick={() => respondOffer(o.delivery_id, 'Decline')}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <XCircle className="h-4 w-4" /> Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
