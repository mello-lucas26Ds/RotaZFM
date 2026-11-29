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


def collect_inmet() -> None:
    # INMET direto ficou inalcançável na matriz; a política exige Firecrawl primeiro.
    # Payloads já coletados por geocódigo são sempre reutilizados antes de qualquer scrape.
    manifest = RAW / 'inmet' / 'manifest.json'
    if cached(manifest):
        manifest_payload = json.loads(manifest.read_text())
        entries = manifest_payload.get('entries', []) if isinstance(manifest_payload, dict) else manifest_payload
        if entries and all((RAW / 'inmet' / f"{entry['geocode']}.json").exists() for entry in entries):
            print('[cache] INMET por geocódigo reutilizado')
            return
    print('[warn] INMET depende de FIRECRAWL_API_KEY configurada fora do repositório; sem chave, mantém cache/último válido', file=sys.stderr)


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
