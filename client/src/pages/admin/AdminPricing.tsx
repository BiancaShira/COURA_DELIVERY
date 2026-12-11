import React, { useEffect, useState } from 'react';
import {
  Calculator,
  Plus,
  Trash2,
  Save,
  MapPin,
  Route,
  CheckCircle2,
  Sliders,
  ShieldCheck,
  Navigation,
} from 'lucide-react';
import { Layout } from '../../components/Layout';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { formatKes, formatPct } from '../../lib/nairobi';

interface PricingTier {
  id?: number;
  label: string;
  min_km: number;
  max_km: number;
  price_kes: number;
}

interface PricingModel {
  pricing_mode: 'TIERED' | 'PER_KM';
  base_fee_kes: number;
  included_km: number;
  per_km_rate_kes: number;
  beyond_max_tier_per_km_kes: number;
  minimum_fee_kes: number;
  rounding_step_kes: number;
  weight_free_limit_kg: number;
  extra_kg_rate_kes: number;
  road_distance_factor: number;
  pickup_boundary_label: string;
  pickup_max_radius_km: number;
  dropoff_coverage_label: string;
  updated_at?: string;
  updated_by?: string;
}

export function AdminPricing() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const [model, setModel] = useState<PricingModel | null>(null);
  const [tiers, setTiers] = useState<PricingTier[]>([]);
  const [commissionRate, setCommissionRate] = useState(0.15);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Interactive simulator state
  const [simDistanceKm, setSimDistanceKm] = useState(8.5);
  const [simWeightKg, setSimWeightKg] = useState(2);

  const loadModel = async () => {
    const res = await apiRequest<{
      model: PricingModel;
      tiers: PricingTier[];
      defaultCommissionRate: number;
    }>('/admin/pricing-model');
    setModel(res.model);
    setTiers(res.tiers);
    setCommissionRate(res.defaultCommissionRate ?? 0.15);
  };

  useEffect(() => {
    loadModel();
  }, []);

  // Client-side instant preview matching server formula exactly
  const computeLocalPreview = (distanceKm: number, weightKg: number) => {
    if (!model) return null;
    let matchedLabel = '';
    let baseAmount = 0;
    let extraKm = 0;
    let extraDistKes = 0;

    if (model.pricing_mode === 'TIERED' && tiers.length > 0) {
      const sorted = [...tiers].sort((a, b) => a.min_km - b.min_km);
      const found = sorted.find((t) => distanceKm >= t.min_km && distanceKm <= t.max_km);
      if (found) {
        matchedLabel = found.label;
        baseAmount = found.price_kes;
      } else if (distanceKm < sorted[0].min_km) {
        matchedLabel = sorted[0].label;
        baseAmount = sorted[0].price_kes;
      } else {
        const top = sorted[sorted.length - 1];
        extraKm = Math.round((distanceKm - top.max_km) * 10) / 10;
        extraDistKes = Math.round(extraKm * model.beyond_max_tier_per_km_kes);
        matchedLabel = `${top.label} + ${extraKm} km long-distance`;
        baseAmount = top.price_kes;
      }
    } else {
      matchedLabel = `Base + Per-KM (${model.included_km} km included)`;
      baseAmount = model.base_fee_kes;
      extraKm = Math.max(0, Math.round((distanceKm - model.included_km) * 10) / 10);
      extraDistKes = Math.round(extraKm * model.per_km_rate_kes);
    }

    const weightSurcharge =
      weightKg > model.weight_free_limit_kg
        ? Math.round((weightKg - model.weight_free_limit_kg) * model.extra_kg_rate_kes)
        : 0;

    const step = Math.max(1, Number(model.rounding_step_kes) || 10);
    const raw = baseAmount + extraDistKes + weightSurcharge;
    const finalPrice = Math.max(model.minimum_fee_kes, Math.round(raw / step) * step);
    const companyCommission = Math.round(finalPrice * commissionRate * 100) / 100;
    const riderNet = Math.round((finalPrice - companyCommission) * 100) / 100;

    return {
      matchedLabel,
      baseAmount,
      extraKm,
      extraDistKes,
      weightSurcharge,
      finalPrice,
      companyCommission,
      riderNet,
    };
  };

  const addTier = () => {
    const lastMax = tiers.length > 0 ? Math.max(...tiers.map((t) => Number(t.max_km))) : 0;
    const nextMax = lastMax + 10;
    const lastPrice = tiers.length > 0 ? Math.max(...tiers.map((t) => Number(t.price_kes))) : 150;
    setTiers([
      ...tiers,
      {
        label: `Zone Band (${lastMax} - ${nextMax} km)`,
        min_km: lastMax,
        max_km: nextMax,
        price_kes: lastPrice + 200,
      },
    ]);
  };

  const updateTier = (idx: number, patch: Partial<PricingTier>) => {
    setTiers((prev) => prev.map((t, i) => (i === idx ? { ...t, ...patch } : t)));
  };

  const removeTier = (idx: number) => {
    if (tiers.length <= 1) return;
    setTiers((prev) => prev.filter((_, i) => i !== idx));
  };

  const saveModel = async () => {
    if (!model) return;
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const res = await apiRequest<{ model: PricingModel; tiers: PricingTier[]; message: string }>(
        '/admin/pricing-model',
        {
          method: 'PUT',
          body: {
            pricing_mode: model.pricing_mode,
            base_fee_kes: Number(model.base_fee_kes),
            included_km: Number(model.included_km),
            per_km_rate_kes: Number(model.per_km_rate_kes),
            beyond_max_tier_per_km_kes: Number(model.beyond_max_tier_per_km_kes),
            minimum_fee_kes: Number(model.minimum_fee_kes),
            rounding_step_kes: Number(model.rounding_step_kes),
            weight_free_limit_kg: Number(model.weight_free_limit_kg),
            extra_kg_rate_kes: Number(model.extra_kg_rate_kes),
            road_distance_factor: Number(model.road_distance_factor),
            pickup_boundary_label: model.pickup_boundary_label,
            pickup_max_radius_km: Number(model.pickup_max_radius_km),
            dropoff_coverage_label: model.dropoff_coverage_label,
            tiers: tiers.map((t) => ({
              label: t.label.trim() || `${t.min_km} - ${t.max_km} km`,
              min_km: Number(t.min_km),
              max_km: Number(t.max_km),
              price_kes: Number(t.price_kes),
            })),
          },
        }
      );
      setModel(res.model);
      setTiers(res.tiers);
      setNotice(res.message || 'Distance pricing model saved and published live to the app!');
    } catch (err: any) {
      setError(err.message || 'Failed to save distance pricing model');
    } finally {
      setSaving(false);
    }
  };

  if (!model) {
    return (
      <Layout
        title="Distance Pricing Model"
        subtitle="Set distance-based delivery rates decided automatically by the Coura app"
      >
        <div className="py-16 text-center text-sm text-slate-500">Loading distance pricing model...</div>
      </Layout>
    );
  }

  const simPreview = computeLocalPreview(simDistanceKm, simWeightKg);
  const sampleRoutes = [
    { name: 'Westlands -> CBD', km: 4.5 },
    { name: 'Kilimani -> Ruaka (Environs)', km: 14 },
    { name: 'CBD -> Kitengela (Environs)', km: 32 },
    { name: 'Westlands -> Thika', km: 48 },
    { name: 'Nairobi -> Nakuru (Nationwide)', km: 160 },
  ];

  return (
    <Layout
      title="Distance Pricing Model (App-Decided Rates)"
      subtitle="Pickup from Nairobi & Environs to Deliver Anywhere - Admin controls every km bracket and rate used by the app"
    >
      <div className="space-y-6">
        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" /> {notice}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}

        {/* Coverage Policy Banner */}
        <div className="rounded-2xl border border-purple-200 bg-white p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <Navigation className="h-4 w-4 text-orange-500" /> Coverage & Automatic Pricing Rule
            </div>
            <p className="text-xs text-slate-600">
              All business pickups originate within <strong>{model.pickup_boundary_label}</strong> (up to{' '}
              <strong>{model.pickup_max_radius_km} km</strong> from Nairobi CBD). Businesses can{' '}
              <strong>deliver anywhere</strong> - the app calculates road distance automatically and decides the exact price from this model.
            </p>
          </div>
          {isAdmin ? (
            <button
              onClick={saveModel}
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-700 to-orange-500 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
            >
              <Save className="h-4 w-4" /> {saving ? 'Publishing Rates...' : 'Save & Publish Live Rates'}
            </button>
          ) : (
            <span className="rounded-xl border border-purple-200 bg-purple-50 px-3 py-1.5 text-[11px] font-bold text-purple-800">
              View & Simulate Mode (Bianca Admin edits live rates)
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* LEFT 2 COLUMNS: Pricing Mode, Tiers & Formula Controls */}
          <div className="lg:col-span-2 space-y-6">
            {/* Pricing Mode Switcher */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Sliders className="h-4 w-4 text-purple-600" /> 1. Choose Pricing Calculation Mode
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => setModel({ ...model, pricing_mode: 'PER_KM' })}
                  className={`text-left rounded-xl border-2 p-4 transition ${
                    model.pricing_mode === 'PER_KM'
                      ? 'border-orange-500 bg-orange-50/70'
                      : 'border-slate-200 hover:border-orange-300 bg-white'
                  }`}
                >
                  <div className="text-xs font-extrabold text-slate-900">GPS Price Per KM Formula (Recommended)</div>
                  <p className="text-[11px] text-slate-600 mt-1">
                    App calculates exact GPS distance from Nairobi pickup to destination and charges Base Fare + your exact KES per km automatically.
                  </p>
                </button>
                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => setModel({ ...model, pricing_mode: 'TIERED' })}
                  className={`text-left rounded-xl border-2 p-4 transition ${
                    model.pricing_mode === 'TIERED'
                      ? 'border-purple-600 bg-purple-50/70'
                      : 'border-slate-200 hover:border-purple-300 bg-white'
                  }`}
                >
                  <div className="text-xs font-extrabold text-slate-900">Distance Tiers + Extra KM Beyond Max</div>
                  <p className="text-[11px] text-slate-600 mt-1">
                    Set fixed price brackets (e.g. 0-3 km, 3-7 km, 7-12 km, 12-20 km, 20-35 km). Deliveries beyond top bracket add per-km automatically.
                  </p>
                </button>
              </div>
            </div>

            {/* Editable Distance Tiers Table */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                    <Route className="h-4 w-4 text-orange-500" /> 2. Distance Price Brackets (Tiers)
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {model.pricing_mode === 'TIERED'
                      ? 'ACTIVE MODE: App matches route road distance to these exact brackets.'
                      : 'Saved for Tiered Mode (switch to Distance Tiers above to activate).'}
                  </p>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={addTier}
                    className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-bold text-purple-800 hover:bg-purple-100"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Distance Tier
                  </button>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-2 pr-3">Tier Label</th>
                      <th className="py-2 px-2 w-24">Min KM</th>
                      <th className="py-2 px-2 w-24">Max KM</th>
                      <th className="py-2 px-2 w-32">Price (KES)</th>
                      {isAdmin && <th className="py-2 pl-2 w-12 text-right">Remove</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tiers.map((tier, idx) => (
                      <tr key={idx}>
                        <td className="py-2 pr-3">
                          <input
                            disabled={!isAdmin}
                            value={tier.label}
                            onChange={(e) => updateTier(idx, { label: e.target.value })}
                            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-800 disabled:bg-slate-50"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            disabled={!isAdmin}
                            value={tier.min_km}
                            onChange={(e) => updateTier(idx, { min_km: Number(e.target.value) })}
                            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-bold disabled:bg-slate-50"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="number"
                            step="0.5"
                            min="0.5"
                            disabled={!isAdmin}
                            value={tier.max_km}
                            onChange={(e) => updateTier(idx, { max_km: Number(e.target.value) })}
                            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-bold disabled:bg-slate-50"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="number"
                            step="10"
                            min="50"
                            disabled={!isAdmin}
                            value={tier.price_kes}
                            onChange={(e) => updateTier(idx, { price_kes: Number(e.target.value) })}
                            className="w-full rounded-lg border border-purple-200 bg-purple-50/40 px-2.5 py-1.5 text-xs font-extrabold text-purple-900 disabled:bg-slate-50"
                          />
                        </td>
                        {isAdmin && (
                          <td className="py-2 pl-2 text-right">
                            <button
                              type="button"
                              onClick={() => removeTier(idx)}
                              disabled={tiers.length <= 1}
                              className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 disabled:opacity-30"
                              title="Remove tier"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-xl bg-orange-50/70 border border-orange-200 p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-orange-950">
                  <strong>Beyond Highest Tier (Deliver Anywhere Nationwide):</strong> Every extra km beyond{' '}
                  <strong>{Math.max(...tiers.map((t) => Number(t.max_km || 0)))} km</strong> charges:
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700">KES</span>
                  <input
                    type="number"
                    min="5"
                    step="5"
                    disabled={!isAdmin}
                    value={model.beyond_max_tier_per_km_kes}
                    onChange={(e) => setModel({ ...model, beyond_max_tier_per_km_kes: Number(e.target.value) })}
                    className="w-24 rounded-lg border border-orange-300 bg-white px-2.5 py-1.5 text-xs font-extrabold text-orange-700"
                  />
                  <span className="text-xs text-slate-600">/ extra km</span>
                </div>
              </div>
            </div>

            {/* Formula, Weight & Boundary Controls */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <MapPin className="h-4 w-4 text-purple-600" /> 3. Per-KM Formula, Weight Surcharge & Nairobi Pickup Boundary
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Base Fare (KES)</label>
                  <input
                    type="number"
                    step="10"
                    disabled={!isAdmin}
                    value={model.base_fee_kes}
                    onChange={(e) => setModel({ ...model, base_fee_kes: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold disabled:bg-slate-50"
                  />
                  <span className="text-[10px] text-slate-400">Used in Base + Per-KM mode</span>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Included Distance (km)</label>
                  <input
                    type="number"
                    step="0.5"
                    disabled={!isAdmin}
                    value={model.included_km}
                    onChange={(e) => setModel({ ...model, included_km: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold disabled:bg-slate-50"
                  />
                  <span className="text-[10px] text-slate-400">Covered inside base fare</span>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Per-KM Rate (KES / km)</label>
                  <input
                    type="number"
                    step="5"
                    disabled={!isAdmin}
                    value={model.per_km_rate_kes}
                    onChange={(e) => setModel({ ...model, per_km_rate_kes: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold disabled:bg-slate-50"
                  />
                  <span className="text-[10px] text-slate-400">Charged per km above included km</span>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Minimum Delivery Price (KES)</label>
                  <input
                    type="number"
                    step="10"
                    disabled={!isAdmin}
                    value={model.minimum_fee_kes}
                    onChange={(e) => setModel({ ...model, minimum_fee_kes: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Price Rounding Step (KES)</label>
                  <select
                    disabled={!isAdmin}
                    value={model.rounding_step_kes}
                    onChange={(e) => setModel({ ...model, rounding_step_kes: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold bg-white disabled:bg-slate-50"
                  >
                    <option value={1}>Exact KES 1</option>
                    <option value={5}>Nearest KES 5</option>
                    <option value={10}>Nearest KES 10</option>
                    <option value={50}>Nearest KES 50</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Road Distance Multiplier</label>
                  <input
                    type="number"
                    step="0.05"
                    min="1"
                    max="2"
                    disabled={!isAdmin}
                    value={model.road_distance_factor}
                    onChange={(e) => setModel({ ...model, road_distance_factor: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold disabled:bg-slate-50"
                  />
                  <span className="text-[10px] text-slate-400">1.25x converts straight-line GPS to road km</span>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Free Parcel Weight Limit (kg)</label>
                  <input
                    type="number"
                    step="0.5"
                    disabled={!isAdmin}
                    value={model.weight_free_limit_kg}
                    onChange={(e) => setModel({ ...model, weight_free_limit_kg: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Heavy Parcel Rate (KES / extra kg)</label>
                  <input
                    type="number"
                    step="5"
                    disabled={!isAdmin}
                    value={model.extra_kg_rate_kes}
                    onChange={(e) => setModel({ ...model, extra_kg_rate_kes: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Nairobi & Environs Pickup Radius (km)</label>
                  <input
                    type="number"
                    step="5"
                    min="20"
                    max="120"
                    disabled={!isAdmin}
                    value={model.pickup_max_radius_km}
                    onChange={(e) => setModel({ ...model, pickup_max_radius_km: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold disabled:bg-slate-50"
                  />
                  <span className="text-[10px] text-slate-400">Covers Nairobi, Kiambu, Ruiru, Thika, Kitengela, Ngong</span>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Live Distance Price Simulator */}
          <div className="space-y-5">
            <div className="rounded-2xl border border-purple-200 bg-white p-5 shadow-sm space-y-4 sticky top-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Calculator className="h-4 w-4 text-orange-500" /> Live Price Simulator
                </h2>
                <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[10px] font-bold text-purple-800">
                  {model.pricing_mode === 'TIERED' ? 'Tiered Mode' : 'Per-KM Mode'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Test any delivery distance from Nairobi & Environs to anywhere before publishing live rates.
              </p>

              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Route Distance (km)</span>
                    <span className="text-purple-700">{simDistanceKm} km</span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="200"
                    step="0.5"
                    value={Math.min(200, simDistanceKm)}
                    onChange={(e) => setSimDistanceKm(Number(e.target.value))}
                    className="w-full accent-purple-700"
                  />
                  <div className="flex gap-2 mt-1.5">
                    <input
                      type="number"
                      min="0.5"
                      max="1500"
                      step="0.5"
                      value={simDistanceKm}
                      onChange={(e) => setSimDistanceKm(Math.max(0.5, Number(e.target.value)))}
                      className="w-24 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold"
                    />
                    <span className="text-[11px] text-slate-500 self-center">km (type any distance up to 1,500 km)</span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Parcel Weight (kg)</label>
                  <input
                    type="number"
                    min="0.5"
                    max="100"
                    step="0.5"
                    value={simWeightKg}
                    onChange={(e) => setSimWeightKg(Math.max(0.5, Number(e.target.value)))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold"
                  />
                </div>
              </div>

              {simPreview && (
                <div className="rounded-xl bg-gradient-to-br from-purple-900 via-purple-800 to-purple-950 p-4 text-white space-y-2.5">
                  <div className="text-[11px] text-purple-200">App-Decided Delivery Price</div>
                  <div className="text-3xl font-black text-orange-400">{formatKes(simPreview.finalPrice)}</div>
                  <div className="text-[11px] text-purple-100 flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-orange-400 shrink-0" />
                    <span>{simPreview.matchedLabel}</span>
                  </div>
                  <div className="pt-2 border-t border-purple-700/60 space-y-1 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-purple-200">Base / Tier Fare</span>
                      <span className="font-bold">{formatKes(simPreview.baseAmount)}</span>
                    </div>
                    {simPreview.extraDistKes > 0 && (
                      <div className="flex justify-between">
                        <span className="text-purple-200">Extra Distance ({simPreview.extraKm} km)</span>
                        <span className="font-bold">+{formatKes(simPreview.extraDistKes)}</span>
                      </div>
                    )}
                    {simPreview.weightSurcharge > 0 && (
                      <div className="flex justify-between">
                        <span className="text-purple-200">Heavy Parcel Surcharge</span>
                        <span className="font-bold">+{formatKes(simPreview.weightSurcharge)}</span>
                      </div>
                    )}
                    <div className="flex justify-between pt-1.5 border-t border-purple-700/60 text-orange-300">
                      <span>Coura Commission ({formatPct(commissionRate)})</span>
                      <span className="font-bold">{formatKes(simPreview.companyCommission)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-300">
                      <span>Rider Net Payout</span>
                      <span className="font-bold">{formatKes(simPreview.riderNet)}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Quick Sample Route Presets */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Quick Route Benchmarks
                </div>
                <div className="space-y-1.5">
                  {sampleRoutes.map((r) => {
                    const p = computeLocalPreview(r.km, 2);
                    return (
                      <button
                        type="button"
                        key={r.name}
                        onClick={() => setSimDistanceKm(r.km)}
                        className="w-full flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left text-xs hover:border-purple-300 hover:bg-purple-50/40 transition"
                      >
                        <div>
                          <div className="font-bold text-slate-800">{r.name}</div>
                          <div className="text-[10px] text-slate-500">{r.km} km</div>
                        </div>
                        <div className="font-extrabold text-purple-800">{p ? formatKes(p.finalPrice) : '-'}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
