import type { DimensionAssessment, DimensionKey, RouteAssessment } from './types';
import { DIMENSION_ORDER } from './dashboard-utils';

export type TradeoffDimension = DimensionAssessment & {
  key: DimensionKey;
  segment_id?: string;
  source_url?: string;
  effective_until?: string | null;
  last_valid_at?: string;
};

export type TradeoffRoute = {
  route: RouteAssessment;
  coveragePct: number;
  applicableCount: number;
  scoredCount: number;
  unavailableCount: number;
  criticalMissingCount: number;
  hardBlockerCount: number;
  etaHours: number | null;
  etaMethod: string;
  dimensions: TradeoffDimension[];
};

function numeric(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function estimatedEta(route: RouteAssessment) {
  if (numeric(route.eta_hours)) return Math.round(route.eta_hours);
  let hours = 0;
  let known = false;
  for (const segment of route.segments) {
    if (numeric(segment.approx_distance_km) && numeric(segment.base_speed_kmh) && segment.base_speed_kmh > 0) {
      hours += segment.approx_distance_km / segment.base_speed_kmh + (segment.handling_hours ?? 0);
      known = true;
    }
  }
  return known ? Math.round(hours) : null;
}

function dimensionRows(route: RouteAssessment): TradeoffDimension[] {
  return DIMENSION_ORDER.map((key) => {
    const candidates = route.segments.flatMap((segment) => {
      const dimension = segment.dimensions[key];
      return dimension && dimension.status !== 'NAO_APLICAVEL'
        ? [{ ...dimension, key, segment_id: segment.segment_id }]
        : [];
    });
    if (candidates.length === 0) return null;
    const scored = candidates.filter((candidate) => numeric(candidate.score));
    if (scored.length > 0) {
      return scored.sort((left, right) => (left.score ?? 101) - (right.score ?? 101))[0] as TradeoffDimension;
    }
    const priority = ['CONFLITANTE', 'INDISPONIVEL', 'NAO_CONFIRMADO', 'NAO_AVALIAVEL', 'CONFIRMADO'];
    return (candidates.sort((left, right) => priority.indexOf(left.status) - priority.indexOf(right.status))[0] ?? candidates[0]) as TradeoffDimension;
  }).filter((value): value is TradeoffDimension => Boolean(value));
}

export function summarizeRoute(route: RouteAssessment): TradeoffRoute {
  const dimensions = route.segments.flatMap((segment) => Object.values(segment.dimensions)).filter((dimension) => dimension.status !== 'NAO_APLICAVEL');
  const scoredCount = dimensions.filter((dimension) => numeric(dimension.score)).length;
  const unavailableCount = dimensions.filter((dimension) => dimension.status === 'NAO_AVALIAVEL').length;
  const criticalMissingCount = route.segments.filter((segment) => segment.critical && segment.status === 'NAO_AVALIAVEL').length;
  const hardBlockerCount = route.segments.reduce((count, segment) => count + (segment.blockers?.length ?? 0), 0);
  const applicableCount = dimensions.length || 1;
  return {
    route,
    coveragePct: Math.round((scoredCount / applicableCount) * 100),
    applicableCount,
    scoredCount,
    unavailableCount,
    criticalMissingCount,
    hardBlockerCount,
    etaHours: estimatedEta(route),
    etaMethod: route.eta_method ?? 'estimativa: distância aproximada ÷ velocidade modal-base + manuseio',
    dimensions: dimensionRows(route),
  };
}

export function indicationPercentile(item: TradeoffRoute, all: TradeoffRoute[]): number {
  // percentil determinístico de indicação: parte de 100 e desconta bloqueios duros,
  // lacunas críticas, cobertura ausente e ETA relativa — mesmos insumos do comparativo.
  let score = 100;
  score -= item.hardBlockerCount * 60;
  score -= item.criticalMissingCount * 15;
  score -= Math.round((100 - item.coveragePct) * 0.3);
  const etas = all.map((other) => other.etaHours).filter((value): value is number => typeof value === 'number');
  if (item.etaHours !== null && etas.length > 1) {
    const best = Math.min(...etas);
    if (best > 0) score -= Math.round(((item.etaHours - best) / best) * 20);
  }
  return Math.max(0, Math.min(100, score));
}

export function percentileForRoute(route: RouteAssessment, allRoutes: RouteAssessment[]): number {
  const summaries = allRoutes.map(summarizeRoute);
  const item = summaries.find((summary) => summary.route.route_id === route.route_id) ?? summarizeRoute(route);
  return indicationPercentile(item, summaries);
}

export function compareTradeoffs(left: TradeoffRoute, right: TradeoffRoute) {
  const candidates = [left, right];
  const withoutBlockers = candidates.filter((item) => item.hardBlockerCount === 0);
  if (withoutBlockers.length === 0) {
    return { winner: null, reason: 'ambas as rotas têm bloqueio duro confirmado na data consultada; nenhuma é recomendável para esta carga', confidence: 'nenhuma' };
  }
  if (withoutBlockers.length === 1) {
    return { winner: withoutBlockers[0], reason: 'única rota sem bloqueio duro confirmado na data consultada', confidence: 'alta' };
  }
  const numericRoutes = candidates.filter((item) => numeric(item.route.iav));
  if (numericRoutes.length === 2) {
    const winner = numericRoutes[0].route.iav! >= numericRoutes[1].route.iav! ? numericRoutes[0] : numericRoutes[1];
    return { winner, reason: 'maior IAV calculado sem inventar dimensão ausente', confidence: 'alta' };
  }
  if (numericRoutes.length === 1) {
    return { winner: numericRoutes[0], reason: 'única rota com IAV numérico completo; a outra permanece NAO_AVALIAVEL', confidence: 'média' };
  }
  if (left.coveragePct !== right.coveragePct) {
    const winner = left.coveragePct >= right.coveragePct ? left : right;
    return { winner, reason: 'maior cobertura de evidências reais enquanto o IAV permanece parcial', confidence: 'baixa/parcial' };
  }
  if (left.criticalMissingCount !== right.criticalMissingCount) {
    const winner = left.criticalMissingCount <= right.criticalMissingCount ? left : right;
    return { winner, reason: 'menos lacunas em trechos críticos', confidence: 'baixa/parcial' };
  }
  if (numeric(left.etaHours) && numeric(right.etaHours) && left.etaHours !== right.etaHours) {
    const winner = left.etaHours <= right.etaHours ? left : right;
    return { winner, reason: 'menor ETA estimada no empate de cobertura', confidence: 'baixa/parcial' };
  }
  return { winner: null, reason: 'evidência insuficiente para diferenciar as rotas', confidence: 'nenhuma' };
}
