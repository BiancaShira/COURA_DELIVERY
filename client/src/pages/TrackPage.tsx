import React, { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { Package, CheckCircle2, Truck, MapPin, ShieldCheck, ArrowLeft, Search } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { StatusBadge } from '../components/StatusBadge';
import { NairobiMap, MapMarker } from '../components/NairobiMap';

export function TrackPage() {
  const { deliveryId } = useParams<{ deliveryId: string }>();
  const navigate = useNavigate();
  const [query, setQuery] = useState(deliveryId || 'DEL-0015');
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!deliveryId) return;
    setLoading(true);
    setError(null);
    apiRequest(`/public/track/${deliveryId}`)
      .then((res) => setData(res.tracking))
      .catch((err) => {
        setData(null);
        setError(err.message);
      })
      .finally(() => setLoading(false));
  }, [deliveryId]);

  const markers: MapMarker[] = [];
  if (data) {
    markers.push({ id: 'p', lat: data.pickupCoords.lat, lng: data.pickupCoords.lng, label: `Pickup: ${data.pickupArea}`, kind: 'pickup' });
    markers.push({ id: 'd', lat: data.dropoffCoords.lat, lng: data.dropoffCoords.lng, label: `Dropoff: ${data.dropoffArea}`, sublabel: data.dropoffAddress, kind: 'dropoff' });
    if (data.riderCoords) {
      markers.push({ id: 'r', lat: data.riderCoords.lat, lng: data.riderCoords.lng, label: `Courier: ${data.riderName}`, sublabel: `${data.vehicleType || ''} ${data.vehiclePlate || ''}`, kind: 'rider-busy' });
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/login" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
            <ArrowLeft className="h-4 w-4" /> Back to Platform Login
          </Link>
          <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
            Nairobi Recipient Tracking
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim()) navigate(`/track/${query.trim().toUpperCase()}`);
          }}
          className="flex gap-2 bg-white p-3 rounded-xl border border-slate-200 shadow-sm"
        >
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Enter Delivery ID (e.g. DEL-0015, DEL-0001)"
            className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
          />
          <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800">
            <Search className="h-4 w-4" /> Track
          </button>
        </form>

        {loading && <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">Fetching live delivery status...</div>}
        {error && <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-sm text-rose-700">{error}</div>}

        {data && !loading && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="bg-slate-900 text-white p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs text-slate-400">Tracking Number</div>
                <h1 className="text-2xl font-extrabold tracking-tight">{data.deliveryId}</h1>
                <p className="text-xs text-slate-300 mt-1">Sent by <strong>{data.senderBusiness}</strong> • {data.packageDescription}</p>
              </div>
              <div className="text-right">
                <StatusBadge value={data.status} />
                <div className="mt-2 rounded-lg bg-emerald-500/20 border border-emerald-400/30 px-3 py-1.5 text-xs">
                  Your Handover PIN: <strong className="font-mono text-base text-emerald-300 ml-1">{data.podPin}</strong>
                </div>
              </div>
            </div>

            <div className="p-6 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                  <div className="text-xs text-slate-500 flex items-center gap-1"><MapPin className="h-3.5 w-3.5 text-amber-500" /> Pickup</div>
                  <div className="mt-1 font-semibold text-slate-900 text-sm">{data.pickupArea}</div>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                  <div className="text-xs text-slate-500 flex items-center gap-1"><Package className="h-3.5 w-3.5 text-rose-500" /> Destination</div>
                  <div className="mt-1 font-semibold text-slate-900 text-sm">{data.dropoffArea}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{data.dropoffAddress}</div>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                  <div className="text-xs text-slate-500 flex items-center gap-1"><Truck className="h-3.5 w-3.5 text-blue-600" /> Assigned Courier</div>
                  <div className="mt-1 font-semibold text-slate-900 text-sm">{data.riderName}</div>
                  {data.vehiclePlate && <div className="text-xs text-slate-500 mt-0.5">{data.vehicleType} • {data.vehiclePlate}</div>}
                </div>
              </div>

              {data.status === 'Completed' && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-3">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="text-sm text-emerald-900">
                    <strong>Delivered!</strong> Signed by {data.podSignedBy} at {data.deliveredAt}. ({data.podNotes})
                  </div>
                </div>
              )}

              <NairobiMap
                markers={markers}
                routes={[{ id: data.deliveryId, from: [data.pickupCoords.lat, data.pickupCoords.lng], to: [data.dropoffCoords.lat, data.dropoffCoords.lng] }]}
                height="300px"
              />

              <div className="flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Privacy Protected: Personal phone numbers are masked; share your 4-digit Handover PIN only when receiving the parcel.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
