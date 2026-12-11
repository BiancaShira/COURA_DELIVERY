export const NAIROBI_AREAS = [
  { name: 'Nairobi - Westlands', lat: -1.2648, lng: 36.8047, sampleAddress: 'Westgate / Sarit Precinct, Westlands' },
  { name: 'Nairobi - Kilimani', lat: -1.2892, lng: 36.7879, sampleAddress: 'Yaya Centre / Argwings Kodhek Rd, Kilimani' },
  { name: 'Nairobi - CBD', lat: -1.2864, lng: 36.8219, sampleAddress: 'Kenyatta Avenue / Kimathi St, CBD' },
  { name: 'Nairobi - Karen', lat: -1.3197, lng: 36.7073, sampleAddress: 'The Hub / Galleria Mall, Karen' },
  { name: 'Nairobi - Eastlands', lat: -1.2856, lng: 36.8835, sampleAddress: 'Buruburu Phase 3 / Mumias South Rd, Eastlands' },
  { name: 'Nairobi - Thika Road', lat: -1.2195, lng: 36.8891, sampleAddress: 'TRM Drive / Roysambu, Thika Road' },
  { name: 'Nairobi - Embakasi', lat: -1.3192, lng: 36.8981, sampleAddress: 'Nyayo Estate Gate B, Embakasi' },
  { name: 'Nairobi - Lavington', lat: -1.2797, lng: 36.7681, sampleAddress: 'Lavington Mall, James Gichuru Rd' },
  { name: 'Nairobi - Upper Hill', lat: -1.2988, lng: 36.8142, sampleAddress: 'Britam Tower / Hospital Rd, Upper Hill' },
];

export const NAIROBI_ENVIRONS_SUGGESTIONS = [
  'Westlands, Nairobi',
  'Kilimani, Nairobi',
  'Nairobi CBD',
  'Upper Hill, Nairobi',
  'Lavington, Nairobi',
  'Kileleshwa, Nairobi',
  'Parklands, Nairobi',
  'Karen, Nairobi',
  'Langata, Nairobi',
  'South B / South C, Nairobi',
  'Industrial Area, Nairobi',
  'Eastlands / Buruburu, Nairobi',
  'Embakasi / Nyayo Estate, Nairobi',
  'Utawala, Nairobi',
  'Roysambu / Thika Road, Nairobi',
  'Runda / Gigiri, Nairobi',
  'Ruaka, Kiambu (Environs)',
  'Kiambu Town (Environs)',
  'Ruiru, Kiambu (Environs)',
  'Juja, Kiambu (Environs)',
  'Thika Town (Environs)',
  'Kikuyu, Kiambu (Environs)',
  'Limuru, Kiambu (Environs)',
  'Ngong Town (Environs)',
  'Ongata Rongai (Environs)',
  'Syokimau (Environs)',
  'Mlolongo (Environs)',
  'Athi River (Environs)',
  'Kitengela (Environs)',
];

export function formatKes(amount: number | undefined | null): string {
  const n = Number(amount ?? 0);
  return `KES ${n.toLocaleString('en-KE', { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

export function formatPct(ratio: number | undefined | null): string {
  const n = Number(ratio ?? 0) * 100;
  return `${n.toFixed(1)}%`;
}

export function shortArea(area: string | undefined | null): string {
  if (!area) return '-';
  return area.replace(/^Nairobi\s*-\s*/i, '');
}
