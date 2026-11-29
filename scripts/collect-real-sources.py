#!/usr/bin/env python3
"""Coletores reais com cache diário e rate limit persistido.

Política: máximo 10 req/min e 20 req/dia por fonte. Se já existe payload do dia em
raw_payloads, nenhuma requisição é refeita. Sem Firecrawl configurado, o coletor cai
para último valor válido/cache; nunca inventa dado.
"""
from __future__ import annotations

import gzip
import json
import os
import subprocess
import sys
import time
import urllib.request
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data' / 'raw_payloads'
STATE = RAW / 'rate-limit-state.json'
TZ = ZoneInfo('America/Manaus')
TODAY = datetime.now(TZ).date().isoformat()
MIN_INTERVAL = 6.0

SOURCES = {
    'ana': {'limit': 20},
    'inmet': {'limit': 20},
    'artesp': {'limit': 20},
    'g1_rss': {'limit': 20},
    'firecrawl': {'limit': 20},
    'dnit': {'limit': 20},
}


def load_state():
    if STATE.exists():
        return json.loads(STATE.read_text())
    return {'schema': 'rotazfm-rate-limit-v1', 'limits': {'per_minute': 10, 'per_day': 20}, 'sources': {}}


def save_state(state):
    STATE.parent.mkdir(parents=True, exist_ok=True)
    STATE.write_text(json.dumps(state, ensure_ascii=False, indent=2) + '\n')


def allow_request(source: str) -> bool:
    state = load_state()
    now = time.time()
    entry = state['sources'].setdefault(source, {'date': TODAY, 'count': 0, 'timestamps': []})
    if entry.get('date') != TODAY:
        entry.update({'date': TODAY, 'count': 0, 'timestamps': []})
    entry['timestamps'] = [ts for ts in entry.get('timestamps', []) if now - ts < 60]
    if entry['count'] >= 20:
        save_state(state)
        print(f'[skip] {source}: limite diário 20/dia atingido; usar último valor válido', file=sys.stderr)
        return False
    if len(entry['timestamps']) >= 10:
        sleep_for = 60 - (now - entry['timestamps'][0]) + 0.1
        print(f'[throttle] {source}: aguardando {sleep_for:.1f}s por limite 10/min')
        time.sleep(sleep_for)
    time.sleep(MIN_INTERVAL)
    entry['count'] += 1
    entry['timestamps'].append(time.time())
    entry['updated_at'] = datetime.now(TZ).isoformat()
    save_state(state)
    return True


def cached(path: Path) -> bool:
    return path.exists() and path.stat().st_size > 0


def direct_bytes(url: str, source: str, timeout=30) -> bytes | None:
    if not allow_request(source):
        return None
    req = urllib.request.Request(url, headers={'User-Agent': 'RotaZFM collector/0.1 (public data)'})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            return response.read()
    except Exception as exc:
        print(f'[warn] {source} direto falhou: {exc}', file=sys.stderr)
        return None


def firecrawl_scrape(url: str, source: str) -> bytes | None:
    key = os.environ.get('FIRECRAWL_API_KEY')
    if not key:
        print(f'[warn] {source}: FIRECRAWL_API_KEY ausente; fallback fica limitado ao cache', file=sys.stderr)
        return None
    if not allow_request('firecrawl'):
        return None
    body = json.dumps({'url': url, 'formats': ['rawHtml']}).encode()
    req = urllib.request.Request('https://api.firecrawl.dev/v2/scrape', data=body, method='POST', headers={'Authorization': f'Bearer {key}', 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60) as response:
            payload = json.loads(response.read())
        raw = payload.get('data', {}).get('rawHtml') or payload.get('data', {}).get('html') or ''
        return raw.encode() if raw else None
    except Exception as exc:
        print(f'[warn] Firecrawl falhou para {url}: {exc}', file=sys.stderr)
        return None


def collect_artesp() -> None:
    target = RAW / 'artesp' / 'contagem_dia_2026.csv.gz'
    meta_path = RAW / 'artesp' / 'contagem_dia_2026.meta.json'
    collected_on = None
    if meta_path.exists():
        try:
            collected_on = json.loads(meta_path.read_text()).get('collected_on')
        except Exception:
            collected_on = None
    if cached(target) and collected_on == TODAY:
        print('[cache] ARTESP contagem diária do dia reutilizada')
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    # Descoberta via API CKAN evita hardcode de recurso que pode mudar de ID.
    package_url = 'https://dadosabertos.artesp.sp.gov.br/api/3/action/package_show?id=volume-de-trafego'
    meta = direct_bytes(package_url, 'artesp')
    resource_url = None
    if meta:
        try:
            resources = json.loads(meta)['result']['resources']
            csvs = [r for r in resources if '2026' in (r.get('name') or '') and (r.get('format') or '').lower() in {'csv', 'csv.gz'}]
            resource_url = (csvs or resources)[0].get('url')
        except Exception:
            resource_url = None
    if not resource_url:
        print('[warn] ARTESP sem URL de recurso; nenhum dado sintético criado', file=sys.stderr)
        return
    data = direct_bytes(resource_url, 'artesp', timeout=90)
    if data:
        target.write_bytes(gzip.compress(data))
        meta_path.write_text(json.dumps({'collected_on': TODAY, 'source_url': resource_url}, ensure_ascii=False, indent=2) + '\n')
        print('[ok] ARTESP cacheado')


def collect_ana() -> None:
    out = RAW / 'ana'
    meta_path = out / 'ana-boletim-latest.meta.json'
    collected_on = None
    if meta_path.exists():
        try:
            collected_on = json.loads(meta_path.read_text()).get('collected_on')
        except Exception:
            collected_on = None
    boletim_date = None
    if meta_path.exists():
        try:
            boletim_date = json.loads(meta_path.read_text()).get('boletim_date')
        except Exception:
            boletim_date = None
    if cached(out / 'ana-boletim-latest.json') and collected_on == TODAY and boletim_date == TODAY:
        print('[cache] boletim ANA do próprio dia reutilizado')
        return
    # extract-ana-boletim.py já implementa download/listagem gov.br e grava o boletim real;
    # aqui apenas respeitamos cache/rate limit antes de delegar a extração existente.
    if not allow_request('ana'):
        return
    subprocess.run([
        sys.executable,
        str(ROOT / 'scripts' / 'extract-ana-boletim.py'),
        '--output', str(out / 'ana-boletim-latest.json'),
        '--fixture', str(ROOT / 'data' / 'fixtures' / 'real' / 'river_level.fixture.json'),
    ], check=False, cwd=ROOT)
    boletim_date = None
    output_path = out / 'ana-boletim-latest.json'
    if output_path.exists():
        try:
            boletim_date = json.loads(output_path.read_text()).get('data_boletim')
        except Exception:
            boletim_date = None
    meta_path.write_text(json.dumps({'collected_on': TODAY, 'boletim_date': boletim_date}, ensure_ascii=False, indent=2) + '\n')


INMET_GEOCODES = {
    1302603: ('Manaus', 'AM', 'rota-1-br-319', 'r1-s1-balsa-inicial'),
    1301704: ('Humaitá', 'AM', 'rota-1-br-319', 'r1-s2-floresta-br319'),
    1100205: ('Porto Velho', 'RO', 'rota-1-br-319', 'r1-s3-rondonia-br364'),
    5107602: ('Rondonópolis', 'MT', 'rota-1-br-319', 'r1-s4-mato-grosso-br364'),
    5218805: ('Rio Verde', 'GO', 'rota-1-br-319', 'r1-s5-goias-br364'),
    3170206: ('Uberlândia', 'MG', 'rota-1-br-319', 'r1-s6-minas-br365-br050'),
    3543402: ('Ribeirão Preto', 'SP', 'rota-1-br-319', 'r1-s7-sao-paulo-sp330'),
    3509502: ('Campinas', 'SP', 'rota-1-br-319', 'r1-s7-sao-paulo-sp330'),
    1301902: ('Itacoatiara', 'AM', 'rota-2-fluvial-brasilia', 'r2-s1-fluvial-amazonas'),
    1501402: ('Belém', 'PA', 'rota-2-fluvial-brasilia', 'r2-s2-para-br316-br010'),
    2105302: ('Imperatriz', 'MA', 'rota-2-fluvial-brasilia', 'r2-s3-maranhao-br010'),
    1702109: ('Araguaína', 'TO', 'rota-2-fluvial-brasilia', 'r2-s4-tocantins-br153'),
    5208707: ('Goiânia', 'GO', 'rota-2-fluvial-brasilia', 'r2-s5-goias-br153'),
    3170107: ('Uberaba', 'MG', 'rota-2-fluvial-brasilia', 'r2-s6-minas-br153-br050'),
}


def strip_inmet_icons(node):
    if isinstance(node, dict):
        return {k: strip_inmet_icons(v) for k, v in node.items() if 'icone' not in k.lower()}
    if isinstance(node, list):
        return [strip_inmet_icons(item) for item in node]
    return node


def firecrawl_scrape_json(url: str):
    """Scrape de endpoint JSON via Firecrawl; retorna (payload_json, metadata) ou (None, None)."""
    key = os.environ.get('FIRECRAWL_API_KEY')
    if not key:
        print('[warn] FIRECRAWL_API_KEY ausente; fallback fica limitado ao cache/último válido', file=sys.stderr)
        return None, None
    if not allow_request('firecrawl'):
        return None, None
    body = json.dumps({'url': url, 'formats': ['markdown'], 'timeout': 30000, 'maxAge': 0}).encode()
    req = urllib.request.Request('https://api.firecrawl.dev/v2/scrape', data=body, method='POST', headers={'Authorization': f'Bearer {key}', 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=90) as response:
            payload = json.loads(response.read())
    except Exception as exc:
        print(f'[warn] Firecrawl falhou para {url}: {exc}', file=sys.stderr)
        return None, None
    data = payload.get('data') or {}
    markdown = data.get('markdown') or ''
    text = markdown.strip()
    if text.startswith('```'):
        text = text.split('\n', 1)[-1]
        if text.rstrip().endswith('```'):
            text = text.rstrip()[:-3]
    try:
        parsed = json.loads(text)
    except Exception as exc:
        print(f'[warn] payload Firecrawl não é JSON parseável para {url}: {exc}', file=sys.stderr)
        return None, None
    return parsed, data.get('metadata') or {}


def collect_inmet() -> None:
    # INMET direto ficou inalcançável na matriz; a política exige Firecrawl primeiro.
    # Payloads do próprio dia são sempre reutilizados antes de qualquer scrape.
    out_dir = RAW / 'inmet'
    out_dir.mkdir(parents=True, exist_ok=True)
    entries = []
    collected_any = False
    for geocode, (municipality, uf, route_id, segment_id) in sorted(INMET_GEOCODES.items()):
        path = out_dir / f'{geocode}.json'
        existing = None
        if path.exists():
            try:
                existing = json.loads(path.read_text())
            except Exception:
                existing = None
        fresh_today = bool(existing) and str(existing.get('collected_at', '')).startswith(TODAY)
        if fresh_today:
            entries.append({'geocode': geocode, 'municipality': municipality, 'status': 'cache', 'days': len(next(iter((existing.get('payload') or {'x': {}}).values()), {}))})
            continue
        url = f'https://apiprevmet3.inmet.gov.br/previsao/{geocode}'
        parsed, metadata = firecrawl_scrape_json(url)
        inner = (parsed or {}).get(str(geocode))
        if not isinstance(inner, dict) or not inner:
            parsed = None
        if not parsed:
            status = 'fallback_cache' if existing else 'indisponivel'
            entries.append({'geocode': geocode, 'municipality': municipality, 'status': status, 'days': 0})
            print(f'[warn] INMET {geocode} sem scrape; mantendo último valor válido' if existing else f'[warn] INMET {geocode} indisponível', file=sys.stderr)
            continue
        days = len(next(iter(parsed.values()), {}))
        record = {
            'municipality': municipality,
            'uf': uf,
            'geocode': str(geocode),
            'route_id': route_id,
            'segment_id': segment_id,
            'source_url': url,
            'payload': strip_inmet_icons(parsed),
            'metadata': metadata,
            'collected_at': datetime.now(TZ).isoformat(),
        }
        path.write_text(json.dumps(record, ensure_ascii=False) + '\n')
        entries.append({'geocode': geocode, 'municipality': municipality, 'status': 'ok', 'days': days})
        collected_any = True
        print(f'[ok] INMET {municipality} ({geocode}) coletado via Firecrawl')
    if collected_any or not (out_dir / 'manifest.json').exists():
        (out_dir / 'manifest.json').write_text(json.dumps(entries, ensure_ascii=False, indent=2) + '\n')
    if not collected_any and entries and all(e['status'] == 'cache' for e in entries):
        print('[cache] INMET por geocódigo reutilizado')


def collect_rss() -> None:
    target = RAW / 'news' / f'g1-{TODAY}.xml'
    if cached(target):
        print('[cache] RSS G1 do dia reutilizado')
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    data = direct_bytes('https://g1.globo.com/rss/g1/', 'g1_rss')
    if data:
        target.write_bytes(data)
        print('[ok] RSS G1 cacheado')


def main() -> None:
    collect_ana()
    collect_inmet()
    collect_artesp()
    collect_rss()
    print('coleta concluída; rode scripts/build-real-fixtures.py')


if __name__ == '__main__':
    main()
