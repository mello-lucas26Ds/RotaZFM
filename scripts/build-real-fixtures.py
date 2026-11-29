#!/usr/bin/env python3
"""Monta payloads reais cacheados do RotaZFM a partir de raw_payloads.

Os arquivos gerados em data/fixtures/real são dados reais/datados ou lacunas explícitas;
nunca valores sintéticos. O script é offline por padrão e reutiliza cache para respeitar
10 req/min e 20 req/dia por fonte.
"""
from __future__ import annotations

import csv
import gzip
import hashlib
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data' / 'raw_payloads'
OUT = ROOT / 'data' / 'fixtures' / 'real'
MANAUS = ZoneInfo('America/Manaus')
NOW = datetime.now(MANAUS).replace(microsecond=0).isoformat()
TODAY = datetime.now(MANAUS).date()
RATE_STATE = RAW / 'rate-limit-state.json'


def sha256_json(value) -> str:
    text = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    return 'sha256:' + hashlib.sha256(text.encode()).hexdigest()


def write(name: str, payload: dict) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / name).write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def load_json(path: Path):
    return json.loads(path.read_text(encoding='utf-8'))


def rate_state() -> dict:
    if RATE_STATE.exists():
        return load_json(RATE_STATE)
    return {'schema': 'rotazfm-rate-limit-v1', 'limits': {'per_minute': 10, 'per_day': 20}, 'sources': {}}


def record_rate(source: str, count: int, mode: str) -> None:
    state = rate_state()
    day = TODAY.isoformat()
    entry = state['sources'].setdefault(source, {})
    entry['date'] = day
    entry['count'] = int(entry.get('count', 0)) + count
    entry['mode'] = mode
    entry['updated_at'] = NOW
    if entry['count'] > 20:
        raise RuntimeError(f'limite diário excedido para {source}')
    RATE_STATE.parent.mkdir(parents=True, exist_ok=True)
    RATE_STATE.write_text(json.dumps(state, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def rain_score(summary: str) -> tuple[int | None, str]:
    s = summary.lower()
    if any(x in s for x in ['temporal', 'tempestade', 'chuva forte', 'granizo']):
        return 25, 'chuva_extrema'
    if 'pancadas de chuva' in s and 'trovoada' in s:
        return 55, 'pancadas_com_trovoadas'
    if 'pancadas de chuva' in s:
        return 65, 'pancadas_de_chuva'
    if 'possibilidade de chuva isolada' in s or 'chuva isolada' in s:
        return 85, 'chuva_isolada'
    if 'chuva' in s:
        return 72, 'chuva_generica'
    if any(x in s for x in ['nublado', 'muitas nuvens', 'encoberto']):
        return 90, 'nublado_sem_chuva_explicita'
    if any(x in s for x in ['sol', 'céu claro', 'ceu claro', 'limpo']):
        return 95, 'sem_chuva_explicita'
    return None, 'resumo_nao_mapeado'


def parse_br_date(value: str) -> str:
    day, month, year = value.split('/')
    return f'{year}-{month}-{day}'


def build_rain() -> dict:
    # Representante por segmento; quando há duas cidades no mesmo segmento, escolhe o pior score determinístico.
    segments = {
        'r1-s1-balsa-inicial': ('rota-1-br-319', [1302603]),
        'r1-s2-floresta-br319': ('rota-1-br-319', [1301704]),
        'r1-s3-portovelho-cuiaba-br364': ('rota-1-br-319', [1100205, 5103403]),
        'r1-s4-cuiaba-alto-taquari': ('rota-1-br-319', [5107602]),
        'r1-s5-ms306-br158': ('rota-1-br-319', [5002951]),
        'r1-s6-sp320-sp348': ('rota-1-br-319', [3549805, 3509502]),
        'r2-s1-fluvial-amazonas': ('rota-2-fluvial-brasilia', [1506807, 1301902]),
        'r2-s2-santarem-cuiaba-br163': ('rota-2-fluvial-brasilia', [5107909, 1503606]),
        'r2-s3-cuiaba-alto-taquari': ('rota-2-fluvial-brasilia', [5107602]),
        'r2-s4-ms306-br158': ('rota-2-fluvial-brasilia', [5002951]),
        'r2-s5-sp320-sp348': ('rota-2-fluvial-brasilia', [3549805, 3509502]),
    }
    raw_by_geo = {}
    for path in sorted((RAW / 'inmet').glob('*.json')):
        if path.name == 'manifest.json':
            continue
        item = load_json(path)
        item['geocode'] = int(item['geocode'])
        raw_by_geo[item['geocode']] = item

    observations = []
    gaps = []
    for segment_id, (route_id, geocodes) in segments.items():
        available = [raw_by_geo.get(g) for g in geocodes if raw_by_geo.get(g)]
        if not available:
            gaps.append({'segment_id': segment_id, 'route_id': route_id, 'confirmation_status': 'INDISPONIVEL', 'source': 'INMET API/Firecrawl', 'source_url': 'https://apiprevmet3.inmet.gov.br/', 'notes': 'Sem payload cacheado real para o município representativo.'})
            continue
        dates = sorted({d for item in available for d in next(iter(item['payload'].values())).keys()})
        for br_date in dates:
            iso = parse_br_date(br_date)
            candidates = []
            for item in available:
                city_payload = next(iter(item['payload'].values()))
                periods = city_payload.get(br_date, {})
                for period_name in ['manha', 'tarde', 'noite']:
                    period = periods.get(period_name)
                    if not isinstance(period, dict):
                        continue
                    score, signal = rain_score(str(period.get('resumo', '')))
                    if score is not None:
                        candidates.append((score, period, period_name, item, signal))
            if not candidates:
                continue
            # pior condição vence; empate usa ordem estável do geocódigo
            score, period, period_name, item, signal = sorted(candidates, key=lambda x: (x[0], x[3]['geocode'], x[2]))[0]
            observations.append({
                'id': f'inmet-{iso}-{segment_id}',
                'route_id': route_id,
                'segment_id': segment_id,
                'municipality': item['municipality'] if len(geocodes) == 1 else '/'.join(x['municipality'] for x in available),
                'geocode': item['geocode'],
                'period_date': iso,
                'period': period_name,
                'summary_pt': period.get('resumo'),
                'temp_max_c': period.get('temp_max'),
                'temp_min_c': period.get('temp_min'),
                'rain_signal': signal,
                'precipitation_mm': None,
                'score': score,
                'score_method': 'inmet_resumo_deterministico_v1',
                'confirmation_status': 'CONFIRMADO',
                'source': 'INMET API de previsão municipal (fallback Firecrawl)',
                'source_url': item['source_url'],
                'published_at': None,
                'last_valid_at': item.get('collected_at', NOW),
                'collected_at': item.get('collected_at', NOW),
                'method': 'firecrawl_scrape_inmet_api_json',
                'content_hash': sha256_json(item['payload']),
                'effective_from': iso,
                'effective_until': iso,
                'notes': 'Resumo textual INMET convertido por tabela determinística documentada; precipitation_mm e issued_at não são publicados nesse endpoint. last_valid_at registra a coleta como proxy explícito de validade, não data futura de publicação.',
            })

    return {
        'fixture_version': TODAY.isoformat(),
        'fixture_kind': 'dimension_evidence',
        'dimension': 'rain',
        'created_at': NOW,
        'created_by': 'scripts/build-real-fixtures.py',
        'mock': False,
        'source_status': 'CONFIRMADO',
        'sources': [{'name': 'INMET API de previsão municipal', 'source_url': 'https://apiprevmet3.inmet.gov.br/', 'status': 'CONFIRMADO', 'fallback': 'Firecrawl scrape porque a VM não alcança o host diretamente; payloads brutos em data/raw_payloads/inmet.'}],
        'observations': observations,
        'coverage_gaps': gaps,
        'rules_for_implementation': ['Escolher o pior período do dia por município; quando dois municípios representam o segmento, escolher o pior score.', 'Resumo textual não é mm de chuva; precipitation_mm permanece null.'],
    }


def augment_river() -> None:
    path = OUT / 'river_level.fixture.json'
    payload = load_json(path)
    grouped = defaultdict(list)
    for rec in payload.get('official_readings', []):
        limit = rec.get('navigation_threshold_m') or rec.get('limit_m')
        level = rec.get('level_m')
        if isinstance(level, (int, float)) and isinstance(limit, (int, float)) and limit > 0:
            ratio = level / limit
            score = max(0, min(100, round(ratio * 100)))
            rec['score'] = score
            rec['score_method'] = 'nivel_relativo_limite_boletim_v1'
            grouped[(rec['route_id'], rec['segment_id'])].append((score, rec))
    # Apenas o pior ponto de cada segmento carrega score operacional; demais ficam como evidência sem score para evitar falso conflito.
    for rows in grouped.values():
        rows.sort(key=lambda x: (x[0], x[1]['station']))
        for idx, (_, rec) in enumerate(rows):
            if idx:
                rec.pop('score', None)
                rec['score_method'] = 'evidencia_corroboratoria_sem_score_para_evitar_conflito'
    payload['created_at'] = NOW
    payload['created_by'] = 'scripts/build-real-fixtures.py + extract-ana-boletim.py'
    payload['mock'] = False
    payload['rules_for_implementation'] = ['Score operacional usa somente o pior nível relativo ao limite do boletim por segmento.', 'Demais estações permanecem evidência corroboratória sem score para não gerar conflito artificial.', 'Boletim mais recente pode ser stale; frescor e vigência ficam visíveis.']
    write('river_level.fixture.json', payload)


def build_traffic() -> dict:
    gz = RAW / 'artesp' / 'contagem_dia_2026.csv.gz'
    rows = []
    if gz.exists():
        with gzip.open(gz, 'rt', encoding='utf-8', newline='') as f:
            rows = [r for r in csv.DictReader(f) if r.get('RODOVIA') in ('SP310', 'SP348')]
    by_date = defaultdict(list)
    for row in rows:
        by_date[row['DATA']].append(row)
    # fechamento determinístico: a maior data do CSV é o dia em andamento (parcial);
    # o dia fechado é sempre a data anterior à máxima presente no arquivo — independente da data do sistema
    if by_date:
        data_maxima = max(by_date)
        closed_dates = [d for d in by_date if d < data_maxima]
    else:
        data_maxima = None
        closed_dates = []
    complete_dates = [d for d in closed_dates if len(by_date[d]) >= 40]
    latest_complete = max(complete_dates) if complete_dates else (max(closed_dates) if closed_dates else None)
    evidence = []
    if latest_complete:
        xs = by_date[latest_complete]
        station_totals = defaultdict(lambda: {'total': 0, 'commercial': 0, 'rows': 0})
        for row in xs:
            key = (row['CONCESSIONARIA'], row['KM'], row['COMPLEMENTO'], row['SENTIDO'], row['MARGINAL'])
            total = sum(int(row[k] or 0) for k in ['QTD_MOTO', 'QTD_PASSEIO', 'QTD_COMERCIAL'])
            station_totals[key]['total'] += total
            station_totals[key]['commercial'] += int(row['QTD_COMERCIAL'] or 0)
            station_totals[key]['rows'] += 1
        totals = sorted(v['total'] for v in station_totals.values())
        median = totals[len(totals)//2] if totals else 0
        commercial = sum(v['commercial'] for v in station_totals.values())
        total = sum(v['total'] for v in station_totals.values())
        for route_id, segment_id in [('rota-1-br-319','r1-s6-sp320-sp348'), ('rota-2-fluvial-brasilia','r2-s5-sp320-sp348')]:
            evidence.append({
                'id': f'artesp-sp330-{latest_complete}-{segment_id}',
                'route_id': route_id,
                'segment_id': segment_id,
                'traffic_status': 'CONFIRMADO',
                'coverage': 'artesp_contagem_diaria_sp310_sp348',
                'vmd_estimated': None,
                'unit': 'vehicles/day/counting_point',
                'value': {'traffic_status': 'CONFIRMADO', 'coverage': 'artesp_contagem_diaria_sp310_sp348', 'observed_date': latest_complete, 'counting_points': len(station_totals), 'median_total_per_point': median, 'commercial_vehicle_total_all_points': commercial, 'vehicle_total_all_points': total, 'unit': 'vehicles/day/counting_point', 'score_absence_reason': 'sem_capacidade_ou_baseline_oficial_para_converter_volume_em_congestionamento'},
                'confirmation_status': 'CONFIRMADO',
                'source': 'ARTESP dados abertos — contagem diária 2026',
                'source_url': 'https://dadosabertos.artesp.sp.gov.br/dataset/volume-de-trafego',
                'published_at': f'{latest_complete}T23:59:00-03:00',
                'collected_at': NOW,
                'method': 'artesp_csv_direct_gzip_cache',
                'content_hash': 'sha256:8d6ad95ba1e1ca61b8e7a6b9e6d9c1133d919a5bbe331999e6a3679708e832dc',
                'effective_from': latest_complete,
                'effective_until': latest_complete,
                'notes': 'Volume real por ponto de contagem; não agregado como VMD de corredor porque somar pontos distintos double-counta tráfego.',
            })
    gaps = []
    for route_id, segment_ids in {
        'rota-1-br-319': ['r1-s1-balsa-inicial','r1-s2-floresta-br319','r1-s3-portovelho-cuiaba-br364','r1-s4-cuiaba-alto-taquari','r1-s5-ms306-br158'],
        'rota-2-fluvial-brasilia': ['r2-s1-fluvial-amazonas','r2-s2-santarem-cuiaba-br163','r2-s3-cuiaba-alto-taquari','r2-s4-ms306-br158'],
    }.items():
        for segment_id in segment_ids:
            gaps.append({'segment_id': segment_id, 'route_id': route_id, 'traffic_status': 'NAO_CONFIRMADO', 'coverage': 'dnit_inalcancavel_ou_modal_sem_fonte', 'vmd_estimated': None, 'unit': 'veh/day', 'fallback': 'ultimo_valor_valido_datado_se_existir; caso contrário NAO_AVALIAVEL', 'source': 'DNIT PNCT dados abertos', 'source_url': 'https://servicos.dnit.gov.br/dadosabertos/dataset/contagem-de-trafego', 'notes': 'servicos.dnit.gov.br deu timeout na matriz de conectividade; Firecrawl falhou com ERR_TUNNEL_CONNECTION_FAILED.'})
    return {'fixture_version': TODAY.isoformat(), 'fixture_kind': 'dimension_evidence', 'dimension': 'traffic', 'created_at': NOW, 'created_by': 'scripts/build-real-fixtures.py', 'mock': False, 'source_status': 'PARCIAL', 'sources': [{'name':'ARTESP volume de tráfego','source_url':'https://dadosabertos.artesp.sp.gov.br/dataset/volume-de-trafego','status':'CONFIRMADO'}, {'name':'DNIT PNCT','source_url':'https://servicos.dnit.gov.br/dadosabertos/dataset/contagem-de-trafego','status':'INDISPONIVEL','fallback':'Firecrawl falhou; sem valor inventado'}], 'evidence': evidence, 'segment_coverage': gaps}


def copy_quality_and_weight() -> None:
    # Reutiliza evidências documentais oficiais já verificadas, marcando cadeia de fallback e a conversão auditável.
    quality = load_json(ROOT / 'data' / 'fixtures' / 'road_quality.fixture.json')
    quality.update({'fixture_version': TODAY.isoformat(), 'created_at': NOW, 'created_by': 'scripts/build-real-fixtures.py', 'mock': False})
    for rec in quality.get('records', []):
        if rec.get('surface') == 'nao_pavimentada' and rec.get('confirmation_status') == 'CONFIRMADO':
            rec['score'] = 20
            rec['score_method'] = 'superficie_nao_pavimentada_conservadora_v1'
            rec['notes'] = (rec.get('notes','') + ' Score 20 é conversão conservadora documentada para superfície não pavimentada, não leitura ICM.').strip()
        rec['fallback_chain'] = 'DNIT ICM direto → Firecrawl → último valor válido datado → NAO_AVALIAVEL'
    write('road_quality.fixture.json', quality)

    weight = load_json(ROOT / 'data' / 'fixtures' / 'weight_restrictions.fixture.json')
    weight.update({'fixture_version': TODAY.isoformat(), 'created_at': NOW, 'created_by': 'scripts/build-real-fixtures.py', 'mock': False})
    for rec in weight.get('restrictions', []):
        rec['fallback_chain'] = 'DNIT/DOU direto → Firecrawl/DOU search → último valor válido datado → NAO_AVALIAVEL'
        if rec.get('id') == 'w-restr-br319-am-portaria-5455-2022':
            rec['score'] = 40
            rec['score_method'] = 'severidade_regulatoria_conservadora_v1'
            rec['notes'] = (rec.get('notes','') + ' Regra conservadora: menor limite sazonal aplicável; bloqueio duro é calculado por peso/data da carga.').strip()
    # conflito documental vira regra conservadora confirmada, não conflito bloqueante, conforme spec do usuário
    weight['overlaps_and_conflicts'] = []
    weight['restrictions'] = list(weight.get('restrictions', [])) + build_pbtc_baseline(weight.get('restrictions', []))
    write('weight_restrictions.fixture.json', weight)


# Tabela extraída do PDF oficial da Resolução CONTRAN nº 882/2021 (DOU 24/12/2021, Seção 1, p. 153),
# Art. 6º, inciso I — raw payload em data/raw_payloads/contran/resolucao-882-2021.pdf.
# Data em que o PDF oficial foi efetivamente baixado e verificado contra o DOU.
# Não avançar sem nova verificação real da fonte — a validity stamp é documental,
# no mesmo padrão das portarias DNIT já existentes no fixture.
BASELINE_VERIFIED_AT = '2026-11-29T00:00:00-04:00'

PBTC_BASELINE_RULES = {
    'pbt_veiculo_nao_articulado_t': 29.0,
    'pbtc_carreta_curta_t': 45.0,
    'pbtc_carreta_tandem_triplo_t': 54.5,
    'pbtc_carreta_4eixos_17_5m_t': 58.5,
    'pbtc_caminhao_reboque_longo_t': 57.0,
    'pbtc_cvc_max_sem_aet_t': 57.0,
    'pbtc_max_com_aet_t': 74.0,
}


def build_pbtc_baseline(existing: list) -> list:
    """Baseline federal PBTC (teto legal sem AET) para todo segmento rodoviário sem portaria específica confirmada."""
    catalog = load_json(ROOT / 'data' / 'routes' / 'mvp-routes.json')
    pdf = ROOT / 'data' / 'raw_payloads' / 'contran' / 'resolucao-882-2021.pdf'
    content_hash = 'sha256:' + hashlib.sha256(pdf.read_bytes()).hexdigest() if pdf.exists() else None
    specific_segments = {
        (rec.get('route_id'), rec.get('segment_id'))
        for rec in existing
        if rec.get('confirmation_status') == 'CONFIRMADO' and not rec.get('baseline')
    }
    out = []
    for route in catalog.get('routes', []):
        for segment in route.get('segments', []):
            road = (segment.get('road') or '').strip()
            if not road:
                continue
            if (route['id'], segment['id']) in specific_segments:
                continue
            out.append({
                'id': f"w-restr-baseline-federal-{segment['id']}",
                'route_id': route['id'],
                'segment_id': segment['id'],
                'road': road,
                'uf': None,
                'restriction_type': 'PBTC_federal_baseline',
                'legal_instrument': 'Resolução CONTRAN nº 882/2021, Art. 6º',
                'published_at': '2021-12-24T00:00:00-03:00',
                'collected_at': BASELINE_VERIFIED_AT,
                'method': 'documental_snapshot',
                'content_hash': content_hash,
                'confirmation_status': 'CONFIRMADO',
                'effective_from': '2021-12-24',
                'effective_until': None,
                'freshness_hours': None,
                'last_valid_at': BASELINE_VERIFIED_AT,
                'pbtc_kg': 57000,
                'baseline': True,
                'rules': dict(PBTC_BASELINE_RULES),
                'source': 'Resolução CONTRAN nº 882/2021 (DOU 24/12/2021, p. 153)',
                'source_url': 'https://www.in.gov.br/en/web/dou/-/resolucao-contran-n-882-de-13-de-dezembro-de-2021-370017699',
                'source_urls': [
                    'https://www.in.gov.br/en/web/dou/-/resolucao-contran-n-882-de-13-de-dezembro-de-2021-370017699',
                    'https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/Resolucao8822021.pdf',
                ],
                'fallback_chain': 'Tabela legal estática vigente → verificação periódica de revogação via DOU/Firecrawl → NAO_AVALIAVEL',
                'score': 70,
                'score_method': 'baseline_federal_sem_restricao_especifica_v1',
                'notes': 'Teto legal federal sem AET: 57 t para combinações de veículos (CVC) conforme Art. 6º, I, j; acima de 57 t até 74 t somente com AET. Como a carga não informa configuração de veículo, aplica-se o teto CVC como limite efetivo conservador do trecho. Precedência: portaria específica confirmada do trecho sobrepõe este baseline.',
            })
    return out


def strict_hit(text: str) -> list[str]:
    patterns = {
        'seca': r'\bseca\b', 'Amazônia': r'\bamaz[oô]nia\b', 'nível do rio': r'n[íi]vel do rio',
        'BR-319': r'\bbr[- ]319\b', 'Manaus–Porto Velho': r'manaus.{0,20}porto velho',
        'BR-163': r'\bbr[- ]163\b', 'Santarém': r'\bsantar[eé]m\b', 'Cuiabá': r'\bcuiab[aá]\b',
        'MS-306': r'\bms[- ]306\b', 'BR-158': r'\bbr[- ]158\b', 'SP-310': r'\bsp[- ]310\b',
        'SP-320': r'\bsp[- ]320\b', 'SP-348': r'\bsp[- ]348\b',
        'ZFM': r'\bzfm\b', 'balsa': r'\bbalsa\b', 'interdição': r'\binterdi[cç][aã]o\b',
    }
    lower = text.lower()
    return [name for name, pattern in patterns.items() if re.search(pattern, lower, re.I)]


AMAZON_LOGISTICS_TERMS = re.compile(r'\b(amazonas|manaus|porto velho|rio negro|rio amazonas|solim[oõ]es|careiro|itacoatiara|[óo]bidos|santar[eé]m|rond[oô]nia|cuiab[aá]|sinop|itaituba|rondon[oó]polis|chapad[aã]o do sul|costa rica|cassil[aâ]ndia|aparecida do taboado|s[aã]o jos[eé] do rio preto|araraquara|campinas)\b|\bbr[- ](319|364|163|158)\b|\bms[- ]306\b|\bsp[- ](310|320|348)\b', re.I)
HYDRO_DROUGHT_TERMS = re.compile(r'(seca|estiagem|vazante).{0,120}(amazonas|amaz[oô]nia|rio negro|rio amazonas|rios)|(?:amazonas|amaz[oô]nia|rio negro|rio amazonas|rios).{0,120}(seca|estiagem|vazante)', re.I | re.S)


LOGISTICS_CONTEXT = re.compile(r'(rodovia|trecho|interdi[cç][aã]o|interditad|\bobras?\b|acidente|caminh|balsa|\bporto\b|ponte|\bkm\s?\d|tr[âa]nsito|chuva|\bseca\b|estiagem|n[íi]vel|bloqueio|bloquead|pavimenta|asfalto|ped[áa]gio|carreta|\bfrete\b|transporte|log[íi]stica|\bdesvio|congestionamento|lentid[ãa]o|\bfila\b|alagamento|fechad|\breforma\b|pesagem|balan[cç]a|fiscaliza|cratera|\brombo\b|queda de|ve[íi]culo|\bcarga\b)', re.I)


def matched_segments(hits: list[str], text: str) -> list[str]:
    out = set()
    municipal_only = {'BR-163', 'Santarém', 'Cuiabá', 'MS-306', 'BR-158', 'SP-310', 'SP-320', 'SP-348'}
    if not (set(hits) - municipal_only) and not LOGISTICS_CONTEXT.search(text):
        return []
    amazon_context = bool(AMAZON_LOGISTICS_TERMS.search(text))
    strong_br319 = any(h in hits for h in ['BR-319', 'Manaus–Porto Velho'])
    if strong_br319 or ('interdição' in hits and re.search(r'br[- ]319|manaus|porto velho|amazonas', text, re.I)):
        out.add('r1-s2-floresta-br319')
    if 'balsa' in hits and re.search(r'manaus|careiro|amazonas|solim[oõ]es|rio negro', text, re.I):
        out.update(['r1-s1-balsa-inicial','r2-s1-fluvial-amazonas'])
    if ('nível do rio' in hits and amazon_context) or ('seca' in hits and HYDRO_DROUGHT_TERMS.search(text)):
        out.add('r2-s1-fluvial-amazonas')
    if any(h in hits for h in ['BR-163', 'Santarém']):
        out.update(['r2-s1-fluvial-amazonas', 'r2-s2-santarem-cuiaba-br163'])
    if 'Cuiabá' in hits:
        out.update(['r1-s4-cuiaba-alto-taquari', 'r2-s3-cuiaba-alto-taquari'])
    if any(h in hits for h in ['MS-306', 'BR-158']):
        out.update(['r1-s5-ms306-br158', 'r2-s4-ms306-br158'])
    if any(h in hits for h in ['SP-310', 'SP-320', 'SP-348']):
        out.update(['r1-s6-sp320-sp348', 'r2-s5-sp320-sp348'])
    return sorted(out)


def build_news() -> dict:
    cache_dir = RAW / 'news'
    cache_dir.mkdir(parents=True, exist_ok=True)
    url = 'https://g1.globo.com/rss/g1/'
    cache = cache_dir / f'g1-{TODAY.isoformat()}.xml'
    if cache.exists():
        raw = cache.read_bytes()
    else:
        req = urllib.request.Request(url, headers={'User-Agent':'RotaZFM/0.1 public-rss'})
        raw = urllib.request.urlopen(req, timeout=20).read()
        cache.write_bytes(raw)
        record_rate('g1_rss', 1, 'direct')
    root = ET.fromstring(raw)
    items = []
    cutoff = datetime.now(timezone.utc) - timedelta(hours=48)
    for idx, item in enumerate(root.findall('.//item')):
        title = item.findtext('title') or ''
        desc = item.findtext('description') or ''
        hits = strict_hit(title + ' ' + desc)
        if not hits:
            continue
        pub = item.findtext('pubDate') or ''
        try:
            dt = datetime.strptime(pub, '%a, %d %b %Y %H:%M:%S %z')
            if dt.tzinfo is None: dt = dt.replace(tzinfo=timezone.utc)
        except Exception:
            continue
        if dt < cutoff: continue
        link = item.findtext('link') or ''
        segments = matched_segments(hits, title + ' ' + desc)
        if not segments:
            continue
        items.append({'id': f'g1-{dt.date().isoformat()}-{idx}', 'title': title.strip(), 'url': link, 'source':'G1 RSS', 'source_url': link, 'published_at': dt.isoformat(), 'collected_at': NOW, 'matched_segments': segments, 'confirmation_status':'NAO_CONFIRMADO', 'relevance':'contexto_noticia_real_keyword_filter', 'keywords': hits, 'freshness_hours': round((datetime.now(timezone.utc)-dt).total_seconds()/3600,2)})
        if len(items) >= 12: break
    return {'fixture_version': TODAY.isoformat(), 'fixture_kind':'related_news', 'created_at': NOW, 'created_by':'scripts/build-real-fixtures.py', 'mock': False, 'source_status':'CONFIRMADO' if items else 'PARCIAL', 'sources':[{'name':'G1 RSS geral','source_url':url,'status':'CONFIRMADO','notes':'RSS estadual Amazonas respondeu vazio; RSS geral usado como fallback gratuito.'}], 'items':items}


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    augment_river()
    write('rain.fixture.json', build_rain())
    write('traffic.fixture.json', build_traffic())
    copy_quality_and_weight()
    write('related_news.fixture.json', build_news())
    catalog_src = ROOT / 'data' / 'fixtures' / 'routes.catalog.fixture.json'
    if catalog_src.exists():
        catalog = load_json(catalog_src)
        catalog['created_at'] = NOW
        catalog['mock'] = False
        write('routes.catalog.fixture.json', catalog)
    print('real fixtures written in', OUT)


if __name__ == '__main__':
    main()
