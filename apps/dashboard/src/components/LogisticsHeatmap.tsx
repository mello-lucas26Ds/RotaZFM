'use client';

import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { HeatmapLayer } from '@deck.gl/aggregation-layers';
import type { DecisionSnapshot } from '@/lib/types';

import { bottleneckPoints, type HeatPoint } from '@/lib/bottlenecks';

export default function LogisticsHeatmap({ snapshot }: { snapshot: DecisionSnapshot | null }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const points = bottleneckPoints(snapshot);

  useEffect(() => {
    if (!containerRef.current || points.length === 0) return;

    maplibregl.setWorkerUrl('/maplibre-gl-worker.js');
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {},
        layers: [
          {
            id: 'background',
            type: 'background',
            paint: { 'background-color': '#08111e' },
          },
        ],
      },
      center: [-56.5, -10.5],
      zoom: 3.3,
      attributionControl: false,
      interactive: false,
      fadeDuration: 0,
    });

    const overlay = new MapboxOverlay({
      interleaved: false,
      layers: [
        new HeatmapLayer<HeatPoint>({
          id: 'bottleneck-heat',
          data: points,
          getPosition: (point) => point.position,
          getWeight: (point) => point.weight,
          radiusPixels: 52,
          intensity: 1.4,
          threshold: 0.05,
          colorRange: [
            [245, 158, 11, 90],
            [249, 115, 22, 160],
            [239, 68, 68, 220],
          ],
        }),
      ],
    });

    map.addControl(overlay);
    return () => {
      map.removeControl(overlay);
      map.remove();
    };
  }, [points]);

  return (
    <div className="relative h-[340px] overflow-hidden rounded-2xl border border-cyan-300/10 bg-[#08111e]">
      {points.length > 0 ? (
        <>
          <div ref={containerRef} className="absolute inset-0" aria-label="Heatmap de gargalos operacionais" />
          <div className="absolute bottom-3 left-3 rounded-full border border-orange-400/30 bg-slate-950/75 px-3 py-1.5 text-[11px] font-medium text-orange-200 backdrop-blur">
            {points.length} gargalo(s) ativo(s): {points.map((point) => point.label).slice(0, 2).join(' · ')}{points.length > 2 ? '…' : ''}
          </div>
        </>
      ) : (
        <div className="flex h-full items-center justify-center px-6 text-center text-sm text-slate-400" data-testid="heatmap-empty">
          {snapshot ? 'Sem gargalos ativos — nenhum bloqueio duro ou lacuna crítica na consulta aplicada.' : 'Consulte a viabilidade para revelar os gargalos reais do snapshot.'}
        </div>
      )}
    </div>
  );
}
