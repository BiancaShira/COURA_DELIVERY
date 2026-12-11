import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Sparkles,
  UserCheck,
  MapPin,
  ShieldCheck,
  CheckCircle2,
  Search,
  Crosshair,
  Route,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
} from 'lucide-react';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { StarRating } from '../../components/StarRating';
import { NairobiMap, MapMarker } from '../../components/NairobiMap';
import { apiRequest } from '../../lib/api';
import { formatKes, shortArea } from '../../lib/nairobi';

interface GeoSuggestion {
  label: string;
  region: string;
  lat: number;
  lng: number;
  source: 'directory' | 'osm';
}

interface DistanceQuote {
  distanceKm: number;
  straightLineKm: number;
  pricingMode: 'TIERED' | 'PER_KM';
  matchedTierLabel: string;
  baseAmountKes: number;
  extraDistanceKm: number;
  extraDistanceKes: number;
  weightSurchargeKes: number;
  estimatedFeeKes: number;
  finalPriceKes: number;
  breakdownText: string;
  pickupWithinEnvirons: boolean;
  pickupDistanceFromCbdKm: number;
  currency: 'KES';
}

export function BusinessRequest() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preselectedRider = searchParams.get('riderId') || '';

  const [addresses, setAddresses] = useState<any[]>([]);
  const [riders, setRiders] = useState<any[]>([]);
  const [rateCard, setRateCard] = useState<{ model: any; tiers: any[] } | null>(null);
  const [showRateCard, setShowRateCard] = useState(false);

  const [allocationMode, setAllocationMode] = useState<'Auto-allocated' | 'Business-selected'>(
    preselectedRider ? 'Business-selected' : 'Auto-allocated'
  );
  const [preferredRiderId, setPreferredRiderId] = useState(preselectedRider);

  // Free-form pickup (Nairobi & Environs) and drop-off (Deliver Anywhere!)
  const [form, setForm] = useState({
    pickupArea: 'Westlands, Nairobi',
    pickupAddress: 'Woodvale Grove, Westlands',
    pickupLat: -1.2648,
    pickupLng: 36.8047,
    dropoffArea: '',
    dropoffAddress: '',
    dropoffLat: -1.2864,
    dropoffLng: 36.8219,
    dropoffPinned: false,
    packageDescription: 'Standard Business Parcel',
    packageWeightKg: 2,
    dropoffNote: 'Main Reception / Gate Dropoff',
  });

  const [pinTarget, setPinTarget] = useState<'pickup' | 'dropoff'>('dropoff');
  const [pickupSuggestions, setPickupSuggestions] = useState<GeoSuggestion[]>([]);
  const [dropoffSuggestions, setDropoffSuggestions] = useState<GeoSuggestion[]>([]);
  const [searchingPickup, setSearchingPickup] = useState(false);
  const [searchingDropoff, setSearchingDropoff] = useState(false);

  const [quote, setQuote] = useState<DistanceQuote | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  useEffect(() => {
    apiRequest<{ business: any; addresses: any[] }>('/business/profile').then((p) => {
      setAddresses(p.addresses);
      if (p.business) {
        setForm((f) => ({
          ...f,
          pickupArea: p.business.area || f.pickupArea,
          pickupAddress: p.business.default_pickup_address || f.pickupAddress,
          pickupLat: p.business.default_lat || f.pickupLat,
          pickupLng: p.business.default_lng || f.pickupLng,
        }));
      }
    });
    apiRequest<{ riders: any[] }>('/business/rider-directory?availability=All')
      .then((d) => setRiders(d.riders))
      .catch(() => {});
    apiRequest<{ model: any; tiers: any[] }>('/deliveries/pricing-model')
      .then(setRateCard)
      .catch(() => {});
  }, []);

  // Re-calculate App-Decided Price dynamically whenever pickup, drop-off, or weight changes
  useEffect(() => {
    const timer = setTimeout(() => {
      apiRequest<DistanceQuote>('/deliveries/quote', {
        method: 'POST',
        body: {
          pickupArea: form.pickupArea,
          pickupAddress: form.pickupAddress,
          pickupLat: form.pickupLat,
          pickupLng: form.pickupLng,
          dropoffArea: form.dropoffArea || 'Nairobi CBD',
          dropoffAddress: form.dropoffAddress,
          dropoffLat: form.dropoffPinned ? form.dropoffLat : undefined,
          dropoffLng: form.dropoffPinned ? form.dropoffLng : undefined,
          weightKg: Number(form.packageWeightKg) || 1.5,
        },
      })
        .then((res: any) => {
          setQuote(res);
          if (!form.dropoffPinned && res.dropoffCoords) {
            setForm((prev) => ({
              ...prev,
              dropoffLat: res.dropoffCoords.lat,
              dropoffLng: res.dropoffCoords.lng,
            }));
          }
        })
        .catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [
    form.pickupArea,
    form.pickupAddress,
    form.pickupLat,
    form.pickupLng,
    form.dropoffArea,
    form.dropoffAddress,
    form.dropoffLat,
    form.dropoffLng,
    form.dropoffPinned,
    form.packageWeightKg,
  ]);

  const searchLocations = async (type: 'pickup' | 'dropoff', text: string) => {
    if (type === 'pickup') setSearchingPickup(true);
    else setSearchingDropoff(true);
    try {
      const scope = type === 'pickup' ? 'nairobi' : 'anywhere';
      const res = await apiRequest<{ results: GeoSuggestion[] }>(
        `/deliveries/geocode?q=${encodeURIComponent(text)}&scope=${scope}`
      );
      if (type === 'pickup') setPickupSuggestions(res.results);
      else setDropoffSuggestions(res.results);
    } finally {
      if (type === 'pickup') setSearchingPickup(false);
      else setSearchingDropoff(false);
    }
  };

  const selectSuggestion = (type: 'pickup' | 'dropoff', item: GeoSuggestion) => {
    if (type === 'pickup') {
      setForm((f) => ({
        ...f,
        pickupArea: item.label,
        pickupAddress: f.pickupAddress || item.label,
        pickupLat: item.lat,
        pickupLng: item.lng,
      }));
      setPickupSuggestions([]);
    } else {
      setForm((f) => ({
        ...f,
        dropoffArea: item.label,
        dropoffAddress: f.dropoffAddress || item.label,
        dropoffLat: item.lat,
        dropoffLng: item.lng,
        dropoffPinned: true,
      }));
      setDropoffSuggestions([]);
    }
  };

  const handleMapClick = (lat: number, lng: number) => {
    if (pinTarget === 'pickup') {
      setForm((f) => ({
        ...f,
        pickupLat: lat,
        pickupLng: lng,
        pickupArea: f.pickupArea || `Pinned Pickup (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
      }));
    } else {
      setForm((f) => ({
        ...f,
        dropoffLat: lat,
        dropoffLng: lng,
        dropoffPinned: true,
        dropoffArea: f.dropoffArea || `Pinned Destination (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        dropoffAddress: f.dropoffAddress || `Map Pin (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
      }));
    }
  };

  const useMyLiveGpsForPickup = () => {
    if (!navigator.geolocation) {
      setError('Live browser GPS is not available on this device. You can type your Nairobi location or click on the map.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 100000) / 100000;
        const lng = Math.round(pos.coords.longitude * 100000) / 100000;
        setForm((f) => ({
          ...f,
          pickupLat: lat,
          pickupLng: lng,
          pickupArea: f.pickupArea || 'Nairobi (Live GPS)',
        }));
      },
      () => {
        setError('Could not read GPS location. Please allow location permission or click on the map to pin your Nairobi spot.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    if (!form.dropoffArea.trim() || !form.dropoffAddress.trim()) {
      setError('Please enter your Drop-off destination or click on the map to pin where you are delivering to.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest('/deliveries', {
        method: 'POST',
        body: {
          pickupArea: form.pickupArea.trim(),
          pickupAddress: form.pickupAddress.trim(),
          pickupLat: form.pickupLat,
          pickupLng: form.pickupLng,
          dropoffArea: form.dropoffArea.trim(),
          dropoffAddress: form.dropoffAddress.trim(),
          dropoffLat: form.dropoffLat,
          dropoffLng: form.dropoffLng,
          packageDescription: form.packageDescription,
          packageWeightKg: Number(form.packageWeightKg),
          recipientName: form.dropoffNote || 'Business Dropoff',
          allocationMode,
          preferredRiderId: allocationMode === 'Business-selected' ? preferredRiderId : null,
        },
      });
      setResult(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const mapMarkers: MapMarker[] = [
    {
      id: 'pickup-pin',
      lat: form.pickupLat,
      lng: form.pickupLng,
      label: `Pickup: ${form.pickupArea || 'Nairobi & Environs'}`,
      sublabel: form.pickupAddress,
      kind: 'pickup',
    },
    {
      id: 'dropoff-pin',
      lat: form.dropoffLat,
      lng: form.dropoffLng,
      label: `Drop-off: ${form.dropoffArea || 'Click map or type destination'}`,
      sublabel: form.dropoffAddress || 'Deliver anywhere',
      kind: 'dropoff',
    },
  ];

  const mapRoutes = [
    {
      id: 'quote-route',
      from: [form.pickupLat, form.pickupLng] as [number, number],
      to: [form.dropoffLat, form.dropoffLng] as [number, number],
      color: '#6d28d9',
    },
  ];

  return (
    <Layout
      title="Request a Coura Delivery"
      subtitle="Pickup anywhere in Nairobi & its environs - deliver to ANY destination with instant distance-based pricing decided by the app"
    >
      <div className="max-w-5xl space-y-6">
        {result && (
          <div className="rounded-2xl border border-purple-200 bg-purple-50 p-5 space-y-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-orange-500 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-purple-950">
                  Delivery Offer Sent - {result.delivery.delivery_id} ({formatKes(result.delivery.rider_earnings)} | {result.delivery.distance_km} km)
                </div>
                <p className="text-xs text-purple-800 mt-1">{result.message}</p>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => navigate('/business/deliveries')}
                className="rounded-xl bg-gradient-to-r from-purple-700 to-orange-500 px-4 py-2 text-xs font-bold text-white"
              >
                Track Delivery Live
              </button>
              <button
                onClick={() => setResult(null)}
                className="rounded-xl border border-purple-300 bg-white px-4 py-2 text-xs font-semibold text-purple-800"
              >
                New Request
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={submit} className="space-y-6">
          {/* STEP 1: Allocation Mode */}
          <div className="rounded-2xl border border-purple-200 bg-white p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-extrabold text-purple-950">1. Choose Coura Rider Allocation</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setAllocationMode('Auto-allocated')}
                className={`text-left rounded-xl border-2 p-4 transition ${
                  allocationMode === 'Auto-allocated'
                    ? 'border-purple-600 bg-purple-50/70'
                    : 'border-slate-200 hover:border-purple-300'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-sm text-purple-950">
                  <Sparkles className="h-4 w-4 text-purple-600" /> Automatic GPS Dispatch
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Coura matches the nearest available verified rider to your Nairobi & environs pickup point immediately.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setAllocationMode('Business-selected')}
                className={`text-left rounded-xl border-2 p-4 transition ${
                  allocationMode === 'Business-selected'
                    ? 'border-orange-500 bg-orange-50/60'
                    : 'border-slate-200 hover:border-orange-300'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-sm text-purple-950">
                  <UserCheck className="h-4 w-4 text-orange-500" /> Choose Preferred Registered Rider
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Pick a 5-star rider you already trust. Selecting sends an offer - the rider accepts to confirm.
                </p>
              </button>
            </div>

            {allocationMode === 'Business-selected' && (
              <div className="pt-2 space-y-2">
                <label className="block text-xs font-semibold text-purple-900">Select Available Coura Rider (Sorted by Star Reliability)</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {riders.map((r) => {
                    const selectable = r.can_request_immediately;
                    const active = preferredRiderId === r.rider_id;
                    return (
                      <button
                        type="button"
                        key={r.rider_id}
                        disabled={!selectable}
                        onClick={() => setPreferredRiderId(r.rider_id)}
                        className={`text-left rounded-xl border-2 p-3 transition flex items-center justify-between ${
                          active
                            ? 'border-orange-500 bg-orange-50 ring-2 ring-orange-200'
                            : selectable
                              ? 'border-purple-100 hover:border-purple-400 bg-white'
                              : 'border-slate-200 bg-slate-50 opacity-55 cursor-not-allowed'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-bold text-purple-950">
                            {r.name} <span className="font-mono text-slate-400">{r.rider_id}</span>
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            <StarRating rating={r.rating} size="xs" />
                            <span className="text-[11px] text-slate-500">• {shortArea(r.service_area)}</span>
                          </div>
                        </div>
                        <StatusBadge value={r.availability} />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* STEP 2: Free-Form Pickup (Nairobi & Environs) -> Drop-off (Deliver Anywhere) + Interactive Map */}
          <div className="rounded-2xl border border-purple-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-purple-950 flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-orange-500" /> 2. Pickup (Nairobi & Environs) & Drop-off (Anywhere)
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Type ANY location name and click Search, or click directly on the map to pin exact pickup and drop-off points.
                </p>
              </div>
              {addresses.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {addresses.map((a) => (
                    <button
                      type="button"
                      key={a.id}
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          pickupArea: a.area,
                          pickupAddress: a.address,
                          pickupLat: a.lat || f.pickupLat,
                          pickupLng: a.lng || f.pickupLng,
                        }))
                      }
                      className="rounded-full border border-purple-200 bg-purple-50 px-2.5 py-1 text-[11px] font-semibold text-purple-800 hover:bg-orange-50 hover:border-orange-300"
                    >
                      Use Saved: {a.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* PICKUP BOX (Nairobi Only - State Exact Spot in Town) */}
              <div className="rounded-xl border border-orange-200 bg-orange-50/30 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-extrabold text-orange-900">A. Business Pickup (City: Nairobi)</span>
                    <div className="text-[10px] text-orange-700">State exact location in Nairobi - riders dispatch from Nairobi</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={useMyLiveGpsForPickup}
                      className="inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-white px-2 py-1 text-[10px] font-bold text-orange-700 hover:bg-orange-50"
                      title="Detect exact GPS coordinates"
                    >
                      Use GPS
                    </button>
                    <button
                      type="button"
                      onClick={() => setPinTarget('pickup')}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold border transition ${
                        pinTarget === 'pickup'
                          ? 'bg-orange-500 text-white border-orange-500'
                          : 'bg-white text-orange-700 border-orange-200 hover:bg-orange-50'
                      }`}
                    >
                      <Crosshair className="h-3 w-3" /> {pinTarget === 'pickup' ? 'Pinning Pickup' : 'Pin on Map'}
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Pickup Area / Estate (Any place in Nairobi or Environs) *
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      required
                      value={form.pickupArea}
                      onChange={(e) => setForm({ ...form, pickupArea: e.target.value })}
                      placeholder="e.g. Westlands, Ruaka, Kilimani, Syokimau, Kitengela..."
                      className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                    />
                    <button
                      type="button"
                      onClick={() => searchLocations('pickup', form.pickupArea)}
                      disabled={searchingPickup}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
                    >
                      <Search className="h-3.5 w-3.5" /> {searchingPickup ? '...' : 'Locate'}
                    </button>
                  </div>
                  {pickupSuggestions.length > 0 && (
                    <div className="mt-1.5 max-h-40 overflow-y-auto rounded-xl border border-orange-200 bg-white shadow-md divide-y divide-slate-100">
                      {pickupSuggestions.map((s, idx) => (
                        <button
                          type="button"
                          key={idx}
                          onClick={() => selectSuggestion('pickup', s)}
                          className="w-full px-3 py-2 text-left hover:bg-orange-50 flex items-center justify-between gap-2"
                        >
                          <span className="text-xs font-semibold text-slate-800">{s.label}</span>
                          <span className="text-[10px] font-bold text-orange-600 shrink-0">{s.region}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Pickup Building, Shop / Floor & Street *
                  </label>
                  <input
                    required
                    value={form.pickupAddress}
                    onChange={(e) => setForm({ ...form, pickupAddress: e.target.value })}
                    placeholder="e.g. Adlife Plaza 2nd Floor, Ring Rd Kilimani"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>

                {quote && !quote.pickupWithinEnvirons && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900 flex items-start gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Pickup pin is {quote.pickupDistanceFromCbdKm} km from Nairobi CBD (outside Nairobi & Environs). Please move Pickup inside Nairobi & its environs.
                    </span>
                  </div>
                )}
              </div>

              {/* DROPOFF BOX (Deliver Anywhere!) */}
              <div className="rounded-xl border border-purple-200 bg-purple-50/30 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-purple-950">B. Drop-off Destination (Deliver Anywhere)</span>
                  <button
                    type="button"
                    onClick={() => setPinTarget('dropoff')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold border transition ${
                      pinTarget === 'dropoff'
                        ? 'bg-purple-700 text-white border-purple-700'
                        : 'bg-white text-purple-700 border-purple-200 hover:bg-purple-50'
                    }`}
                  >
                    <Crosshair className="h-3 w-3" /> {pinTarget === 'dropoff' ? 'Pinning Drop-off on Map' : 'Pin on Map'}
                  </button>
                </div>

                <div className="relative">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Destination Area, Estate or Town (Anywhere - No Fixed List!) *
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      required
                      value={form.dropoffArea}
                      onChange={(e) => setForm({ ...form, dropoffArea: e.target.value, dropoffPinned: false })}
                      placeholder="Type ANY place: Rongai, Syokimau, Ruiru, Thika, Nakuru, Mombasa..."
                      className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                    />
                    <button
                      type="button"
                      onClick={() => searchLocations('dropoff', form.dropoffArea)}
                      disabled={searchingDropoff}
                      className="inline-flex items-center gap-1 rounded-xl bg-purple-700 px-3 py-2 text-xs font-bold text-white hover:bg-purple-800"
                    >
                      <Search className="h-3.5 w-3.5" /> {searchingDropoff ? '...' : 'Locate'}
                    </button>
                  </div>
                  {dropoffSuggestions.length > 0 && (
                    <div className="mt-1.5 max-h-40 overflow-y-auto rounded-xl border border-purple-200 bg-white shadow-md divide-y divide-slate-100">
                      {dropoffSuggestions.map((s, idx) => (
                        <button
                          type="button"
                          key={idx}
                          onClick={() => selectSuggestion('dropoff', s)}
                          className="w-full px-3 py-2 text-left hover:bg-purple-50 flex items-center justify-between gap-2"
                        >
                          <span className="text-xs font-semibold text-slate-800">{s.label}</span>
                          <span className="text-[10px] font-bold text-purple-700 shrink-0">{s.region}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Exact Drop-off Building, House, Gate or Landmark *
                  </label>
                  <input
                    required
                    value={form.dropoffAddress}
                    onChange={(e) => setForm({ ...form, dropoffAddress: e.target.value })}
                    placeholder="e.g. Gate 14, Maasai Lodge Rd or Nakuru Westside Mall"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Interactive Click-to-Pin Route Map */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Route className="h-3.5 w-3.5 text-purple-600" /> Live Distance Route Map (Click anywhere on map to move{' '}
                  <span className={pinTarget === 'pickup' ? 'text-orange-600' : 'text-purple-700'}>
                    {pinTarget === 'pickup' ? 'Pickup Pin (P)' : 'Drop-off Pin (D)'}
                  </span>
                  )
                </span>
                <span className="text-[11px] font-mono text-slate-500">
                  P: {form.pickupLat.toFixed(4)}, {form.pickupLng.toFixed(4)} | D: {form.dropoffLat.toFixed(4)}, {form.dropoffLng.toFixed(4)}
                </span>
              </div>
              <NairobiMap
                markers={mapMarkers}
                routes={mapRoutes}
                height="290px"
                onMapClick={handleMapClick}
                clickHint={
                  pinTarget === 'pickup'
                    ? 'Click map to set PICKUP pin (Nairobi & Environs)'
                    : 'Click map to set DROP-OFF pin (Anywhere)'
                }
              />
            </div>

            {/* Parcel Details */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-purple-100">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Package Description *</label>
                <input
                  required
                  value={form.packageDescription}
                  onChange={(e) => setForm({ ...form, packageDescription: e.target.value })}
                  className="w-full rounded-xl border border-purple-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Approx. Weight (kg) *</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="100"
                  required
                  value={form.packageWeightKg}
                  onChange={(e) => setForm({ ...form, packageWeightKg: Number(e.target.value) })}
                  className="w-full rounded-xl border border-purple-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Drop-off Note / Reference</label>
                <input
                  value={form.dropoffNote}
                  onChange={(e) => setForm({ ...form, dropoffNote: e.target.value })}
                  placeholder="e.g. Gate B / Office 4F"
                  className="w-full rounded-xl border border-purple-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          {/* STEP 3: App-Decided Price Breakdown + Transparent Distance Rate Card */}
          <div className="rounded-2xl bg-gradient-to-r from-[#2e1065] via-[#4c1d95] to-[#5b21b6] text-white p-5 space-y-4 shadow-md">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold text-orange-300">
                  <ShieldCheck className="h-3 w-3" /> PRICE DECIDED AUTOMATICALLY BY COURA APP
                </div>
                <div className="text-3xl font-black text-orange-400">
                  {quote ? formatKes(quote.finalPriceKes) : 'Calculating...'}
                </div>
                <div className="text-xs text-purple-100">
                  {quote
                    ? `Calculated Road Distance: ${quote.distanceKm} km | ${quote.matchedTierLabel}${
                        quote.weightSurchargeKes > 0 ? ` | +${formatKes(quote.weightSurchargeKes)} heavy parcel` : ''
                      }`
                    : 'Pin or enter locations to calculate distance price'}
                </div>
              </div>

              <div className="flex flex-col sm:items-end gap-2">
                <button
                  type="submit"
                  disabled={
                    submitting ||
                    (allocationMode === 'Business-selected' && !preferredRiderId) ||
                    Boolean(quote && !quote.pickupWithinEnvirons)
                  }
                  className="rounded-xl bg-gradient-to-r from-orange-500 to-orange-600 px-6 py-3 text-sm font-extrabold text-white hover:from-orange-400 hover:to-orange-500 disabled:opacity-50 transition shadow-lg"
                >
                  {submitting
                    ? 'Dispatching Offer...'
                    : allocationMode === 'Auto-allocated'
                      ? 'Confirm & Dispatch via Coura GPS'
                      : 'Confirm & Send Offer to Selected Rider'}
                </button>
                {rateCard && (
                  <button
                    type="button"
                    onClick={() => setShowRateCard((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-purple-200 hover:text-white"
                  >
                    {showRateCard ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    {showRateCard ? 'Hide Coura Distance Rate Card' : 'View Coura Distance Rate Card'}
                  </button>
                )}
              </div>
            </div>

            {showRateCard && rateCard && (
              <div className="rounded-xl bg-white/10 border border-white/15 p-3.5 text-xs space-y-2">
                <div className="font-bold text-orange-300">
                  Active Coura Pricing Mode:{' '}
                  {rateCard.model.pricing_mode === 'TIERED'
                    ? 'Distance Brackets + Per-KM Beyond Max Bracket'
                    : `Base ${formatKes(rateCard.model.base_fee_kes)} (incl. ${rateCard.model.included_km} km) + ${formatKes(rateCard.model.per_km_rate_kes)}/km`}
                </div>
                {rateCard.model.pricing_mode === 'TIERED' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {rateCard.tiers.map((t: any) => (
                      <div key={t.id} className="rounded-lg bg-white/10 px-2.5 py-1.5 flex items-center justify-between">
                        <span className="text-purple-100">{t.min_km} - {t.max_km} km</span>
                        <span className="font-extrabold text-white">{formatKes(t.price_kes)}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="text-[11px] text-purple-200">
                  Deliveries beyond top bracket: +{formatKes(rateCard.model.beyond_max_tier_per_km_kes)}/km • Free weight up to{' '}
                  {rateCard.model.weight_free_limit_kg} kg (then +{formatKes(rateCard.model.extra_kg_rate_kes)}/kg).
                </div>
              </div>
            )}
          </div>
        </form>
      </div>
    </Layout>
  );
}
