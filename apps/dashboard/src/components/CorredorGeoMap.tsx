'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { DecisionSnapshot } from '@/lib/types';

type LngLat = [number, number];

const HUBS: Array<{ id: string; label: string; coordinates: LngLat; kind: 'origin' | 'hub' | 'transfer' | 'critical' }> = [
  { id: 'manaus', label: 'Manaus / ZFM', coordinates: [-60.0217, -3.1190], kind: 'origin' },
  { id: 'careiro', label: 'Balsa Manaus–Careiro', coordinates: [-60.3690, -3.7680], kind: 'transfer' },
  { id: 'humaita', label: 'Humaitá', coordinates: [-63.0200, -7.5060], kind: 'critical' },
  { id: 'porto-velho', label: 'Porto Velho', coordinates: [-63.9039, -8.7612], kind: 'hub' },
  { id: 'santarem', label: 'Santarém', coordinates: [-54.7083, -2.4426], kind: 'transfer' },
  { id: 'sinop', label: 'Sinop (BR-163)', coordinates: [-55.5050, -11.8640], kind: 'hub' },
  { id: 'cuiaba', label: 'Cuiabá', coordinates: [-56.0967, -15.6010], kind: 'hub' },
  { id: 'rondonopolis', label: 'Rondonópolis', coordinates: [-54.6350, -16.4700], kind: 'hub' },
  { id: 'rio-preto', label: 'S.J. Rio Preto', coordinates: [-49.3790, -20.8190], kind: 'hub' },
  { id: 'sao-paulo', label: 'São Paulo', coordinates: [-46.6333, -23.5505], kind: 'hub' },
];

const BR319_ROUTE: LngLat[] = [
  [-60.0217, -3.1190], [-60.3690, -3.7680], [-62.0, -5.5], [-63.0200, -7.5060], [-63.9039, -8.7612], [-62.4, -10.9], [-60.6, -12.7], [-58.4, -14.1], [-56.0967, -15.6010], [-54.6350, -16.4700], [-53.2800, -17.8200], [-53.1280, -18.5430], [-52.6260, -18.7940], [-51.7340, -19.1130], [-51.0940, -20.0860], [-50.9260, -20.2110], [-49.3790, -20.8190], [-48.1770, -21.7940], [-47.0608, -22.9099], [-46.6333, -23.5505],
];

const FLUVIAL_ROUTE: LngLat[] = [
  [-60.0217, -3.1190], [-58.4444, -3.1429], [-56.7356, -2.6286], [-55.5180, -1.9175], [-54.7083, -2.4426], [-55.9860, -4.2760], [-55.4200, -7.1500], [-55.5050, -11.8640], [-55.7200, -12.5400], [-55.9040, -13.0530], [-56.0967, -15.6010], [-54.6350, -16.4700], [-53.2800, -17.8200], [-53.1280, -18.5430], [-52.6260, -18.7940], [-51.7340, -19.1130], [-51.0940, -20.0860], [-50.9260, -20.2110], [-49.3790, -20.8190], [-48.1770, -21.7940], [-47.0608, -22.9099], [-46.6333, -23.5505],
];

const CRITICAL_BR319: LngLat[] = [[-60.3690, -3.7680], [-61.55, -5.15], [-63.0200, -7.5060]];

function linesFeatureCollection(selectedRouteId: string, snapshot: DecisionSnapshot | null) {
  const statusByRoute = new Map((snapshot?.routes ?? []).map((route) => [route.route_id, route.status]));
  const routes = [
    { id: 'rota-1-br-319', name: 'BR-319 / Centro-Oeste', coordinates: BR319_ROUTE },
    { id: 'rota-2-fluvial-brasilia', name: 'Fluvial Amazonas + Santarém/BR-163', coordinates: FLUVIAL_ROUTE },
  ];
  return {
    type: 'FeatureCollection' as const,
    features: routes.map((route) => ({
      type: 'Feature' as const,
      properties: { route_id: route.id, name: route.name, status: statusByRoute.get(route.id) ?? 'NAO_AVALIAVEL', selected: snapshot && route.id === selectedRouteId ? 1 : 0 },
      geometry: { type: 'LineString' as const, coordinates: route.coordinates },
    })),
  };
}

function hubsFeatureCollection(snapshot: DecisionSnapshot | null) {
  const criticalMissing = (snapshot?.routes ?? []).some((route) => route.segments.some((segment) => segment.critical && segment.status === 'NAO_AVALIAVEL'));
  return {
    type: 'FeatureCollection' as const,
    features: HUBS.map((hub) => ({
      type: 'Feature' as const,
      properties: { ...hub, status: hub.kind === 'critical' && criticalMissing ? 'NAO_AVALIAVEL' : 'CONFIRMADO' },
      geometry: { type: 'Point' as const, coordinates: hub.coordinates },
    })),
  };
}

function project([lon, lat]: LngLat) {
  return { x: ((lon + 66) / 22) * 560 + 20, y: ((-lat - 1) / 23) * 300 + 22 };
}

function FallbackSvg({ selectedRouteId }: { selectedRouteId: string }) {
  const path = (coordinates: LngLat[]) => coordinates.map((point, index) => `${index ? 'L' : 'M'}${project(point).x.toFixed(1)},${project(point).y.toFixed(1)}`).join(' ');
  return (
    <div className="h-[340px] rounded-2xl bg-[#08111e] p-3" role="img" aria-label="Fallback SVG do corredor logístico">
      <svg viewBox="0 0 600 340" className="h-full w-full">
        <rect width="600" height="340" rx="18" fill="#08111e" />
        <path d={path(FLUVIAL_ROUTE)} fill="none" stroke={selectedRouteId === 'rota-2-fluvial-brasilia' ? '#22d3ee' : '#475569'} strokeWidth={selectedRouteId === 'rota-2-fluvial-brasilia' ? 4 : 2.5} strokeLinecap="round" />
        <path d={path(BR319_ROUTE)} fill="none" stroke={selectedRouteId === 'rota-1-br-319' ? '#22d3ee' : '#475569'} strokeWidth={selectedRouteId === 'rota-1-br-319' ? 4 : 2.5} strokeLinecap="round" />
        <path d={path(CRITICAL_BR319)} fill="none" stroke="#fb923c" strokeWidth="5" strokeLinecap="round" opacity="0.82" />
        {HUBS.map((hub) => { const p = project(hub.coordinates); return <g key={hub.id}><circle cx={p.x} cy={p.y} r={hub.id === 'manaus' ? 6 : 4} fill={hub.kind === 'critical' ? '#fb923c' : hub.id === 'manaus' ? '#f97316' : '#38bdf8'} /><text x={p.x + 7} y={p.y + 4} fill="#cbd5e1" fontSize="11">{hub.label}</text></g>; })}
        <text x="18" y="326" fill="#64748b" fontSize="11">WebGL indisponível: fallback SVG aproximado. Geometria esquemática, não navegação rodoviária.</text>
      </svg>
    </div>
  );
}

export default function CorredorGeoMap({ snapshot, selectedRouteId }: { snapshot: DecisionSnapshot | null; selectedRouteId: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const lines = useMemo(() => linesFeatureCollection(selectedRouteId, snapshot), [selectedRouteId, snapshot]);
  const hubs = useMemo(() => hubsFeatureCollection(snapshot), [snapshot]);
  const initialDataRef = useRef<{ lines: typeof lines; hubs: typeof hubs } | null>(null);
  if (!initialDataRef.current) initialDataRef.current = { lines, hubs };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    try {
      maplibregl.setWorkerUrl('/maplibre-gl-worker.js');
      const map = new maplibregl.Map({
        container: containerRef.current,
        style: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
        center: [-55.5, -11.8],
        zoom: 3.45,
        attributionControl: { compact: true },
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      map.on('load', () => {
        map.addSource('rotazfm-lines', { type: 'geojson', data: initialDataRef.current!.lines });
        map.addSource('rotazfm-critical', { type: 'geojson', data: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: 'BR-319 crítico km 250,7–679,3' }, geometry: { type: 'LineString', coordinates: CRITICAL_BR319 } }] } });
        map.addSource('rotazfm-hubs', { type: 'geojson', data: initialDataRef.current!.hubs });
        map.addLayer({ id: 'route-casing', type: 'line', source: 'rotazfm-lines', paint: { 'line-color': '#020617', 'line-width': ['case', ['==', ['get', 'selected'], 1], 8, 5], 'line-opacity': 0.82 } });
        map.addLayer({ id: 'route-lines', type: 'line', source: 'rotazfm-lines', paint: { 'line-color': ['case', ['==', ['get', 'selected'], 1], '#22d3ee', '#64748b'], 'line-width': ['case', ['==', ['get', 'selected'], 1], 4.4, 2.4], 'line-opacity': ['case', ['==', ['get', 'selected'], 1], 0.96, 0.48] } });
        map.addLayer({ id: 'br319-critical', type: 'line', source: 'rotazfm-critical', paint: { 'line-color': '#fb923c', 'line-width': 5, 'line-opacity': 0.82, 'line-dasharray': [1.8, 1.2] } });
        map.addLayer({ id: 'hubs', type: 'circle', source: 'rotazfm-hubs', paint: { 'circle-radius': ['case', ['==', ['get', 'id'], 'manaus'], 7, 5], 'circle-color': ['case', ['==', ['get', 'kind'], 'critical'], '#fb923c', ['==', ['get', 'id'], 'manaus'], '#f97316', '#38bdf8'], 'circle-stroke-color': '#e0f2fe', 'circle-stroke-width': 1.2 } });
        map.addLayer({ id: 'hub-labels', type: 'symbol', source: 'rotazfm-hubs', layout: { 'text-field': ['get', 'label'], 'text-size': 11, 'text-offset': [0, 1.15], 'text-anchor': 'top', 'text-font': ['Open Sans Semibold'] }, paint: { 'text-color': '#e2e8f0', 'text-halo-color': '#020617', 'text-halo-width': 1.2 } });
      });
      mapRef.current = map;
    } catch {
      setWebglFailed(true);
    }
    return () => { mapRef.current?.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getSource('rotazfm-lines')) return;
    (map.getSource('rotazfm-lines') as maplibregl.GeoJSONSource).setData(lines);
    (map.getSource('rotazfm-hubs') as maplibregl.GeoJSONSource).setData(hubs);
  }, [hubs, lines]);

  if (webglFailed) return <FallbackSvg selectedRouteId={selectedRouteId} />;

  return (
    <div className="relative h-[360px] overflow-hidden rounded-2xl bg-[#08111e]">
      <div ref={containerRef} className="h-full w-full" aria-label="Mapa GeoJSON dos corredores Manaus–São Paulo" />
      <div className="pointer-events-none absolute bottom-3 left-3 rounded-xl border border-cyan-300/15 bg-slate-950/78 px-3 py-2 text-[10px] leading-4 text-slate-300 backdrop-blur">
        Traçado aproximado por coordenadas reais de municípios/hidrovia; não usar para navegação. Laranja tracejado = BR-319 crítico km 250,7–679,3.
      </div>
    </div>
  );
}
