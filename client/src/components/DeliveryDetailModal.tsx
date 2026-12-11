import React, { useEffect, useState } from 'react';
import { X, MapPin, Package, Shield, Clock, CheckCircle2, MessageSquare } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { Delivery } from '../types';
import { formatKes, formatPct } from '../lib/nairobi';
import { StatusBadge } from './StatusBadge';
import { NairobiMap, MapMarker } from './NairobiMap';
import { useAuth } from '../context/AuthContext';

export function DeliveryDetailModal({
  deliveryId,
  onClose,
  onOpenChat,
}: {
  deliveryId: string;
  onClose: () => void;
  onOpenChat?: (id: string) => void;
}) {
  const { user } = useAuth();
  const [data, setData] = useState<{
    delivery: Delivery;
    offers: any[];
    auditEvents: any[];
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest(`/deliveries/${deliveryId}`)
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [deliveryId]);

  const d = data?.delivery;
  const markers: MapMarker[] = [];
  if (d) {
    markers.push({
      id: 'pickup',
      lat: d.pickup_lat,
      lng: d.pickup_lng,
      label: `Pickup: ${d.pickup_area}`,
      sublabel: d.pickup_address,
      kind: 'pickup',
    });
    markers.push({
      id: 'dropoff',
      lat: d.dropoff_lat,
      lng: d.dropoff_lng,
      label: `Dropoff: ${d.dropoff_area}`,
      sublabel: `${d.recipient_name} - ${d.dropoff_address}`,
      kind: 'dropoff',
    });
    if (d.rider_lat && d.rider_lng) {
      markers.push({
        id: 'rider',
        lat: d.rider_lat,
        lng: d.rider_lng,
        label: `Rider: ${d.rider_name || d.rider_id}`,
        sublabel: `${d.rider_vehicle_type || ''} ${d.rider_vehicle_plate || ''}`,
        kind: d.status === 'In transit' || d.status === 'Assigned' ? 'rider-busy' : 'rider-available',
      });
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold text-slate-900">Delivery Record {deliveryId}</h2>
            {d && <StatusBadge value={d.status} />}
            {d && <StatusBadge value={d.allocation_mode} />}
          </div>
          <div className="flex items-center gap-2">
            {d && onOpenChat && (
              <button
                onClick={() => onOpenChat(d.delivery_id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-purple-700 to-orange-500 px-3 py-1.5 text-xs font-semibold text-white hover:from-purple-800 hover:to-orange-600"
              >
                <MessageSquare className="h-3.5 w-3.5" /> Masked Chat
              </button>
            )}
            <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-purple-50 hover:text-purple-800">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading || !d ? (
            <div className="py-12 text-center text-sm text-slate-500">Loading traceable delivery record...</div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-emerald-600" /> Route & Parties
                  </h3>
                  <div className="space-y-2 text-sm">
                    <div>
                      <span className="text-xs text-slate-500">Business:</span>{' '}
                      <span className="font-semibold text-slate-900">{d.business_name} ({d.business_id})</span>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500">Pickup:</span>{' '}
                      <span className="font-medium text-slate-800">{d.pickup_area}</span> - {d.pickup_address}
                    </div>
                    <div>
                      <span className="text-xs text-slate-500">Dropoff:</span>{' '}
                      <span className="font-medium text-slate-800">{d.dropoff_area}</span> - {d.dropoff_address}
                    </div>
                    <div>
                      <span className="text-xs text-slate-500">Dropoff Label:</span>{' '}
                      <span className="font-medium text-slate-800">{d.recipient_name || 'Business Dropoff'}</span>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500">Assigned Rider:</span>{' '}
                      <span className="font-semibold text-slate-900">
                        {d.rider_id ? `${d.rider_name} (${d.rider_id})` : 'Awaiting acceptance'}
                      </span>
                      {d.rider_vehicle_plate && <span className="text-xs text-slate-500"> • {d.rider_vehicle_type} ({d.rider_vehicle_plate})</span>}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Package className="h-3.5 w-3.5 text-blue-600" /> Parcel & Traceable Financials
                  </h3>
                  <div className="space-y-2 text-sm">
                    <div>
                      <span className="text-xs text-slate-500">Package:</span>{' '}
                      <span className="font-medium text-slate-800">{d.package_description}</span> ({d.package_weight_kg} kg)
                    </div>
                    <div>
                      <span className="text-xs text-slate-500">Delivery Date / Period:</span>{' '}
                      <span className="font-medium text-slate-800">{d.delivery_date}</span> • Settlement:{' '}
                      <span className="font-mono text-xs font-semibold bg-slate-100 px-2 py-0.5 rounded">{d.settlement_period}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                      <div className="rounded-lg bg-slate-50 p-2.5">
                        <div className="text-[11px] text-slate-500">Gross Delivery Fee</div>
                        <div className="text-sm font-bold text-slate-900">{formatKes(d.rider_earnings)}</div>
                      </div>
                      {user?.role !== 'BUSINESS' ? (
                        <>
                          <div className="rounded-lg bg-emerald-50 p-2.5">
                            <div className="text-[11px] text-emerald-700">Eligible Earnings</div>
                            <div className="text-sm font-bold text-emerald-900">{formatKes(d.eligible_earnings)}</div>
                          </div>
                          <div className="rounded-lg bg-amber-50 p-2.5">
                            <div className="text-[11px] text-amber-800">
                              Company Commission ({formatPct(d.commission_rate_snapshot)})
                            </div>
                            <div className="text-sm font-bold text-amber-900">{formatKes(d.company_commission)}</div>
                          </div>
                          <div className="rounded-lg bg-blue-50 p-2.5">
                            <div className="text-[11px] text-blue-800">Rider Net Earnings</div>
                            <div className="text-sm font-bold text-blue-900">{formatKes(d.rider_net)}</div>
                          </div>
                        </>
                      ) : (
                        <div className="rounded-lg bg-slate-50 p-2.5">
                          <div className="text-[11px] text-slate-500">Billing Status</div>
                          <div className="text-sm font-bold text-slate-900">
                            {d.status === 'Completed' ? 'Billable' : d.status === 'Failed' || d.status === 'Cancelled' ? 'Not Charged' : 'Pending'}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {d.status === 'Completed' && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 flex items-start gap-3">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="text-sm">
                    <div className="font-semibold text-emerald-900">Proof of Delivery Verified</div>
                    <div className="text-emerald-800 mt-0.5">
                      Signed by <strong>{d.pod_recipient_signed_by}</strong> at {d.delivered_at} • {d.pod_notes}
                    </div>
                  </div>
                </div>
              )}

              {(d.status === 'Failed' || d.status === 'Cancelled') && d.exception_reason && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
                  <strong>Exception Recorded ({d.status}):</strong> {d.exception_reason}. Eligible earnings and company commission are automatically set to KES 0.
                </div>
              )}

              <NairobiMap
                markers={markers}
                routes={[{ id: d.delivery_id, from: [d.pickup_lat, d.pickup_lng], to: [d.dropoff_lat, d.dropoff_lng] }]}
                height="260px"
              />

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" /> Allocation & Offer History
                  </h3>
                  <div className="space-y-2">
                    {data.offers.map((o) => (
                      <div key={o.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                        <div>
                          <span className="font-semibold text-slate-900">{o.rider_name} ({o.rider_id})</span>
                          <span className="text-slate-500"> • {o.offer_type}</span>
                          {o.decline_reason && <div className="text-rose-600 mt-0.5">Reason: {o.decline_reason}</div>}
                        </div>
                        <StatusBadge value={o.status} />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5" /> Immutable Audit Events
                  </h3>
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {data.auditEvents.length === 0 ? (
                      <p className="text-xs text-slate-500">All future events for this delivery appear here.</p>
                    ) : (
                      data.auditEvents.map((e) => (
                        <div key={e.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                          <div className="flex justify-between">
                            <span className="font-mono font-semibold text-slate-800">{e.action}</span>
                            <span className="text-slate-400">{e.timestamp?.slice(0, 16)}</span>
                          </div>
                          <div className="text-slate-600 mt-0.5">
                            {e.actor_name} ({e.actor_role})
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
