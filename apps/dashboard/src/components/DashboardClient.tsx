'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flame, KeyRound, RefreshCw, Search } from 'lucide-react';
import Sidebar from './Sidebar';
import KpiCards from './KpiCards';
import { DimensionPanel, EvolutionPanel } from './AnalyticsPanels';
import MapCard from './MapCard';
import RoutesTable from './RoutesTable';
import RouteTradeoff from './RouteTradeoff';
import NewsRadar from './NewsRadar';
import type { DecisionSnapshot, NewsItem, SourceStatus } from '@/lib/types';
import { hasLiveData, isPartial } from '@/lib/dashboard-utils';

function manausDate(offsetDays: number) {
  const date = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Manaus', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

async function readJson(response: Response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return { raw: text };
  }
}

export default function DashboardClient() {
  const [snapshot, setSnapshot] = useState<DecisionSnapshot | null>(null);
  const [fontes, setFontes] = useState<SourceStatus[]>([]);
  const [noticias, setNoticias] = useState<NewsItem[]>([]);
  const [token, setToken] = useState('');
  const [tokenDraft, setTokenDraft] = useState('');
  const [authRequired, setAuthRequired] = useState(false);
  const [loading, setLoading] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shippingDate, setShippingDate] = useState(() => manausDate(1));
  const [weight, setWeight] = useState('10000');
  const [loadType, setLoadType] = useState('SECA');
  const [selectedRouteId, setSelectedRouteId] = useState('rota-1-br-319');
  const [applied, setApplied] = useState<{ date: string; weightKg: number; loadType: string } | null>(null);

  const draftRef = useRef({ shippingDate, weight, loadType });
  draftRef.current = { shippingDate, weight, loadType };

  const headers = useCallback((extra: HeadersInit = {}) => ({
    ...extra,
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  }), [token]);

  // Estático: fontes e notícias não dependem dos inputs — carrega no mount e na troca de token.
  const loadStatic = useCallback(async () => {
    try {
      const [sourcesResponse, newsResponse] = await Promise.all([
        fetch('/api/v1/fontes', { headers: headers(), cache: 'no-store' }),
        fetch('/api/v1/noticias', { headers: headers(), cache: 'no-store' }),
      ]);
      if (sourcesResponse.status === 401 || newsResponse.status === 401) {
        setAuthRequired(true);
        return;
      }
      const [sourcesBody, newsBody] = await Promise.all([readJson(sourcesResponse), readJson(newsResponse)]);
      if (sourcesResponse.ok) setFontes(sourcesBody?.fontes ?? []);
      if (newsResponse.ok) setNoticias(newsBody?.noticias ?? []);
    } catch {
      // fontes/notícias são contexto — falha aqui não bloqueia a consulta
    }
  }, [headers]);

  // Trava Consultar: o motor IAV só roda no submit do formulário — nunca no mount nem na edição dos inputs.
  const consultar = useCallback(async () => {
    setLoading(true);
    setError(null);
    const draft = draftRef.current;
    const query = {
      origem: 'MANAUS',
      destino: 'SAO_PAULO',
      data_embarque: draft.shippingDate,
      carga: {
        tipo: draft.loadType,
        peso_bruto_total_kg: Number(draft.weight),
        quantidade_caminhoes: 1,
      },
    };

    try {
      const viabilityResponse = await fetch('/api/v1/viabilidade', {
        method: 'POST',
        headers: headers({ 'content-type': 'application/json' }),
        body: JSON.stringify(query),
        cache: 'no-store',
      });
      const viabilityBody = await readJson(viabilityResponse);

      if (viabilityResponse.status === 401) {
        setAuthRequired(true);
        setSnapshot(null);
        setError('Informe o token do dashboard para consultar o motor IAV.');
        return;
      }
      if (!viabilityResponse.ok) {
        throw new Error(viabilityBody?.error?.message ?? 'Não foi possível consultar a viabilidade.');
      }

      setAuthRequired(false);
      setSnapshot(viabilityBody);
      setApplied({ date: draft.shippingDate, weightKg: Number(draft.weight), loadType: draft.loadType });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Erro inesperado ao carregar o command center.');
    } finally {
      setLoading(false);
    }
  }, [headers]);

  useEffect(() => {
    const stored = window.sessionStorage.getItem('rotazfm.dashboard.token');
    if (stored) setToken(stored);
    setStorageReady(true);
  }, []);

  useEffect(() => {
    if (storageReady) void loadStatic();
  }, [loadStatic, storageReady]);

  // Rota vencedora (primeira sem bloqueio duro, senão a primeira) vira a ativa no mapa a cada nova consulta.
  useEffect(() => {
    if (!snapshot?.routes?.length) return;
    const winner = snapshot.routes.find((route) => !route.segments.some((segment) => (segment.blockers?.length ?? 0) > 0)) ?? snapshot.routes[0];
    setSelectedRouteId(winner.route_id);
  }, [snapshot]);

  const live = useMemo(() => hasLiveData(snapshot), [snapshot]);
  const partial = useMemo(() => isPartial(snapshot), [snapshot]);

  function submitToken(event: React.FormEvent) {
    event.preventDefault();
    const clean = tokenDraft.trim();
    if (!clean) return;
    setToken(clean);
    window.sessionStorage.setItem('rotazfm.dashboard.token', clean);
    setTokenDraft('');
  }

  return (
    <div id="command-center" className="min-h-screen bg-canvas">
      <Sidebar fontes={fontes} live={live} partial={partial} />
      <main className="min-h-screen px-4 py-5 sm:px-5 lg:ml-60 lg:px-6">
        <header className="mb-5 flex flex-col gap-4 2xl:flex-row 2xl:items-end 2xl:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-orange-300">
              <Flame aria-hidden className="h-3.5 w-3.5" />
              Operação ZFM · Command Center
            </div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-slate-50 sm:text-4xl">Antecipação de viabilidade Manaus → Brasil</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
              IAV explicável com evidências públicas, frescor declarado, bloqueios PBTC e estados de fallback sem score inventado.
            </p>
          </div>

          <form className="bento-card grid gap-3 p-3 sm:grid-cols-[140px_130px_120px_auto]" onSubmit={(event) => { event.preventDefault(); void consultar(); }} aria-label="Consultar viabilidade">
            <label className="text-xs text-slate-400">
              Embarque
              <input className="mt-1 w-full rounded-xl border border-cyan-300/10 bg-slate-950/55 px-3 py-2 text-sm text-slate-100" type="date" value={shippingDate} onChange={(event) => setShippingDate(event.target.value)} />
            </label>
            <label className="text-xs text-slate-400">
              Peso kg
              <input className="mt-1 w-full rounded-xl border border-cyan-300/10 bg-slate-950/55 px-3 py-2 text-sm text-slate-100 number" inputMode="numeric" value={weight} onChange={(event) => setWeight(event.target.value.replace(/\D/g, '').slice(0, 5))} />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {['10000','15000','20000','30000'].map((preset) => (
                  <button key={preset} type="button" onClick={() => setWeight(preset)} className={`rounded-full border px-2.5 py-1 text-[11px] transition ${weight === preset ? 'border-cyan-300/60 bg-cyan-300/15 text-cyan-100' : 'border-slate-600/40 bg-slate-950/40 text-slate-400 hover:border-cyan-300/30'}`}>{Number(preset).toLocaleString('pt-BR')} kg</button>
                ))}
              </div>
            </label>
            <label className="text-xs text-slate-400">
              Carga
              <select className="mt-1 w-full rounded-xl border border-cyan-300/10 bg-slate-950/55 px-3 py-2 text-sm text-slate-100" value={loadType} onChange={(event) => setLoadType(event.target.value)}>
                <option value="SECA">Seca</option>
                <option value="CONTEINERIZADA">Contêiner</option>
              </select>
            </label>
            <button type="submit" className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 py-2 text-sm font-bold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-60" disabled={loading}>
              {loading ? <RefreshCw aria-hidden className="h-4 w-4 animate-spin" /> : <Search aria-hidden className="h-4 w-4" />}
              Consultar
            </button>
          </form>
        </header>

        {(authRequired || error) && (
          <div className="bento-card-alert mb-4 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between" role="status">
            <div>
              <div className="text-sm font-semibold text-orange-100">{authRequired ? 'Token necessário' : 'Falha de carregamento'}</div>
              <div className="mt-1 text-xs text-orange-100/70">{error ?? 'A página é pública; as chamadas de API exigem DASHBOARD_AUTH_TOKEN.'}</div>
            </div>
            {authRequired && (
              <form className="flex gap-2" onSubmit={submitToken}>
                <label className="sr-only" htmlFor="dashboard-token">Token do dashboard</label>
                <input id="dashboard-token" type="password" value={tokenDraft} onChange={(event) => setTokenDraft(event.target.value)} placeholder="DASHBOARD_AUTH_TOKEN" className="w-56 rounded-xl border border-orange-300/20 bg-slate-950/70 px-3 py-2 text-sm text-slate-100" />
                <button type="submit" className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-3 py-2 text-sm font-bold text-slate-950">
                  <KeyRound aria-hidden className="h-4 w-4" /> Entrar
                </button>
              </form>
            )}
          </div>
        )}

        <section id="fontes" aria-label="Indicadores e fontes"><KpiCards snapshot={snapshot} fontes={fontes} /></section>
        {applied && snapshot && (
          <p className="mb-2 text-xs text-slate-400" data-testid="applied-query">
            Consulta aplicada: embarque <strong className="text-slate-200">{applied.date}</strong> · peso <strong className="text-slate-200">{applied.weightKg.toLocaleString('pt-BR')} kg</strong> · carga <strong className="text-slate-200">{applied.loadType}</strong>
            {(applied.date !== shippingDate || applied.weightKg !== Number(weight) || applied.loadType !== loadType) && (
              <span className="ml-2 rounded-full border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 text-[10px] text-amber-200">formulário alterado — clique em Consultar para recalcular</span>
            )}
          </p>
        )}
        <RouteTradeoff snapshot={snapshot} selectedRouteId={selectedRouteId} onSelectRoute={setSelectedRouteId} />
        <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
          <EvolutionPanel snapshot={snapshot} />
          <DimensionPanel snapshot={snapshot} />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
          <MapCard snapshot={snapshot} selectedRouteId={selectedRouteId} />
          <RoutesTable snapshot={snapshot} />
          <NewsRadar noticias={noticias} />
        </div>

        <footer className="metadata mt-5 flex flex-col gap-2 border-t border-cyan-300/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <span>RotaZFM · decisão física/regulatória, não cotação de custo.</span>
          <span>rule_version {snapshot?.rule_version ?? '—'} · catálogo {snapshot?.catalog_version ?? '—'}</span>
        </footer>
      </main>
    </div>
  );
}
