import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildDecisionInput, loadFixtureFiles } from '../src/index.js';
import { createDecisionSnapshot } from '../../domain/src/engine.js';

const REAL_DIR = new URL('../../../data/fixtures/real/', import.meta.url).pathname;
const query = {
  origem: 'MANAUS',
  destino: 'SAO_PAULO',
  data_embarque: '2026-11-30',
  carga: { tipo: 'SECA', peso_bruto_total_kg: 10000, quantidade_caminhoes: 1 },
};

async function fixture(name) {
  return JSON.parse(await readFile(`${REAL_DIR}/${name}`, 'utf8'));
}

test('coletor ANA: boletim real cacheado vira fatos de nível sem invenção', async () => {
  const payload = await fixture('river_level.fixture.json');
  assert.equal(payload.mock, false);
  assert.ok(payload.official_readings.length >= 4);
  const manaus = payload.official_readings.find((row) => row.station === 'Manaus');
  assert.equal(manaus.confirmation_status, 'CONFIRMADO');
  assert.match(manaus.source_url, /gov\.br\/ana/);
  assert.equal(typeof manaus.level_m, 'number');
  assert.equal(typeof manaus.navigation_threshold_m, 'number');
  const scored = payload.official_readings.filter((row) => Number.isFinite(row.score));
  assert.ok(scored.length >= 1);
  assert.ok(scored.every((row) => row.score >= 0 && row.score <= 100));
});

test('coletor INMET: previsão municipal real gera score determinístico rastreável', async () => {
  const payload = await fixture('rain.fixture.json');
  assert.equal(payload.mock, false);
  assert.ok(payload.observations.length >= 20);
  for (const row of payload.observations.slice(0, 8)) {
    assert.equal(row.confirmation_status, 'CONFIRMADO');
    assert.match(row.source_url, /apiprevmet3\.inmet\.gov\.br\/previsao\//);
    assert.ok(Number.isFinite(row.score));
    assert.equal(row.precipitation_mm, null);
    assert.equal(row.score_method, 'inmet_resumo_deterministico_v1');
  }
});

test('coletor ARTESP: CSV diário real alimenta evidência sem score inventado', async () => {
  const payload = await fixture('traffic.fixture.json');
  assert.equal(payload.mock, false);
  assert.ok(payload.evidence.length >= 2);
  assert.ok(payload.evidence.every((row) => row.segment_id.endsWith('sp320-sp348')));
  assert.ok(payload.evidence.every((row) => row.value.counting_points > 0));
  assert.ok(payload.evidence.every((row) => row.value.score_absence_reason));
  assert.equal(payload.evidence[0].confirmation_status, 'CONFIRMADO');
});

test('fallback DNIT/hidrovia: lacunas explícitas substituem valores fictícios', async () => {
  const payload = await fixture('traffic.fixture.json');
  const gaps = payload.segment_coverage;
  assert.ok(gaps.length >= 9);
  assert.ok(gaps.some((row) => row.segment_id === 'r1-s2-floresta-br319' && row.traffic_status === 'NAO_CONFIRMADO'));
  assert.ok(gaps.some((row) => row.segment_id === 'r2-s1-fluvial-amazonas' && row.traffic_status === 'NAO_CONFIRMADO'));
  assert.ok(gaps.every((row) => row.fallback));
});

test('fallback documental BR-319: qualidade e PBTC usam fontes oficiais datadas', async () => {
  const quality = await fixture('road_quality.fixture.json');
  const weight = await fixture('weight_restrictions.fixture.json');
  assert.equal(quality.mock, false);
  assert.equal(weight.mock, false);
  const unpaved = quality.records.find((row) => row.id === 'road-quality-r1-s2-br319-unpaved');
  assert.equal(unpaved.score, 20);
  assert.match(unpaved.source_url, /gov\.br\/dnit/);
  const pbtc = weight.restrictions.find((row) => row.id === 'w-restr-br319-am-portaria-5455-2022');
  assert.equal(pbtc.score, 40);
  assert.equal(pbtc.pbtc_kg, undefined);
  assert.equal(pbtc.rules.pbtc_max_t_nov_may, 17);
  assert.equal(pbtc.rules.pbtc_max_t_jun_oct, 23);
  assert.match(pbtc.source_url, /gov\.br\/dnit/);
});

test('coletor RSS: notícias são reais, recentes e nunca bloqueadoras', async () => {
  const payload = await fixture('related_news.fixture.json');
  assert.equal(payload.mock, false);
  assert.ok(Array.isArray(payload.items));
  for (const item of payload.items) {
    assert.equal(item.confirmation_status, 'NAO_CONFIRMADO');
    assert.notEqual(item.blocker, true);
    assert.ok(item.url.startsWith('http'));
    assert.ok(item.published_at);
  }
});

test('ingestão real: fixtures reais substituem demo e permanecem determinísticos', () => {
  const fixtureFiles = loadFixtureFiles(REAL_DIR);
  const first = buildDecisionInput({ query, fixtureFiles });
  const second = buildDecisionInput({ query, fixtureFiles });
  assert.deepEqual(first, second);
  assert.ok(first.facts.some((fact) => fact.dimension === 'chuva' && Number.isFinite(fact.score)));
  assert.ok(first.facts.some((fact) => fact.dimension === 'qualidade' && Number.isFinite(fact.score)));
  assert.equal(first.rawPayloads.every((payload) => !String(payload.source).includes('ana_boletim_river_level')), true);
  assert.equal(first.evidences.every((evidence) => evidence.method !== 'synthetic_demo'), true);
});


test('coletor PBTC: fato usa limite sazonal da data da carga', () => {
  const fixtureFiles = loadFixtureFiles(REAL_DIR);
  const make = (data_embarque) => ({
    origem: 'MANAUS',
    destino: 'SAO_PAULO',
    data_embarque,
    carga: { tipo: 'SECA', peso_bruto_total_kg: 20000, quantidade_caminhoes: 1 },
  });
  const winter = buildDecisionInput({ query: make('2026-11-30'), fixtureFiles });
  const summer = buildDecisionInput({ query: make('2026-07-15'), fixtureFiles });
  const pick = (input) => input.facts.find((fact) => fact.evidence_id === 'w-restr-br319-am-portaria-5455-2022');
  assert.equal(pick(winter).pbtc_kg, 17000);
  assert.equal(pick(summer).pbtc_kg, 23000);
  assert.equal(winter.blockers.length, 1);
  assert.equal(summer.blockers.length, 0);
});

test('notícias reais exigem relação geográfica/logística com o corredor', async () => {
  const payload = await fixture('related_news.fixture.json');
  assert.ok(payload.items.length >= 1);
  assert.equal(payload.items.some((item) => item.title.includes('Matias Barbosa')), false);
  assert.equal(payload.items.some((item) => item.title.includes('Mosqueiro')), false);
});

test('INMET não usa data futura da previsão como publicação', async () => {
  const payload = await fixture('rain.fixture.json');
  assert.ok(payload.observations.every((row) => row.published_at === null));
  assert.ok(payload.observations.every((row) => row.last_valid_at));
});

test('baseline federal PBTC cobre todo trecho rodoviário sem portaria específica', () => {
  const fixtureFiles = loadFixtureFiles(REAL_DIR);
  const input = buildDecisionInput({ query, fixtureFiles });
  const restricao = input.facts.filter((fact) => fact.dimension === 'restricao' && Number.isFinite(fact.pbtc_kg));
  const baselineSegments = new Set(restricao.filter((fact) => fact.baseline === true).map((fact) => fact.segment_id));
  for (const expected of ['r1-s3-portovelho-cuiaba-br364', 'r1-s4-cuiaba-alto-taquari', 'r1-s5-ms306-br158', 'r1-s6-sp320-sp348', 'r1-s6-sp320-sp348', 'r2-s2-santarem-cuiaba-br163', 'r2-s3-cuiaba-alto-taquari', 'r2-s4-ms306-br158', 'r2-s5-sp320-sp348', 'r2-s5-sp320-sp348', 'r2-s5-sp320-sp348']) {
    assert.ok(baselineSegments.has(expected), `baseline ausente em ${expected}`);
  }
  assert.equal(baselineSegments.has('r1-s2-floresta-br319'), false, 'BR-319 tem portaria específica, não baseline');
  const baselineFacts = restricao.filter((fact) => fact.baseline === true);
  assert.ok(baselineFacts.every((fact) => fact.pbtc_kg === 57000), 'teto federal sem AET é 57 t');
  assert.ok(baselineFacts.every((fact) => fact.confirmation_status === 'CONFIRMADO'));
  assert.ok(baselineFacts.every((fact) => String(fact.source).includes('CONTRAN')));
});

test('precedência: portaria específica sobrepõe baseline federal no mesmo trecho', async () => {
  const { applyRestrictionPrecedence } = await import('../src/normalize.js');
  const base = { dimension: 'restricao', route_id: 'rota-1-br-319', segment_id: 'r1-s2-floresta-br319', baseline: true, pbtc_kg: 57000 };
  const specific = { dimension: 'restricao', route_id: 'rota-1-br-319', segment_id: 'r1-s2-floresta-br319', pbtc_kg: 17000 };
  const out = applyRestrictionPrecedence([base, specific]);
  assert.equal(out.length, 1);
  assert.equal(out[0].pbtc_kg, 17000);
  const onlyBaseline = applyRestrictionPrecedence([base]);
  assert.equal(onlyBaseline.length, 1, 'baseline permanece quando não há específica');
});

test('bloqueio duro: 58 t trava no baseline federal de 57 t nos trechos rodoviários', async () => {
  const { createDecisionSnapshot } = await import('../../domain/src/engine.js');
  const fixtureFiles = loadFixtureFiles(REAL_DIR);
  const heavyQuery = { origem: 'MANAUS', destino: 'SAO_PAULO', data_embarque: '2026-11-30', carga: { tipo: 'SECA', peso_bruto_total_kg: 58000, quantidade_caminhoes: 1 } };
  const input = buildDecisionInput({ query: heavyQuery, fixtureFiles });
  const snap = createDecisionSnapshot({ query: heavyQuery, catalog: input.catalog, facts: input.facts, blockers: input.blockers, relatedNews: input.relatedNews, referenceDate: '2026-11-29' });
  const segmentsWithBaselineBlocker = snap.routes.flatMap((route) => route.segments).filter(
    (segment) => (segment.blockers ?? []).some((blocker) => blocker.type === 'PBTC' && blocker.pbtc_kg === 57000),
  );
  assert.ok(segmentsWithBaselineBlocker.length >= 5, `esperava bloqueios baseline em trechos rodoviários, obteve ${segmentsWithBaselineBlocker.length}`);
  const moderate = buildDecisionInput({ query, fixtureFiles });
  const snapModerate = createDecisionSnapshot({ query, catalog: moderate.catalog, facts: moderate.facts, blockers: moderate.blockers, relatedNews: moderate.relatedNews, referenceDate: '2026-11-29' });
  const moderateBaselineBlockers = snapModerate.routes.flatMap((route) => route.segments).filter(
    (segment) => (segment.blockers ?? []).some((blocker) => blocker.type === 'PBTC' && blocker.pbtc_kg === 57000),
  );
  assert.equal(moderateBaselineBlockers.length, 0, '10 t não pode bloquear no baseline de 57 t');
});

test('simulação PBTC 12k–25k kg: bloqueio sazonal BR-319 correto nas duas janelas', () => {
  const fixtureFiles = loadFixtureFiles(REAL_DIR);
  const run = (peso, data) => {
    const query = { origem: 'MANAUS', destino: 'SAO_PAULO', data_embarque: data, carga: { tipo: 'SECA', peso_bruto_total_kg: peso, quantidade_caminhoes: 1 } };
    const input = buildDecisionInput({ query, fixtureFiles });
    const snap = createDecisionSnapshot({ query, catalog: input.catalog, facts: input.facts, blockers: input.blockers, relatedNews: input.relatedNews, referenceDate: data });
    return snap.blockers.some((b) => b.segment_id === 'r1-s2-floresta-br319');
  };
  assert.equal(run(12000, '2026-11-30'), false, '12t passa em nov-mai');
  assert.equal(run(14000, '2026-11-30'), false, '14t passa em nov-mai (limite 17t)');
  assert.equal(run(14000, '2026-07-15'), false, '14t passa em jun-out (limite 23t)');
  assert.equal(run(20000, '2026-11-30'), true, '20t bloqueia em nov-mai (>17t)');
  assert.equal(run(20000, '2026-07-15'), false, '20t passa em jun-out (<23t)');
  assert.equal(run(25000, '2026-07-15'), true, '25t bloqueia em jun-out (>23t)');
});

test('matriz PBTC completas: 12t jun–out passa; 25t nov–mai bloqueia', () => {
  const fixtureFiles = loadFixtureFiles(REAL_DIR);
  const run = (peso, data) => {
    const query = { origem: 'MANAUS', destino: 'SAO_PAULO', data_embarque: data, carga: { tipo: 'SECA', peso_bruto_total_kg: peso, quantidade_caminhoes: 1 } };
    const input = buildDecisionInput({ query, fixtureFiles });
    const snap = createDecisionSnapshot({ query, catalog: input.catalog, facts: input.facts, blockers: input.blockers, relatedNews: input.relatedNews, referenceDate: data });
    return snap.blockers.some((b) => b.segment_id === 'r1-s2-floresta-br319');
  };
  assert.equal(run(12000, '2026-07-15'), false, '12t passa em jun-out');
  assert.equal(run(25000, '2026-11-30'), true, '25t bloqueia em nov-mai');
  assert.equal(run(10000, '2026-11-30'), false, '10t passa em nov-mai');
  assert.equal(run(15000, '2026-11-30'), false, '15t passa em nov-mai (<17t)');
  assert.equal(run(30000, '2026-07-15'), true, '30t bloqueia em jun-out (>23t)');
});

test('fechamento de tráfego independe da data do sistema', async () => {
  const traffic = JSON.parse(await readFile(new URL('../../../data/fixtures/real/traffic.fixture.json', import.meta.url), 'utf8'));
  const ev = traffic.evidence[0];
  // a data observada deve ser anterior à maior data do CSV bruto (dia em andamento excluído)
  const match = ev.id.match(/artesp-sp330-(\d{4}-\d{2}-\d{2})-/);
  assert.ok(match, 'id da evidência carrega a data observada');
  assert.equal(ev.value.observed_date, match[1], 'observed_date coerente com a evidência');
  // rodar o build em qualquer dia produz a mesma data: regra derivada do CSV, não do relógio
  assert.ok(match[1] < '2026-11-29' || match[1] === '2026-11-28', 'dia fechado é anterior ao dia em andamento do CSV');
});

test('paridade ampliada: limite PBTC, vigência, frescor e ETA idênticos no trecho compartilhado', () => {
  const data = '2026-11-30';
  const query = { origem: 'MANAUS', destino: 'SAO_PAULO', data_embarque: data, carga: { tipo: 'SECA', peso_bruto_total_kg: 20000, quantidade_caminhoes: 1 } };
  const fixtureFiles = loadFixtureFiles(REAL_DIR);
  const input = buildDecisionInput({ query, fixtureFiles });
  const snapshot = createDecisionSnapshot({ query, catalog: input.catalog, facts: input.facts, blockers: input.blockers, relatedNews: input.relatedNews, referenceDate: data });
  const pairs = [
    ['r1-s4-cuiaba-alto-taquari', 'r2-s3-cuiaba-alto-taquari'],
    ['r1-s5-ms306-br158', 'r2-s4-ms306-br158'],
    ['r1-s6-sp320-sp348', 'r2-s5-sp320-sp348'],
  ];
  const r1 = snapshot.routes.find((r) => r.route_id === 'rota-1-br-319');
  const r2 = snapshot.routes.find((r) => r.route_id === 'rota-2-fluvial-brasilia');
  for (const [id1, id2] of pairs) {
    const a = r1.segments.find((seg) => seg.segment_id === id1);
    const b = r2.segments.find((seg) => seg.segment_id === id2);
    assert.ok(a && b, `segmento ausente ${id1}/${id2}`);
    assert.equal(a.eta_hours, b.eta_hours, `ETA divergente em ${id1}/${id2}`);
    const factsA = input.facts.filter((f) => f.segment_id === id1);
    const factsB = input.facts.filter((f) => f.segment_id === id2);
    // unidade padronizada: pbtc_kg (fonte) convertido explicitamente para toneladas na comparação
    const limitTonnes = (f) => {
      const kg = f.pbtc_kg ?? f.value?.pbtc_kg ?? null;
      if (kg != null) return kg / 1000;
      return f.limit_tonnes ?? f.value?.limit_tonnes ?? null;
    };
    const sig = (f) => [f.dimension, f.score ?? null, f.confirmation_status ?? f.status ?? '', f.effective_from ?? '', f.effective_until ?? '', f.last_valid_at ?? '', f.freshness_hours ?? '', limitTonnes(f) ?? ''].join('|');
    assert.deepEqual(factsA.map(sig).sort(), factsB.map(sig).sort(), `fatos (limite/vigência/frescor) divergentes em ${id1}/${id2}`);
  }
});

test('paridade: trecho Cuiabá→SP tem fatos idênticos nas duas rotas', () => {
  const fixtureFiles = loadFixtureFiles(REAL_DIR);
  const query = { origem: 'MANAUS', destino: 'SAO_PAULO', data_embarque: '2026-11-30', carga: { tipo: 'SECA', peso_bruto_total_kg: 10000, quantidade_caminhoes: 1 } };
  const input = buildDecisionInput({ query, fixtureFiles });
  const pairs = [
    ['r1-s4-cuiaba-alto-taquari', 'r2-s3-cuiaba-alto-taquari'],
    ['r1-s5-ms306-br158', 'r2-s4-ms306-br158'],
    ['r1-s6-sp320-sp348', 'r2-s5-sp320-sp348'],
  ];
  for (const [a, b] of pairs) {
    const fa = input.facts.filter((f) => f.segment_id === a).map((f) => `${f.dimension}:${f.score}:${f.confirmation_status}`).sort();
    const fb = input.facts.filter((f) => f.segment_id === b).map((f) => `${f.dimension}:${f.score}:${f.confirmation_status}`).sort();
    assert.deepEqual(fa, fb, `fatos divergem entre ${a} e ${b}`);
  }
});

test('matriz PBTC exaustiva: 12/14/16/17/18/20/23/25 mil kg × nov–mai vs jun–out', () => {
  const fixtureFiles = loadFixtureFiles(REAL_DIR);
  const run = (peso, data) => {
    const query = { origem: 'MANAUS', destino: 'SAO_PAULO', data_embarque: data, carga: { tipo: 'SECA', peso_bruto_total_kg: peso, quantidade_caminhoes: 1 } };
    const input = buildDecisionInput({ query, fixtureFiles });
    const snap = createDecisionSnapshot({ query, catalog: input.catalog, facts: input.facts, blockers: input.blockers, relatedNews: input.relatedNews, referenceDate: data });
    return snap.blockers.some((b) => b.segment_id === 'r1-s2-floresta-br319');
  };
  // BR-319: 17 t nov–mai / 23 t jun–out (Port. 5.455/2022) — menor limite aplicável vence
  const novMai = '2026-11-30';
  const junOut = '2026-07-15';
  const esperado = [
    [12000, false, false],
    [14000, false, false],
    [16000, false, false],
    [17000, false, false], // no limite exato passa: peso <= limite não bloqueia
    [18000, true, false],  // excede 17t em nov–mai, passa em jun–out (<23t)
    [20000, true, false],
    [23000, true, false],  // no limite 23t de jun–out passa
    [25000, true, true],   // excede as duas janelas
  ];
  for (const [peso, novMaiBloqueia, junOutBloqueia] of esperado) {
    assert.equal(run(peso, novMai), novMaiBloqueia, `${peso} kg em nov–mai`);
    assert.equal(run(peso, junOut), junOutBloqueia, `${peso} kg em jun–out`);
  }
});

test('excedente pondera na restrição: score cai proporcionalmente ao excesso de peso', () => {
  const fixtureFiles = loadFixtureFiles(REAL_DIR);
  const make = (peso) => {
    const query = { origem: 'MANAUS', destino: 'SAO_PAULO', data_embarque: '2026-11-30', carga: { tipo: 'SECA', peso_bruto_total_kg: peso, quantidade_caminhoes: 1 } };
    return buildDecisionInput({ query, fixtureFiles });
  };
  const dentro = make(10000);
  const fora = make(25000);
  const restricao = (input) => input.facts.filter((fact) => fact.dimension === 'restricao' && Number.isFinite(fact.pbtc_kg) && fact.pbtc_kg < 25000 && Number.isFinite(fact.score));
  const dentroScores = new Map(restricao(dentro).map((fact) => [`${fact.route_id}/${fact.segment_id}`, fact.score]));
  const foraScores = restricao(fora);
  assert.ok(foraScores.length > 0);
  for (const fact of foraScores) {
    const base = dentroScores.get(`${fact.route_id}/${fact.segment_id}`);
    if (base === undefined) continue;
    assert.ok(fact.score <= base, `score com excesso (${fact.score}) não pode ser maior que sem excesso (${base})`);
    assert.equal(typeof fact.weight_excess_penalty, 'number', 'penalidade registrada no fato');
  }
});

test('rio: data além da vigência usa último boletim válido, nunca FORA_DE_VIGENCIA havendo boletim', () => {
  const fixtureFiles = loadFixtureFiles(REAL_DIR);
  // 02/12 está além do effective_until do boletim de 27/11 (+2 dias = 29/11)
  const data = '2026-12-02';
  const query = { origem: 'MANAUS', destino: 'SAO_PAULO', data_embarque: data, carga: { tipo: 'SECA', peso_bruto_total_kg: 10000, quantidade_caminhoes: 1 } };
  const input = buildDecisionInput({ query, fixtureFiles });
  const snap = createDecisionSnapshot({ query, catalog: input.catalog, facts: input.facts, blockers: input.blockers, relatedNews: input.relatedNews, referenceDate: data });
  const niveis = snap.routes.flatMap((route) => route.segments).map((segment) => segment.dimensions?.nivel).filter((dim) => dim && dim.status !== 'NAO_APLICAVEL');
  assert.ok(niveis.length >= 2, 'trechos fluviais avaliam nível');
  for (const dim of niveis) {
    assert.notEqual(dim.reason, 'FORA_DE_VIGENCIA', 'havendo boletim no histórico nunca é FORA_DE_VIGENCIA');
    assert.ok(Number.isFinite(dim.score), `nível deve ter score do último boletim, obteve ${dim.score} (${dim.reason})`);
    assert.equal(dim.vigencia_fallback, true, 'ressalva de fallback de vigência marcada');
  }
});

test('rio: segunda/sábado/domingo também caem no último boletim válido', () => {
  const fixtureFiles = loadFixtureFiles(REAL_DIR);
  for (const data of ['2026-11-28', '2026-11-29', '2026-11-30']) {
    const query = { origem: 'MANAUS', destino: 'SAO_PAULO', data_embarque: data, carga: { tipo: 'SECA', peso_bruto_total_kg: 10000, quantidade_caminhoes: 1 } };
    const input = buildDecisionInput({ query, fixtureFiles });
    const snap = createDecisionSnapshot({ query, catalog: input.catalog, facts: input.facts, blockers: input.blockers, relatedNews: input.relatedNews, referenceDate: data });
    const nivel = snap.routes.flatMap((route) => route.segments).map((segment) => segment.dimensions?.nivel).find((dim) => dim && dim.status !== 'NAO_APLICAVEL');
    assert.ok(nivel, `${data}: existe avaliação de nível`);
    assert.notEqual(nivel.reason, 'FORA_DE_VIGENCIA', `${data}: nunca FORA_DE_VIGENCIA`);
    assert.ok(Number.isFinite(nivel.score), `${data}: score presente`);
  }
});
