import type { DecisionSnapshot } from './types';

export type HeatPoint = {
  position: [number, number];
  weight: number;
  label: string;
};

// Coordenadas aproximadas do ponto médio de cada trecho — usadas só para posicionar gargalos.
export const SEGMENT_POSITIONS: Record<string, [number, number]> = {
  'r1-s1-balsa-inicial': [-60.2, -3.45],
  'r1-s2-floresta-br319': [-62.0, -5.5],
  'r1-s3-portovelho-cuiaba-br364': [-60.5, -12.0],
  'r1-s4-cuiaba-alto-taquari': [-54.0, -17.0],
  'r1-s5-ms306-br158': [-52.5, -19.0],
  'r1-s6-sp320-sp348': [-48.5, -21.5],
  'r2-s1-fluvial-amazonas': [-56.7, -2.6],
  'r2-s2-santarem-cuiaba-br163': [-55.5, -8.0],
  'r2-s3-cuiaba-alto-taquari': [-54.0, -17.0],
  'r2-s4-ms306-br158': [-52.5, -19.0],
  'r2-s5-sp320-sp348': [-48.5, -21.5],
};

// Heatmap restrito a gargalos reais do snapshot: trechos com bloqueio duro ou lacuna crítica.
// Nunca cobre o corredor inteiro — sem gargalo, sem calor.
export function bottleneckPoints(snapshot: DecisionSnapshot | null): HeatPoint[] {
  const points = new Map<string, HeatPoint>();
  for (const route of snapshot?.routes ?? []) {
    for (const segment of route.segments) {
      const blockers = segment.blockers?.length ?? 0;
      const criticalGap = segment.critical && segment.status === 'NAO_AVALIAVEL';
      if (blockers === 0 && !criticalGap) continue;
      const position = SEGMENT_POSITIONS[segment.segment_id];
      if (!position) continue;
      const key = position.join(',');
      const weight = Math.min(100, blockers * 60 + (criticalGap ? 30 : 0));
      const current = points.get(key);
      points.set(key, {
        position,
        weight: Math.max(weight, current?.weight ?? 0),
        label: segment.name ?? segment.segment_id,
      });
    }
  }
  return [...points.values()];
}
