import { getDb } from '../db/database';
import { haversineDistanceKm } from './dispatch';

export const NAIROBI_CBD_CENTER = { lat: -1.286389, lng: 36.817223 };

export interface DistancePricingModel {
  id: number;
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
  updated_at: string;
  updated_by: string;
}

export interface DistancePricingTier {
  id?: number;
  label: string;
  min_km: number;
  max_km: number;
  price_kes: number;
  sort_order: number;
}

export interface DistancePriceQuote {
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

export interface KnownPlace {
  name: string;
  region: 'Nairobi' | 'Nairobi Environs' | 'Kenya Nationwide';
  lat: number;
  lng: number;
  keywords: string[];
}

export const KENYA_KNOWN_PLACES: KnownPlace[] = [
  // Core Nairobi
  { name: 'Westlands, Nairobi', region: 'Nairobi', lat: -1.2648, lng: 36.8047, keywords: ['westlands', 'sarit', 'westgate', 'woodvale'] },
  { name: 'Kilimani, Nairobi', region: 'Nairobi', lat: -1.2892, lng: 36.7879, keywords: ['kilimani', 'yaya', 'argwings', 'hurlingham'] },
  { name: 'Nairobi CBD', region: 'Nairobi', lat: -1.2864, lng: 36.8219, keywords: ['cbd', 'nairobi cbd', 'kenyatta avenue', 'moi avenue', 'kimathi', 'archives'] },
  { name: 'Upper Hill, Nairobi', region: 'Nairobi', lat: -1.2988, lng: 36.8142, keywords: ['upper hill', 'upperhill', 'britam', 'knh'] },
  { name: 'Lavington, Nairobi', region: 'Nairobi', lat: -1.2797, lng: 36.7681, keywords: ['lavington', 'james gichuru', 'gitanga'] },
  { name: 'Kileleshwa, Nairobi', region: 'Nairobi', lat: -1.2825, lng: 36.7834, keywords: ['kileleshwa', 'kasuku', 'othaya'] },
  { name: 'Parklands, Nairobi', region: 'Nairobi', lat: -1.2614, lng: 36.8178, keywords: ['parklands', 'diamond plaza', 'mp shah', 'highridge'] },
  { name: 'Karen, Nairobi', region: 'Nairobi', lat: -1.3197, lng: 36.7073, keywords: ['karen', 'hub karen', 'galleria', 'hardy'] },
  { name: 'Langata, Nairobi', region: 'Nairobi', lat: -1.3375, lng: 36.7745, keywords: ['langata', 'bomas', 'wilson', 'carnivore'] },
  { name: 'South B, Nairobi', region: 'Nairobi', lat: -1.3106, lng: 36.8358, keywords: ['south b', 'capital centre', 'mombasa road'] },
  { name: 'South C, Nairobi', region: 'Nairobi', lat: -1.3193, lng: 36.8266, keywords: ['south c', 'nextgen', 'bellevue'] },
  { name: 'Industrial Area, Nairobi', region: 'Nairobi', lat: -1.3046, lng: 36.8442, keywords: ['industrial area', 'enterprise road', 'likoni road'] },
  { name: 'Eastlands / Buruburu, Nairobi', region: 'Nairobi', lat: -1.2856, lng: 36.8835, keywords: ['eastlands', 'buruburu', 'umoja', 'donholm', 'komarock', 'kayole'] },
  { name: 'Embakasi / Nyayo Estate, Nairobi', region: 'Nairobi', lat: -1.3192, lng: 36.8981, keywords: ['embakasi', 'nyayo estate', 'fedha', 'pipeline', 'tassia', 'jkia'] },
  { name: 'Utawala, Nairobi', region: 'Nairobi', lat: -1.2804, lng: 36.9609, keywords: ['utawala', 'eastern bypass', 'ruai'] },
  { name: 'Roysambu / Thika Road, Nairobi', region: 'Nairobi', lat: -1.2195, lng: 36.8891, keywords: ['thika road', 'roysambu', 'trm', 'kasarani', 'garden city', 'mirema', 'zimmerman'] },
  { name: 'Kahawa Sukari / Wendani, Nairobi', region: 'Nairobi', lat: -1.1869, lng: 36.9255, keywords: ['kahawa', 'sukari', 'wendani', 'kenyatta university'] },
  { name: 'Runda / Gigiri, Nairobi', region: 'Nairobi', lat: -1.2297, lng: 36.8091, keywords: ['runda', 'gigiri', 'village market', 'rosslyn', 'two rivers', 'muthaiga'] },
  { name: 'Kawangware / Dagoretti, Nairobi', region: 'Nairobi', lat: -1.2842, lng: 36.7433, keywords: ['kawangware', 'dagoretti', 'riruta', 'kabiria', 'waithaka'] },
  { name: 'Uthiru / Kangemi, Nairobi', region: 'Nairobi', lat: -1.2647, lng: 36.7376, keywords: ['kangemi', 'uthiru', 'waiyaki way', 'mountain view'] },
  { name: 'Ngara / Pangani, Nairobi', region: 'Nairobi', lat: -1.2725, lng: 36.8322, keywords: ['ngara', 'pangani', 'eastleigh', 'muthaiga'] },

  // Nairobi Environs
  { name: 'Ruaka, Kiambu (Environs)', region: 'Nairobi Environs', lat: -1.2094, lng: 36.7805, keywords: ['ruaka', 'ndenderu', 'banana', 'limuru road'] },
  { name: 'Kiambu Town (Environs)', region: 'Nairobi Environs', lat: -1.1714, lng: 36.8356, keywords: ['kiambu', 'ridgeways', 'thindigua', 'kiambu road'] },
  { name: 'Ruiru, Kiambu (Environs)', region: 'Nairobi Environs', lat: -1.1458, lng: 36.9611, keywords: ['ruiru', 'membley', 'tatu city', 'kimbo'] },
  { name: 'Juja, Kiambu (Environs)', region: 'Nairobi Environs', lat: -1.1026, lng: 37.0144, keywords: ['juja', 'jkuat', 'kalimoni'] },
  { name: 'Thika Town (Environs)', region: 'Nairobi Environs', lat: -1.0332, lng: 37.0693, keywords: ['thika', 'makongeni', 'channia'] },
  { name: 'Kikuyu, Kiambu (Environs)', region: 'Nairobi Environs', lat: -1.2462, lng: 36.6634, keywords: ['kikuyu', 'kinoo', 'zambezi', 'regen'] },
  { name: 'Limuru, Kiambu (Environs)', region: 'Nairobi Environs', lat: -1.1136, lng: 36.6426, keywords: ['limuru', 'tigoni', 'redhill'] },
  { name: 'Ngong Town, Kajiado (Environs)', region: 'Nairobi Environs', lat: -1.3618, lng: 36.6566, keywords: ['ngong', 'matasia', 'kiserian', 'bulbul'] },
  { name: 'Ongata Rongai, Kajiado (Environs)', region: 'Nairobi Environs', lat: -1.3961, lng: 36.7438, keywords: ['rongai', 'ongata rongai', 'maasai lodge', 'multimedia'] },
  { name: 'Syokimau, Machakos (Environs)', region: 'Nairobi Environs', lat: -1.3607, lng: 36.9293, keywords: ['syokimau', 'gateway mall', 'katani', 'sgr'] },
  { name: 'Mlolongo, Machakos (Environs)', region: 'Nairobi Environs', lat: -1.3917, lng: 36.9428, keywords: ['mlolongo', 'signature mall'] },
  { name: 'Athi River, Machakos (Environs)', region: 'Nairobi Environs', lat: -1.4563, lng: 36.9783, keywords: ['athi river', 'mavoko', 'daystar', 'lukenya'] },
  { name: 'Kitengela, Kajiado (Environs)', region: 'Nairobi Environs', lat: -1.4754, lng: 36.9598, keywords: ['kitengela', 'yukos', 'milimani kitengela'] },
  { name: 'Kajiado Town (Environs)', region: 'Nairobi Environs', lat: -1.8524, lng: 36.7768, keywords: ['kajiado', 'isinya'] },
  { name: 'Machakos Town (Environs)', region: 'Nairobi Environs', lat: -1.5177, lng: 37.2634, keywords: ['machakos', 'tala', 'kangundo'] },

  // Nationwide Kenya Destinations (Deliver Anywhere)
  { name: 'Naivasha, Nakuru County', region: 'Kenya Nationwide', lat: -0.7172, lng: 36.4310, keywords: ['naivasha', 'gilgil', 'mai mahiu'] },
  { name: 'Nakuru City', region: 'Kenya Nationwide', lat: -0.3031, lng: 36.0800, keywords: ['nakuru', 'lanet', 'njoro', 'milimani nakuru'] },
  { name: 'Nyeri Town', region: 'Kenya Nationwide', lat: -0.4167, lng: 36.9500, keywords: ['nyeri', 'karatina', 'othaya nyeri'] },
  { name: 'Nanyuki, Laikipia', region: 'Kenya Nationwide', lat: 0.0167, lng: 37.0728, keywords: ['nanyuki', 'laikipia', 'timau'] },
  { name: 'Meru Town', region: 'Kenya Nationwide', lat: 0.0463, lng: 37.6559, keywords: ['meru', 'nkubu', 'maua'] },
  { name: 'Embu Town', region: 'Kenya Nationwide', lat: -0.5389, lng: 37.4596, keywords: ['embu', 'runyenjes', 'mwea'] },
  { name: 'Narok Town', region: 'Kenya Nationwide', lat: -1.0783, lng: 35.8601, keywords: ['narok', 'maasai mara'] },
  { name: 'Kericho Town', region: 'Kenya Nationwide', lat: -0.3677, lng: 35.2831, keywords: ['kericho', 'bomet', 'litein'] },
  { name: 'Eldoret City', region: 'Kenya Nationwide', lat: 0.5143, lng: 35.2698, keywords: ['eldoret', 'uasin gishu', 'kapseret', 'kitale'] },
  { name: 'Kisumu City', region: 'Kenya Nationwide', lat: -0.0917, lng: 34.7680, keywords: ['kisumu', 'milimani kisumu', 'kondele', 'kakamega'] },
  { name: 'Kisii Town', region: 'Kenya Nationwide', lat: -0.6817, lng: 34.7667, keywords: ['kisii', 'nyamira', 'migori'] },
  { name: 'Voi, Taita Taveta', region: 'Kenya Nationwide', lat: -3.3961, lng: 38.5561, keywords: ['voi', 'mtito andei', 'taveta'] },
  { name: 'Mombasa City', region: 'Kenya Nationwide', lat: -4.0435, lng: 39.6682, keywords: ['mombasa', 'nyali', 'bamburi', 'likoni', 'diani', 'ukunda'] },
  { name: 'Malindi / Kilifi', region: 'Kenya Nationwide', lat: -3.2192, lng: 40.1169, keywords: ['malindi', 'kilifi', 'watamu'] },
];

export const DEFAULT_DISTANCE_TIERS: DistancePricingTier[] = [
  { label: 'Short Hop (0 - 3 km)', min_km: 0, max_km: 3, price_kes: 150, sort_order: 1 },
  { label: 'Inner Nairobi (3 - 7 km)', min_km: 3, max_km: 7, price_kes: 250, sort_order: 2 },
  { label: 'Across Nairobi (7 - 12 km)', min_km: 7, max_km: 12, price_kes: 350, sort_order: 3 },
  { label: 'Outer Nairobi & Environs (12 - 20 km)', min_km: 12, max_km: 20, price_kes: 500, sort_order: 4 },
  { label: 'Greater Environs (20 - 35 km)', min_km: 20, max_km: 35, price_kes: 750, sort_order: 5 },
];

export function ensureDistancePricingSeeded(): void {
  const db = getDb();
  const existingModel = db.prepare('SELECT id FROM distance_pricing_model WHERE id = 1').get();
  if (!existingModel) {
    db.prepare(`
      INSERT INTO distance_pricing_model (
        id, pricing_mode, base_fee_kes, included_km, per_km_rate_kes,
        beyond_max_tier_per_km_kes, minimum_fee_kes, rounding_step_kes,
        weight_free_limit_kg, extra_kg_rate_kes, road_distance_factor,
        pickup_boundary_label, pickup_max_radius_km, dropoff_coverage_label, updated_by
      ) VALUES (1, 'PER_KM', 150, 2, 35, 30, 150, 10, 5, 20, 1.25, 'Nairobi (Business Location in Town)', 55, 'Deliver Anywhere from Nairobi', 'HQ-BIANCA')
    `).run();
  }
  const tierCnt = (db.prepare('SELECT COUNT(*) as cnt FROM distance_pricing_tiers').get() as { cnt: number }).cnt;
  if (tierCnt === 0) {
    const insertTier = db.prepare(
      'INSERT INTO distance_pricing_tiers (label, min_km, max_km, price_kes, sort_order) VALUES (?, ?, ?, ?, ?)'
    );
    for (const t of DEFAULT_DISTANCE_TIERS) {
      insertTier.run(t.label, t.min_km, t.max_km, t.price_kes, t.sort_order);
    }
  }
}

export function getDistancePricingConfig(): { model: DistancePricingModel; tiers: DistancePricingTier[] } {
  ensureDistancePricingSeeded();
  const db = getDb();
  const model = db.prepare('SELECT * FROM distance_pricing_model WHERE id = 1').get() as unknown as DistancePricingModel;
  const tiers = db
    .prepare('SELECT * FROM distance_pricing_tiers ORDER BY min_km ASC, sort_order ASC, id ASC')
    .all() as unknown as DistancePricingTier[];
  return { model, tiers };
}

export function resolveLocalPlace(text: string): KnownPlace | null {
  const clean = text.trim().toLowerCase();
  if (!clean) return null;
  // 1. Exact full name match
  for (const place of KENYA_KNOWN_PLACES) {
    if (place.name.toLowerCase() === clean) return place;
  }
  // 2. Primary place name match (e.g. "nakuru city", "ruaka", "westlands")
  for (const place of KENYA_KNOWN_PLACES) {
    const primaryToken = place.name.split(',')[0].toLowerCase().trim();
    if (clean.includes(primaryToken) || (clean.length >= 3 && primaryToken.includes(clean))) {
      return place;
    }
  }
  // 3. Keyword match
  for (const place of KENYA_KNOWN_PLACES) {
    if (place.keywords.some((kw) => clean.includes(kw))) {
      return place;
    }
  }
  return null;
}

export function isWithinNairobiAndEnvirons(lat: number, lng: number, maxRadiusKm = 55): { ok: boolean; distanceFromCbdKm: number } {
  const distanceFromCbdKm = haversineDistanceKm(NAIROBI_CBD_CENTER.lat, NAIROBI_CBD_CENTER.lng, lat, lng);
  return { ok: distanceFromCbdKm <= maxRadiusKm, distanceFromCbdKm };
}

export async function searchKenyaLocations(
  query: string,
  scope: 'nairobi' | 'anywhere' = 'anywhere'
): Promise<Array<{ label: string; region: string; lat: number; lng: number; source: 'directory' | 'osm' }>> {
  const q = query.trim();
  const qLower = q.toLowerCase();
  const localMatches = KENYA_KNOWN_PLACES.filter((p) => {
    if (scope === 'nairobi' && p.region === 'Kenya Nationwide') return false;
    if (!qLower) return true;
    return (
      p.name.toLowerCase().includes(qLower) ||
      p.region.toLowerCase().includes(qLower) ||
      p.keywords.some((kw) => kw.includes(qLower) || (kw.length >= 3 && qLower.includes(kw)))
    );
  })
    .slice(0, 8)
    .map((p) => ({
      label: p.name,
      region: p.region,
      lat: p.lat,
      lng: p.lng,
      source: 'directory' as const,
    }));

  if (q.length < 3) {
    return localMatches;
  }

  // Enrich with live OpenStreetMap Nominatim results across Kenya (graceful 2.5s timeout fallback)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const searchTerm = scope === 'nairobi' ? `${q}, Nairobi, Kenya` : `${q}, Kenya`;
    const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=ke&limit=5&q=${encodeURIComponent(searchTerm)}`;
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'CouraDeliveriesPlatform/2.0 (Nairobi Courier Dispatch)' },
    });
    clearTimeout(timer);
    if (resp.ok) {
      const osmRows = (await resp.json()) as Array<{ display_name: string; lat: string; lon: string }>;
      const osmResults = osmRows
        .map((r) => {
          const lat = parseFloat(r.lat);
          const lng = parseFloat(r.lon);
          const shortLabel = r.display_name.split(',').slice(0, 3).join(', ').trim();
          const check = isWithinNairobiAndEnvirons(lat, lng, 55);
          if (scope === 'nairobi' && !check.ok) return null;
          return {
            label: shortLabel || r.display_name,
            region: check.ok ? 'Nairobi & Environs' : 'Kenya Nationwide',
            lat: Math.round(lat * 100000) / 100000,
            lng: Math.round(lng * 100000) / 100000,
            source: 'osm' as const,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const merged: Array<{ label: string; region: string; lat: number; lng: number; source: 'directory' | 'osm' }> = [
        ...localMatches,
      ];
      for (const item of osmResults) {
        if (!merged.some((m) => haversineDistanceKm(m.lat, m.lng, item.lat, item.lng) < 0.8)) {
          merged.push(item);
        }
      }
      return merged.slice(0, 8);
    }
  } catch {
    // Offline or timeout - gracefully return local directory results
  }

  return localMatches;
}

export function calculateDistancePrice(params: {
  pickupLat: number;
  pickupLng: number;
  dropoffLat: number;
  dropoffLng: number;
  weightKg?: number;
  distanceKmOverride?: number;
}): DistancePriceQuote {
  const { model, tiers } = getDistancePricingConfig();
  const weightKg = Number.isFinite(params.weightKg) && (params.weightKg as number) > 0 ? (params.weightKg as number) : 1.5;

  const straightLineKm = haversineDistanceKm(params.pickupLat, params.pickupLng, params.dropoffLat, params.dropoffLng);
  const computedRoadKm = Math.max(1, Math.round(straightLineKm * model.road_distance_factor * 10) / 10);
  const distanceKm =
    typeof params.distanceKmOverride === 'number' && params.distanceKmOverride > 0
      ? Math.round(params.distanceKmOverride * 10) / 10
      : computedRoadKm;

  const pickupCheck = isWithinNairobiAndEnvirons(params.pickupLat, params.pickupLng, model.pickup_max_radius_km);

  let matchedTierLabel = '';
  let baseAmountKes = 0;
  let extraDistanceKm = 0;
  let extraDistanceKes = 0;

  if (model.pricing_mode === 'TIERED' && tiers.length > 0) {
    const sorted = [...tiers].sort((a, b) => a.min_km - b.min_km);
    const matched = sorted.find((t) => distanceKm >= t.min_km && distanceKm <= t.max_km);
    if (matched) {
      matchedTierLabel = matched.label;
      baseAmountKes = matched.price_kes;
    } else if (distanceKm < sorted[0].min_km) {
      matchedTierLabel = sorted[0].label;
      baseAmountKes = sorted[0].price_kes;
    } else {
      const top = sorted[sorted.length - 1];
      extraDistanceKm = Math.round((distanceKm - top.max_km) * 10) / 10;
      extraDistanceKes = Math.round(extraDistanceKm * model.beyond_max_tier_per_km_kes);
      matchedTierLabel = `${top.label} + ${extraDistanceKm} km long-distance`;
      baseAmountKes = top.price_kes;
    }
  } else {
    matchedTierLabel = `Base + Per-KM Formula (${model.included_km} km incl.)`;
    baseAmountKes = model.base_fee_kes;
    extraDistanceKm = Math.max(0, Math.round((distanceKm - model.included_km) * 10) / 10);
    extraDistanceKes = Math.round(extraDistanceKm * model.per_km_rate_kes);
  }

  const weightSurchargeKes =
    weightKg > model.weight_free_limit_kg
      ? Math.round((weightKg - model.weight_free_limit_kg) * model.extra_kg_rate_kes)
      : 0;

  const rawTotal = baseAmountKes + extraDistanceKes + weightSurchargeKes;
  const step = Math.max(1, model.rounding_step_kes || 10);
  const rounded = Math.round(rawTotal / step) * step;
  const finalPriceKes = Math.max(model.minimum_fee_kes, rounded);

  const parts = [`${distanceKm} km`, matchedTierLabel];
  if (extraDistanceKes > 0) parts.push(`+KES ${extraDistanceKes} extra distance`);
  if (weightSurchargeKes > 0) parts.push(`+KES ${weightSurchargeKes} weight (${weightKg} kg)`);
  const breakdownText = parts.join(' | ');

  return {
    distanceKm,
    straightLineKm,
    pricingMode: model.pricing_mode,
    matchedTierLabel,
    baseAmountKes,
    extraDistanceKm,
    extraDistanceKes,
    weightSurchargeKes,
    estimatedFeeKes: finalPriceKes,
    finalPriceKes,
    breakdownText,
    pickupWithinEnvirons: pickupCheck.ok,
    pickupDistanceFromCbdKm: Math.round(pickupCheck.distanceFromCbdKm * 10) / 10,
    currency: 'KES',
  };
}
