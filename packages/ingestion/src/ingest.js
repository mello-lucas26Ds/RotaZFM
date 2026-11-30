import { buildSegmentIndex, loadCatalog } from './catalog.js';
import { loadFixtureFiles } from './fixtures.js';
import { normalizeDimensionFixtures, normalizeRelatedNews } from './normalize.js';
import { buildPbtcBlockers } from './restrictions.js';

function compareText(left, right) {
  return String(left ?? '').localeCompare(String(right ?? ''));
}

function sortEvidences(evidences) {
  return evidences.sort(
    (left, right) =>
      compareText(left.fixture_file, right.fixture_file) ||
      compareText(left.dimension, right.dimension) ||
      compareText(left.route_id, right.route_id) ||
      compareText(left.segment_id, right.segment_id) ||
      compareText(left.evidence_id, right.evidence_id),
  );
}

function sortFacts(facts) {
  return facts.sort(
    (left, right) =>
      compareText(left.route_id, right.route_id) ||
      compareText(left.segment_id, right.segment_id) ||
      compareText(left.dimension, right.dimension) ||
      compareText(left.evidence_id, right.evidence_id),
  );
}

export function buildDecisionInput({
  fixtureDir,
  catalogPath,
  fixtureFiles: injectedFixtureFiles,
  catalog: injectedCatalog,
  query,
} = {}) {
  const fixtureFiles = injectedFixtureFiles ?? loadFixtureFiles(fixtureDir);
  const catalog = injectedCatalog ?? loadCatalog(catalogPath);
  const segmentIndex = buildSegmentIndex(catalog);

  const rawPayloads = fixtureFiles.map((fixtureFile) => ({
    raw_payload_id: `fixture:${fixtureFile.fileName}`,
    source: `data/fixtures/${fixtureFile.fileName}`,
    source_url: null,
    collected_at: fixtureFile.payload?.created_at ?? null,
    method: 'local_fixture_file',
    content_hash: fixtureFile.contentHash,
    payload: fixtureFile.payload,
  }));

  const evidences = [];
  const facts = [];
  const relatedNews = [];
  const blockers = [];

  for (const fixtureFile of fixtureFiles) {
    const payload = fixtureFile.payload;
    if (!payload || typeof payload !== 'object') continue;

    if (payload.fixture_kind === 'related_news') {
      relatedNews.push(...normalizeRelatedNews(payload));
      continue;
    }

    if (payload.fixture_kind === 'generic_blockers') {
      const shippingDate = typeof query?.data_embarque === 'string' ? query.data_embarque.slice(0, 10) : null;
      for (const blocker of payload.blockers ?? []) {
        if (!blocker || typeof blocker !== 'object') continue;
        if (!blocker.route_id || !blocker.segment_id) continue;
        if (shippingDate && blocker.effective_from && shippingDate < String(blocker.effective_from).slice(0, 10)) continue;
        if (shippingDate && blocker.effective_until && shippingDate > String(blocker.effective_until).slice(0, 10)) continue;
        blockers.push({ ...blocker, confirmed: blocker.confirmed === true });
      }
      continue;
    }

    if (payload.fixture_kind !== 'dimension_evidence') continue;

    const normalized = normalizeDimensionFixtures([fixtureFile], segmentIndex, query);
    evidences.push(...normalized.evidences);
    facts.push(...normalized.facts);

    if (payload.dimension === 'weight_restriction') {
      blockers.push(...buildPbtcBlockers({ payload, query, segmentIndex }));
    }
  }

  // Regra de peso: até o limite da janela sazonal passa sem efeito; acima, o excedente
  // pondera na dimensão restrição (o bloqueio duro PESO_BRUTO_TOTAL_EXCEDE_PBTC é aplicado à parte).
  const weightKg = query?.carga?.peso_bruto_total_kg;
  if (Number.isInteger(weightKg)) {
    for (const fact of facts) {
      if (
        fact.dimension === 'restricao' &&
        Number.isFinite(fact.score) &&
        Number.isFinite(fact.pbtc_kg) &&
        weightKg > fact.pbtc_kg
      ) {
        const excessRatio = (weightKg - fact.pbtc_kg) / fact.pbtc_kg;
        const penalty = Math.min(80, Math.round(excessRatio * 100));
        fact.score = Math.max(0, Math.round((fact.score - penalty) * 100) / 100);
        fact.weight_excess_penalty = penalty;
      }
    }
  }

  return {
    catalog,
    rawPayloads,
    evidences: sortEvidences(evidences),
    facts: sortFacts(facts),
    blockers,
    relatedNews,
  };
}
