import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  label: string;
  sublabel?: string;
  kind: 'rider-available' | 'rider-busy' | 'rider-offline' | 'pickup' | 'dropoff';
}

export interface MapRoute {
  id: string;
  from: [number, number];
  to: [number, number];
  color?: string;
}

interface NairobiMapProps {
  markers: MapMarker[];
  routes?: MapRoute[];
  height?: string;
  center?: [number, number];
  zoom?: number;
  onMapClick?: (lat: number, lng: number) => void;
  clickHint?: string;
}

const KIND_COLOR: Record<MapMarker['kind'], { bg: string; border: string; text: string }> = {
  'rider-available': { bg: '#7c3aed', border: '#4c1d95', text: 'R' },
  'rider-busy': { bg: '#f97316', border: '#9a3412', text: 'R' },
  'rider-offline': { bg: '#64748b', border: '#334155', text: 'R' },
  pickup: { bg: '#ea580c', border: '#7c2d12', text: 'P' },
  dropoff: { bg: '#5b21b6', border: '#2e1065', text: 'D' },
};

export function NairobiMap({
  markers,
  routes = [],
  height = '380px',
  center = [-1.2864, 36.8172],
  zoom = 12,
  onMapClick,
  clickHint,
}: NairobiMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center,
      zoom,
      scrollWheelZoom: true,
    });
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Tiles &copy; Esri - Coura Deliveries Live Map',
      maxZoom: 18,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (onMapClickRef.current) {
        const lat = Math.round(e.latlng.lat * 100000) / 100000;
        const lng = Math.round(e.latlng.lng * 100000) / 100000;
        onMapClickRef.current(lat, lng);
      }
    });

    mapRef.current = map;
    layerGroupRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    group.clearLayers();

    for (const r of routes) {
      L.polyline([r.from, r.to], {
        color: r.color || '#2563eb',
        weight: 3,
        opacity: 0.75,
        dashArray: '6, 6',
      }).addTo(group);
    }

    const bounds: L.LatLngExpression[] = [];
    for (const m of markers) {
      const style = KIND_COLOR[m.kind];
      const icon = L.divIcon({
        className: 'custom-nairobi-pin',
        html: `<div style="background:${style.bg};border:2px solid ${style.border};color:#fff;width:28px;height:28px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;box-shadow:0 2px 6px rgba(0,0,0,0.3);">${style.text}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      const marker = L.marker([m.lat, m.lng], { icon });
      marker.bindPopup(
        `<div style="font-size:12px;line-height:1.4"><strong>${m.label}</strong>${
          m.sublabel ? `<div style="color:#475569;margin-top:2px">${m.sublabel}</div>` : ''
        }</div>`
      );
      marker.addTo(group);
      bounds.push([m.lat, m.lng]);
    }

    if (bounds.length >= 2) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 13 });
    } else if (bounds.length === 1) {
      map.setView(bounds[0], 13);
    }
  }, [markers, routes]);

  return (
    <div className="relative isolate overflow-hidden rounded-xl border border-slate-200 bg-slate-100" style={{ height }}>
      <div ref={containerRef} className={`h-full w-full ${onMapClick ? 'cursor-crosshair' : ''}`} />
      {clickHint && (
        <div className="pointer-events-none absolute top-3 left-12 z-[400] rounded-lg bg-purple-900/95 px-3 py-1.5 text-[11px] font-bold text-white shadow-md border border-orange-400/60">
          {clickHint}
        </div>
      )}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex flex-wrap gap-2 rounded-lg bg-white/95 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 shadow-sm border border-purple-200">
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-purple-600" /> Available Rider</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-orange-500" /> Busy Rider</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-slate-500" /> Offline</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-orange-600" /> Pickup</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-purple-900" /> Dropoff</span>
      </div>
    </div>
  );
}
