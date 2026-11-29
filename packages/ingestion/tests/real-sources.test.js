import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildDecisionInput, loadFixtureFiles } from '../src/index.js';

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
  assert.ok(payload.evidence.every((row) => row.segment_id.endsWith('sp330')));
  assert.ok(payload.evidence.every((row) => row.value.counting_points > 0));
  assert.ok(payload.evidence.every((row) => row.value.score_absence_reason));
  assert.equal(payload.evidence[0].confirmation_status, 'CONFIRMADO');
});

test('fallback DNIT/hidrovia: lacunas explícitas substituem valores fictícios', async () => {
  const payload = await fixture('traffic.fixture.json');
  const gaps = payload.segment_coverage;
  assert.ok(gaps.length >= 12);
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
