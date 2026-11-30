import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { displayScoreValue, filterTodayNews, riverCaveat, riverFreshnessTone } from '../src/lib/dashboard-utils.ts';
import { indicationPercentile, percentileForRoute, summarizeRoute } from '../src/lib/tradeoff.ts';
import { bottleneckPoints } from '../src/lib/bottlenecks.ts';

function makeRoute(routeId, { iav = null, blockers = 0, criticalGaps = 0, coverage = 0.5, etaHours = 80 } = {}) {
  const dimensions = {};
  for (const key of ['nivel', 'chuva', 'trafego', 'qualidade', 'restricao']) {
    dimensions[key] = {
      dimension: key,
      weight: 0.2,
      score: Math.random() < coverage ? 70 : null,
      weighted_score: null,
      status: 'CONFIRMADO',
    };
  }
  const segments = [
    {
      segment_id: `${routeId}-s1`,
      name: 'trecho teste',
      from: 'A',
      to: 'B',
      road: 'BR-319',
      mode: 'rodoviario',
      critical: criticalGaps > 0,
      approx_distance_km: 100,
      base_speed_kmh: 50,
      status: criticalGaps > 0 ? 'NAO_AVALIAVEL' : 'VIAVEL',
      iav,
      dimensions,
      blockers: Array.from({ length: blockers }, (_, index) => ({ type: 'PBTC', id: index })),
    },
  ];
  return {
    route_id: routeId,
    name: routeId,
    mode: 'multimodal',
    origin: 'MANAUS',
    destination: 'SAO_PAULO',
    approx_distance_km: 3900,
    eta_hours: etaHours,
    eta_min_hours: etaHours,
    eta_max_hours: etaHours,
    status: 'NAO_AVALIAVEL',
    iav,
    segments,
  };
}

test('prova do —: iav null com percentil exibe percentual com selo parcial, nunca —', () => {
  const display = displayScoreValue(null, 48);
  assert.equal(display.text, '48%');
  assert.equal(display.partial, true);
  assert.notEqual(display.text, '—');
  // iav numérico prevalece sem selo
  assert.deepEqual(displayScoreValue(72, 48), { text: '72', partial: false });
  // — só quando nem percentil existe
  assert.deepEqual(displayScoreValue(null, null), { text: '—', partial: false });
});

test('percentil de indicação: rota sem bloqueio supera rota bloqueada', () => {
  const bloqueada = makeRoute('rota-1-br-319', { iav: null, blockers: 1, etaHours: 79.5 });
  const livre = makeRoute('rota-2-fluvial-brasilia', { iav: null, blockers: 0, etaHours: 101.3 });
  const all = [bloqueada, livre];
  const percBloqueada = percentileForRoute(bloqueada, all);
  const percLivre = percentileForRoute(livre, all);
  assert.ok(percLivre > percBloqueada, `livre ${percLivre} deve superar bloqueada ${percBloqueada}`);
  assert.ok(percBloqueada < 50, 'bloqueio duro derruba o percentil');
  // badge da tabela: verde na maior, vermelho na menor — a maior é sempre a livre
  const best = Math.max(percBloqueada, percLivre);
  assert.equal(best, percLivre);
});

test('radar de notícias: filtro estrito do dia, sem fallback d-1', () => {
  const noticias = [
    { evidence_id: '1', title: 'hoje', published_at: '2026-11-30T10:00:00-04:00' },
    { evidence_id: '2', title: 'ontem', published_at: '2026-11-29T22:00:00-04:00' },
    { evidence_id: '3', title: 'sem data', published_at: null, collected_at: null },
    { evidence_id: '4', title: 'hoje por collected', published_at: null, collected_at: '2026-11-30T08:00:00-04:00' },
  ];
  const filtradas = filterTodayNews(noticias, '2026-11-30');
  assert.deepEqual(filtradas.map((item) => item.evidence_id), ['1', '4'], 'só itens do dia passam; d-1 e sem data ficam fora');
  assert.equal(filterTodayNews(noticias, '2026-12-01').length, 0, 'dia vazio é honesto — sem fallback');
});

test('rio: ressalva e badge de frescor — ≤24h verde, 24–72h âmbar, >72h vermelho', () => {
  assert.equal(riverFreshnessTone(10), 'success');
  assert.equal(riverFreshnessTone(24), 'success');
  assert.equal(riverFreshnessTone(25), 'warning');
  assert.equal(riverFreshnessTone(72), 'warning');
  assert.equal(riverFreshnessTone(73), 'danger');
  const caveat = riverCaveat('2026-11-27', new Date('2026-12-02T12:00:00-04:00'));
  assert.match(caveat.text, /Boletim ANA de 27\/11/);
  assert.match(caveat.text, /há 5 dias/);
  assert.equal(caveat.tone, 'danger');
  const fresco = riverCaveat('2026-12-02', new Date('2026-12-02T13:00:00-04:00'));
  assert.equal(fresco.tone, 'success');
});

test('heatmap: só gargalos — bloqueio entra, trecho sadio nunca cobre o corredor', () => {
  const sadio = makeRoute('rota-2-fluvial-brasilia', { blockers: 0, criticalGaps: 0 });
  sadio.segments[0].segment_id = 'r2-s2-santarem-cuiaba-br163';
  const bloqueado = makeRoute('rota-1-br-319', { blockers: 1 });
  bloqueado.segments[0].segment_id = 'r1-s2-floresta-br319';
  const snapshot = { routes: [sadio, bloqueado] };
  const points = bottleneckPoints(snapshot);
  assert.equal(points.length, 1, 'só o trecho bloqueado gera calor');
  assert.deepEqual(points[0].position, [-62.0, -5.5]);
  // sem snapshot nem gargalo: vazio honesto
  assert.equal(bottleneckPoints(null).length, 0);
  assert.equal(bottleneckPoints({ routes: [sadio] }).length, 0);
});

test('reatividade: inputs não disparam fetch — guarda estático do DashboardClient', () => {
  const source = readFileSync(new URL('../src/components/DashboardClient.tsx', import.meta.url), 'utf8');
  // handlers de edição só chamam setState — nunca fetch nem consultar
  const onChanges = source.match(/onChange=\{[^}]+}/g) ?? [];
  assert.ok(onChanges.length >= 3, 'formulário tem inputs editáveis');
  for (const handler of onChanges) {
    assert.ok(!handler.includes('fetch(') && !handler.includes('consultar'), `onChange não pode consultar: ${handler.slice(0, 80)}`);
  }
  // os botões de preset de peso também não consultam
  const presets = source.match(/onClick=\{\(\) => setWeight\(preset\)\}/);
  assert.ok(presets, 'preset de peso só edita o rascunho');
  // mount carrega só dados estáticos: nenhum useEffect chama consultar
  const effects = source.match(/useEffect\(\(\) => \{[\s\S]*?\}, \[[^\]]*\]\)/g) ?? [];
  for (const effect of effects) {
    assert.ok(!effect.includes('consultar('), 'useEffect não pode disparar o motor IAV');
  }
  // fetch de viabilidade existe exatamente uma vez e dentro de consultar
  const viabilityFetches = source.match(/fetch\('\/api\/v1\/viabilidade'/g) ?? [];
  assert.equal(viabilityFetches.length, 1);
  const consultarBody = source.match(/const consultar = useCallback\(async \(\) => \{[\s\S]*?\}, \[headers\]\)/);
  assert.ok(consultarBody && consultarBody[0].includes("/api/v1/viabilidade"), 'viabilidade só é chamada dentro de consultar');
});
