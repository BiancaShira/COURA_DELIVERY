import React, { useEffect, useState, useCallback } from 'react';
import { RefreshCw, UserCheck, MessageSquare, Eye, XCircle } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { NairobiMap, MapMarker, MapRoute } from '../../components/NairobiMap';
import { StatusBadge } from '../../components/StatusBadge';
import { DeliveryDetailModal } from '../../components/DeliveryDetailModal';
import { MaskedChatDrawer } from '../../components/MaskedChatDrawer';
import { apiRequest } from '../../lib/api';
import { getSocket } from '../../lib/socket';
import { Delivery } from '../../types';
import { formatKes, shortArea } from '../../lib/nairobi';

export function AdminDispatchMap() {
  const [riders, setRiders] = useState<any[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [selectedDelivery, setSelectedDelivery] = useState<string | null>(null);
  const [chatDelivery, setChatDelivery] = useState<string | null>(null);
  const [assignTarget, setAssignTarget] = useState<Delivery | null>(null);
  const [chosenRider, setChosenRider] = useState('');
  const [assignReason, setAssignReason] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [reg, del] = await Promise.all([
      apiRequest<{ riders: any[] }>('/admin/registry'),
      apiRequest<{ deliveries: Delivery[] }>('/deliveries'),
    ]);
    setRiders(reg.riders.filter((r) => r.status === 'Approved'));
    setDeliveries(del.deliveries);
  }, []);

  useEffect(() => {
    load();
    const s = getSocket();
    if (!s) return;
    const onLoc = (ev: { riderId: string; lat: number; lng: number }) => {
      setRiders((prev) => prev.map((r) => (r.rider_id === ev.riderId ? { ...r, lat: ev.lat, lng: ev.lng } : r)));
    };
    s.on('rider:location', onLoc);
    s.on('rider:availability', load);
    s.on('delivery:updated', load);
    return () => {
      s.off('rider:location', onLoc);
      s.off('rider:availability', load);
      s.off('delivery:updated', load);
    };
  }, [load]);

  const activeDeliveries = deliveries.filter((d) =>
    ['Awaiting Rider Approval', 'Pending Offer', 'Offer Declined', 'Order Assigned', 'Order Picked', 'In Transit', 'Assigned', 'In transit'].includes(d.status)
  );

  const markers: MapMarker[] = [];
  const routes: MapRoute[] = [];

  for (const r of riders) {
    markers.push({
      id: r.rider_id,
      lat: r.lat,
      lng: r.lng,
      label: `${r.name} (${r.rider_id})`,
      sublabel: `${r.availability} • ${r.service_area} • ${r.vehicle_type} ${r.vehicle_plate}`,
      kind: r.availability === 'Available' ? 'rider-available' : r.availability === 'Busy' ? 'rider-busy' : 'rider-offline',
    });
  }

  for (const d of activeDeliveries) {
    markers.push({
      id: `${d.delivery_id}-p`,
      lat: d.pickup_lat,
      lng: d.pickup_lng,
      label: `${d.delivery_id} Pickup (${d.business_name})`,
      sublabel: d.pickup_address,
      kind: 'pickup',
    });
    markers.push({
      id: `${d.delivery_id}-d`,
      lat: d.dropoff_lat,
      lng: d.dropoff_lng,
      label: `${d.delivery_id} Dropoff (${d.recipient_name})`,
      sublabel: d.dropoff_address,
      kind: 'dropoff',
    });
    routes.push({
      id: d.delivery_id,
      from: [d.pickup_lat, d.pickup_lng],
      to: [d.dropoff_lat, d.dropoff_lng],
      color: d.status === 'In transit' ? '#2563eb' : '#f59e0b',
    });
  }

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTarget || !chosenRider) return;
    setFeedback(null);
    try {
      await apiRequest(`/deliveries/${assignTarget.delivery_id}/assign`, {
        method: 'POST',
        body: { riderId: chosenRider, reason: assignReason || 'Admin dispatch control' },
      });
      setFeedback(`Assigned ${assignTarget.delivery_id} to ${chosenRider} successfully.`);
      setAssignTarget(null);
      setChosenRider('');
      setAssignReason('');
      load();
    } catch (err: any) {
      setFeedback(err.message);
    }
  };

  const handleCancel = async (id: string) => {
    await apiRequest(`/deliveries/${id}/cancel`, { method: 'POST', body: { reason: 'Cancelled by HQ Dispatch' } });
    load();
  };

  return (
    <Layout title="Live Dispatch & Nairobi GPS Map" subtitle="Real-time rider positions, active routes, and manual assignment/reassignment">
      <div className="space-y-6">
        {feedback && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
            {feedback}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Nairobi Live Operations Map ({riders.length} Approved Riders • {activeDeliveries.length} Active Jobs)</h2>
              <button onClick={load} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <RefreshCw className="h-3.5 w-3.5" /> Refresh GPS
              </button>
            </div>
            <NairobiMap markers={markers} routes={routes} height="430px" />
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col">
            <h3 className="text-sm font-bold text-slate-900 mb-3">Approved Rider Fleet Status</h3>
            <div className="space-y-2.5 overflow-y-auto max-h-[390px] pr-1">
              {riders.map((r) => (
                <div key={r.rider_id} className="rounded-xl border border-slate-200 p-3 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      {r.name} <span className="font-mono text-slate-400">{r.rider_id}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {shortArea(r.service_area)} • {r.vehicle_type} ({r.vehicle_plate})
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                      GPS: {Number(r.lat).toFixed(4)}, {Number(r.lng).toFixed(4)}
                    </div>
                  </div>
                  <StatusBadge value={r.availability} />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Active Deliveries Dispatch Control Table */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Active & Pending Dispatch Queue ({activeDeliveries.length})</h2>
              <p className="text-xs text-slate-500">Reassign riders, inspect live progress, or intervene via masked messaging</p>
            </div>
          </div>

          {activeDeliveries.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">All deliveries are currently completed or closed.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 font-semibold">Delivery</th>
                    <th className="py-2.5 font-semibold">Business & Route</th>
                    <th className="py-2.5 font-semibold">Assigned Rider</th>
                    <th className="py-2.5 font-semibold">Mode / Status</th>
                    <th className="py-2.5 font-semibold text-right">Fee</th>
                    <th className="py-2.5 font-semibold text-right">Dispatch Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeDeliveries.map((d) => (
                    <tr key={d.delivery_id} className="hover:bg-slate-50">
                      <td className="py-3 font-mono font-bold text-slate-900">
                        {d.delivery_id}
                        <div className="font-sans text-[11px] font-normal text-slate-500">{d.delivery_date}</div>
                      </td>
                      <td className="py-3">
                        <div className="font-semibold text-slate-900">{d.business_name}</div>
                        <div className="text-slate-500">{shortArea(d.pickup_area)} → {shortArea(d.dropoff_area)}</div>
                      </td>
                      <td className="py-3">
                        {d.rider_id ? (
                          <span className="font-semibold text-slate-800">{d.rider_name} ({d.rider_id})</span>
                        ) : (
                          <span className="text-amber-700 italic">Awaiting acceptance</span>
                        )}
                      </td>
                      <td className="py-3 space-x-1.5">
                        <StatusBadge value={d.allocation_mode} />
                        <StatusBadge value={d.status} />
                      </td>
                      <td className="py-3 text-right font-semibold">{formatKes(d.rider_earnings)}</td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => { setAssignTarget(d); setChosenRider(d.rider_id || ''); }}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                          >
                            <UserCheck className="h-3.5 w-3.5" /> Assign
                          </button>
                          <button
                            onClick={() => setChatDelivery(d.delivery_id)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            title="Masked Chat"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => setSelectedDelivery(d.delivery_id)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            title="Inspect"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => handleCancel(d.delivery_id)}
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                            title="Cancel Delivery"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Manual Assignment Modal */}
      {assignTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleAssign} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Manual Admin Assignment - {assignTarget.delivery_id}
            </h3>
            <p className="text-xs text-slate-500">
              Route: {assignTarget.pickup_area} → {assignTarget.dropoff_area}. Assignment is immediately logged to the audit trail.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Select Approved Rider</label>
              <select
                required
                value={chosenRider}
                onChange={(e) => setChosenRider(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">-- Choose rider --</option>
                {riders.map((r) => (
                  <option key={r.rider_id} value={r.rider_id}>
                    {r.name} ({r.rider_id}) - {shortArea(r.service_area)} [{r.availability}]
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Dispatch Reason</label>
              <input
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
                placeholder="e.g. Closest rider / vehicle capacity / fallback"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAssignTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700">
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700">
                Confirm Assignment
              </button>
            </div>
          </form>
        </div>
      )}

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
