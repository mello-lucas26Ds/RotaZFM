'use client';

import { AlertTriangle, Clock3, Scale, ShieldAlert } from 'lucide-react';
import type { DecisionSnapshot } from '@/lib/types';
import { compareTradeoffs, indicationPercentile, summarizeRoute } from '@/lib/tradeoff';
import { DIMENSION_LABELS, displayScoreValue, formatDateTime, formatHours, formatKm, formatScore, riverCaveat, routeShortName, statusLabel, statusTone } from '@/lib/dashboard-utils';

const toneClasses: Record<string, string> = {
  success: 'border-emerald-300/20 bg-emerald-400/10 text-emerald-100',
  warning: 'border-orange-300/20 bg-orange-400/10 text-orange-100',
  danger: 'border-red-300/20 bg-red-400/10 text-red-100',
  neutral: 'border-cyan-300/10 bg-cyan-400/5 text-slate-200',
};

export default function RouteTradeoff({ snapshot, selectedRouteId, onSelectRoute }: { snapshot: DecisionSnapshot | null; selectedRouteId?: string; onSelectRoute: (routeId: string) => void }) {
  if (!snapshot || snapshot.routes.length < 2) return null;
  const [left, right] = snapshot.routes.map(summarizeRoute);
  const comparison = compareTradeoffs(left, right);

  return (
    <section id="tradeoff" className="mt-4" aria-labelledby="tradeoff-title">
      <div className="bento-card-alert mb-4 flex flex-col gap-2 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold text-orange-100"><Scale className="h-4 w-4" aria-hidden /> Rota recomendada: {comparison.winner ? routeShortName(comparison.winner.route) : 'nenhuma'}</div>
          <p className="mt-1 text-xs text-orange-100/75">motivo: {comparison.reason} · confiança {comparison.confidence}. {left.route.iav === null || right.route.iav === null ? 'IAV parcial: recomendação operacional provisória, não viabilidade completa.' : ''}</p>
        </div>
        <div className="text-[11px] uppercase tracking-[0.18em] text-orange-200/70">Comparativo determinístico do snapshot</div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {[left, right].map((item) => {
          const route = item.route;
          const selected = route.route_id === selectedRouteId;
          const isWinner = comparison.winner?.route.route_id === route.route_id;
          const percentile = indicationPercentile(item, [left, right]);
          const worst = route.segments.find((segment) => segment.segment_id === route.worst_segment_id) ?? route.segments.find((segment) => segment.critical);
          return (
            <button key={route.route_id} type="button" onClick={() => onSelectRoute(route.route_id)} aria-pressed={selected} className={`bento-card p-4 text-left transition ${isWinner ? 'border-emerald-300/40 ring-2 ring-emerald-300/50' : comparison.winner ? 'border-red-300/30 ring-1 ring-red-400/30' : selected ? 'ring-2 ring-cyan-300/70' : 'hover:border-cyan-300/30'}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 id="tradeoff-title" className="card-title">{routeShortName(route)}</h2>
                  <p className="metadata mt-1">{route.name}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${toneClasses[statusTone(route.status)]}`}>{statusLabel(route.status)}</span>
                  <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${isWinner ? 'border-emerald-300/40 bg-emerald-400/15 text-emerald-100' : 'border-red-300/30 bg-red-400/10 text-red-100'}`}>indicação {percentile}%{isWinner ? ' · recomendada' : ''}</span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl bg-slate-950/45 p-3"><div className="metadata">IAV</div><div className="number mt-1 text-3xl font-bold text-cyan-100" data-testid={`iav-display-${route.route_id}`}>{displayScoreValue(route.iav, percentile).text}</div>{displayScoreValue(route.iav, percentile).partial && <div className="text-[10px] text-orange-200">IAV parcial · percentil de indicação</div>}</div>
                <div className="rounded-2xl bg-slate-950/45 p-3"><div className="metadata">Distância</div><div className="number mt-1 text-xl font-bold">{formatKm(route.approx_distance_km)}</div></div>
                <div className="rounded-2xl bg-slate-950/45 p-3"><div className="metadata flex items-center gap-1">ETA estimada <span className="inline-flex h-3.5 w-3.5 cursor-help items-center justify-center rounded-full border border-cyan-300/30 text-[8px] text-cyan-300" title="Estimated Time of Arrival — método: distância aproximada ÷ velocidade modal-base + manuseio, por trecho; faixa min–max reflete condição seca vs. chuva; valores aproximados, não é cotação nem previsão de trânsito">i</span></div><div className="number mt-1 flex items-center gap-1 text-xl font-bold"><Clock3 className="h-4 w-4 text-cyan-300" aria-hidden />{formatHours(item.etaHours)}{typeof item.route.eta_min_hours === 'number' && item.route.eta_min_hours !== item.route.eta_max_hours ? <span className="ml-1 text-xs font-normal text-slate-400">até {formatHours(item.route.eta_max_hours ?? null)}</span> : null}</div></div>
                <div className="rounded-2xl bg-slate-950/45 p-3"><div className="metadata flex items-center gap-1">Cobertura real</div><div className="number mt-1 text-xl font-bold">{item.coveragePct}%</div><div className="flex items-center gap-1 text-[10px] text-slate-500">{item.scoredCount}/{item.applicableCount} dimensões <span className="inline-flex h-3.5 w-3.5 cursor-help items-center justify-center rounded-full border border-cyan-300/30 text-[8px] text-cyan-300" title="O total é dimensões aplicáveis × segmentos da rota — por isso difere entre rotas (ex.: 25 vs 21). Trechos fluviais avaliam 5 dimensões (inclui nível do rio) e rodoviários 4. O numerador conta as dimensões confirmadas com score; o restante permanece pendente/NAO_AVALIAVEL, nunca inventado.">i</span></div></div>
              </div>

              <div className="mt-3 rounded-2xl border border-cyan-300/10 bg-slate-950/35 p-3">
                <div className="metadata">Pior trecho / gargalo</div>
                <div className="mt-1 text-sm font-semibold text-slate-100">{worst?.name ?? '—'}</div>
                <div className="mt-1 flex flex-wrap gap-2 text-xs text-slate-400">
                  <span>{worst?.from ?? '—'} → {worst?.to ?? '—'}</span>
                  <span className={item.criticalMissingCount ? 'text-orange-200' : 'text-emerald-200'}>{item.criticalMissingCount} lacuna(s) crítica(s)</span>
                  <span className={item.hardBlockerCount ? 'text-red-200' : 'text-emerald-200'}><ShieldAlert className="mr-1 inline h-3.5 w-3.5" aria-hidden />{item.hardBlockerCount} bloqueio(s) PBTC</span>
                </div>
                <div className="mt-1 text-[10px] text-slate-500">{item.etaMethod}</div>
              </div>

              <div className="mt-3 space-y-2">
                {item.dimensions.map((dimension) => {
                  const stale = typeof dimension.freshness_hours === 'number' && dimension.freshness_hours > 24;
                  const river = dimension.key === 'nivel' ? riverCaveat(dimension.effective_from) : null;
                  const riverTone = river?.tone === 'success' ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : river?.tone === 'warning' ? 'border-amber-400/30 bg-amber-400/10 text-amber-200' : 'border-red-400/30 bg-red-400/10 text-red-200';
                  return (
                    <div key={dimension.key} className="grid grid-cols-[120px_42px_64px_minmax(0,1fr)] items-center gap-2 rounded-xl bg-slate-950/30 px-3 py-2 text-xs">
                      <span className="font-semibold text-slate-200">{DIMENSION_LABELS[dimension.key]}</span>
                      <span className="metadata">{(dimension.weight * 100).toFixed(0)}%</span>
                      <span className={`number font-bold ${numericColor(dimension.score)}`}>{formatScore(dimension.score)}{dimension.key === 'restricao' && dimension.pbtc_kg ? <span className="block text-[9px] font-semibold text-orange-200">PBTC {(dimension.pbtc_kg / 1000).toLocaleString('pt-BR')} t{dimension.baseline ? ' — baseline federal' : ''}</span> : null}</span>
                      <span className="truncate text-slate-500" title={dimension.source}>
                        {river ? (
                          <span data-testid="river-caveat" className={`mr-1 inline-flex rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${riverTone}`}>{river.text}</span>
                        ) : null}
                        {dimension.source ?? dimension.reason ?? 'sem fonte'} · {dimension.freshness_hours != null ? `${dimension.freshness_hours.toFixed(1)}h` : 'sem frescor'}{stale ? ' · stale' : ''}
                      </span>
                    </div>
                  );
                })}
              </div>

              {route.segments.some((segment) => (segment.blockers?.length ?? 0) > 0) && (
                <div className="mt-3 rounded-xl border border-red-300/20 bg-red-400/10 p-3 text-xs text-red-100"><AlertTriangle className="mr-1 inline h-3.5 w-3.5" aria-hidden />Bloqueio duro ativo em um ou mais trechos; red override no motor.</div>
              )}
              <div className="mt-3 text-[10px] text-slate-500">Fontes/datetime detalhados por evidência abaixo e na tabela de rotas; última consulta {formatDateTime(snapshot.query.data_embarque)}.</div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function numericColor(score: number | null) {
  if (score == null) return 'text-slate-500';
  if (score >= 70) return 'text-emerald-200';
  if (score >= 50) return 'text-orange-200';
  return 'text-red-200';
}
