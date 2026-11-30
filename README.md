# RotaZFM (OS BOITATÁ)

**Hack Brasil 2026, Logística track.** A freight manager in Manaus needs to know today whether the cargo can physically and legally move. RotaZFM answers that question in seconds from public government data.

![Node](https://img.shields.io/badge/node-%3E%3D20-339933) ![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6) ![Next.js](https://img.shields.io/badge/Next.js-15-000000) ![Python](https://img.shields.io/badge/Python-3.10+-3778AB) ![License](https://img.shields.io/badge/license-Apache%202.0-blue) ![Vercel](https://img.shields.io/badge/deploy-Vercel-000000)

## The problem, as it happens

A logistics manager at the Manaus Industrial Pole has a truck loading tomorrow morning. Two corridors reach São Paulo: the BR-319 road through the forest, or the barge down the Amazon to Santarém followed by the paved BR-163. Picking wrong costs days of stranded cargo and broken contracts.

The answer depends on facts that exist but are scattered: the river level bulletin published on weekdays by ANA, rain forecasts from INMET, weight restriction decrees buried in federal gazettes, road condition reports from DNIT. No single page puts them together. Checking everything by hand takes hours, and by the time the picture is clear the decision window has closed.

RotaZFM collects those public sources continuously, normalizes them into dated evidence, and scores both corridors deterministically. The manager types date, cargo type and weight, clicks once, and sees which corridor works, which one is blocked, and exactly why, with the source and date of every fact behind the answer.

## What is IAV

IAV (Índice de Antecipação de Viabilidade) is a deterministic index from 0 to 100 that anticipates whether a route will work on the shipping date, before the truck leaves. It is not a prediction and not a probability. It is a weighted reading of today's evidence.

| Dimension | Weight | Question it answers | Primary source | Fallback |
|---|---|---|---|---|
| River level | 30% | Can the barges and ferries float and dock? | ANA daily bulletin (PDF) | Last valid bulletin, with visible freshness caveat |
| Rain | 25% | Will unpaved stretches turn to mud? | INMET forecast API | Cached payload of the day |
| Traffic | 20% | How congested are the shared corridors? | DNIT traffic counts | Historical series, declared as reference |
| Road quality | 15% | Is the pavement passable? | DNIT condition reports | Static reference, flagged as such |
| Weight restriction | 10% | Is this gross weight legal here, on this date? | CONTRAN 882/2021 + DNIT portarias | Federal baseline 57t ceiling |

```
IAV = 0.30 × nivel + 0.25 × chuva + 0.20 × trafego + 0.15 × qualidade + 0.10 × restricao
```

Hard cutoff rule: when the cargo weight exceeds the legal limit of a segment (for example the seasonal 17t window on BR-319), that route becomes unviable regardless of the IAV score. Weight law is not a weighted average.

Honesty contract, stated once and enforced everywhere: the weights are a product decision, not calibrated statistics; the score is not a calibrated probability; evidence that is missing, stale or conflicting becomes `NAO_AVALIAVEL`, never an invented number.

## Demonstration

<video src="docs/assets/poc.mp4" controls width="100%"></video>

*25s proof on production: editing the weight recalculates nothing, only Consultar runs the engine; cards show indication percentiles, the river caveat shows the real bulletin date, and the map highlights only the recommended corridor.*

Live dashboard: https://rotazfm-dashboard.vercel.app

Demo key (read-only, rate-limited): `sk_tester_osboitata2911`

Paste it in the dashboard token field to explore both corridors. It is a public demo credential for evaluation, revocable at any time.

## What it does / does not do

| Does | Does not do |
|---|---|
| Scores physical and regulatory conditions of both corridors per date and cargo | Availability of trucks, drivers or fuel |
| Shows every evidence with source, date and vigência | Strike or protest prediction |
| Compares corridors and explains blockers down to the segment | Real freight cost or price negotiation |
| Refuses to invent: missing data is declared `NAO_AVALIAVEL` | Calibrated probability of delays |

## How it works

```mermaid
flowchart LR
  A[Public sources<br/>INMET · ANA · ARTESP · DNIT · CONTRAN · G1] --> B[Collectors<br/>Python scripts + Firecrawl fallback]
  B --> C[data/raw_payloads<br/>immutable cached payloads]
  C --> D[data/fixtures/real<br/>normalized facts with dates]
  D --> E[Engine<br/>packages/domain: deterministic IAV]
  E --> F[API<br/>/api/v1/viabilidade]
  F --> G[Dashboard<br/>Next.js command center]
  E --> H[MCP server<br/>AI agents]
```

Raw payloads are stored immutable before any normalization, so every number in the answer can be traced back to the exact bytes that produced it.

## Quick start

Prerequisites: Node 20+, Python 3.10+.

```bash
npm install
python3 scripts/collect-real-sources.py   # cached-payload aware, rate-limited
python3 scripts/build-real-fixtures.py    # rebuilds normalized facts
npm test                                  # domain + ingestion + contracts
node scripts/run-scenarios.mjs            # C01-C20 end-to-end
npm run build --workspace @rotazfm/dashboard
```

Success criterion: you should see the IAV of both routes printed with the five dimensions and their sources.

## MCP usage

AI agents consume the same engine through a Model Context Protocol server, already live on Cloudflare:

```
POST https://rotazfm-mcp.rotazfm.workers.dev/mcp
Authorization: Bearer sk_tester_osboitata2911
```

The public server is a thin Cloudflare Worker proxy: it authenticates, rate limits and forwards `tools/call consultar_viabilidade` to the engine API on Vercel, returning the snapshot untouched. The engine itself is never duplicated, so agents, dashboard and API always read the same answer. For local development the identical contract is served at `POST http://localhost:3002/mcp` (`npm run dev --workspace @rotazfm/mcp`).

Authentication: `Authorization: Bearer <key>` against keys configured in `IAV_MCP_API_KEYS`. The demo key `sk_tester_osboitata2911` is accepted with its own rate limit.

Tool: `consultar_viabilidade`

| Parameter | Type | Constraints |
|---|---|---|
| origem | string | required, non-empty (MANAUS) |
| destino | string | required, non-empty (SAO_PAULO) |
| data_embarque | string | ISO date, today to today+4 days |
| carga.tipo | string | SECA or CONTEINERIZADA |
| carga.peso_bruto_total_kg | integer | 1 to 60000 |
| carga.quantidade_caminhoes | integer | optional, minimum 1 |

Example request (illustrative):

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "consultar_viabilidade",
    "arguments": {
      "origem": "MANAUS",
      "destino": "SAO_PAULO",
      "data_embarque": "2026-12-01",
      "carga": { "tipo": "SECA", "peso_bruto_total_kg": 25000 }
    }
  }
}
```

Example response, abbreviated (illustrative):

```json
{
  "rule_version": "iav-mvp-2026-11-23-r2",
  "routes": [
    {
      "route_id": "rota-1-br-319",
      "status": "NAO_VIAVEL",
      "indicationPercentile": 11,
      "segments": [
        {
          "segment_id": "r1-s2-floresta-br319",
          "blockers": ["PESO_BRUTO_TOTAL_EXCEDE_PBTC"],
          "dimensions": { "restricao": { "pbtc_kg": 17000 } }
        }
      ]
    }
  ]
}
```

| Status | Cause |
|---|---|
| 400 | payload off contract: weight out of range, malformed date, unknown cargo type |
| 401 | missing or invalid bearer key |
| 404 | origin/destination pair has no route in the catalog |
| 429 | more than 60 requests per minute on the same key |
| 503 | server misconfigured without keys, or decision input unavailable |

Claude Desktop config:

```json
{
  "mcpServers": {
    "rotazfm": {
      "url": "https://rotazfm-mcp.rotazfm.workers.dev/mcp",
      "headers": { "Authorization": "Bearer sk_tester_osboitata2911" }
    }
  }
}
```

Cursor config (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "rotazfm": {
      "url": "https://rotazfm-mcp.rotazfm.workers.dev/mcp",
      "headers": { "Authorization": "Bearer sk_tester_osboitata2911" }
    }
  }
}
```

## Data sources

| Source | Base URL | Method | Frequency | Honesty note |
|---|---|---|---|---|
| ANA river bulletin | gov.br/ana | PDF extraction (PyMuPDF) | Weekdays only | Live; weekend queries fall back to the last valid bulletin with a visible caveat |
| INMET forecasts | apitempo.inmet.gov.br | API + Firecrawl scraping | Daily at 07:00 Manaus | Live; cache of the day when rate limited |
| DNIT portarias | gov.br/dnit | Document research + manual curation | Static, dated | Confirmed decrees with vigência; what is not found stays documented as not found |
| DNIT traffic counts | dadosabertos DNIT | CSV series | Reference | Historical, declared as reference, never presented as live counting |
| CONTRAN 882/2021 | Federal legislation | Extracted table | Static | Federal PBTC baseline, legal ceiling 57t without special permit |
| G1 / RSS news | RSS feeds | Feed parsing | Continuous | Context only, never a blocker, strict same-day filter |

## Assumptions and limitations

River level is a daily bulletin, not continuous measurement; weekend and holiday queries use the last published bulletin and say so. Traffic is a historical series, not live counting. Road quality is static reference data. IAV weights are fixed product decisions without statistical calibration. Cost figures are rough estimates. The engine does not consider vehicle availability, driver schedules or customs processing. These limits are deliberate: every one of them is visible in the output instead of hidden in a confident number.

## Testing

```bash
npm test                      # all unit and integration suites
node scripts/run-scenarios.mjs # C01-C20 scenario runner
```

Coverage: the domain suite proves the engine math and the NAO_AVALIAVEL rules; the ingestion suite proves the PBTC matrix (10k to 30k kg across both seasonal windows, including exact-limit cases), the river fallback for weekends and future dates, and traffic day-closing independence from the system clock; the dashboard suite proves the Consultar lock, percentile display and same-day news filter. C01-C20 is the end-to-end contract, currently 20/20. Details in [docs/TESTS.md](docs/TESTS.md) and coverage matrix in [docs/COVERAGE_AUDIT.md](docs/COVERAGE_AUDIT.md).

## Repository structure

```
apps/
  api/         REST service wrapping the engine
  mcp/         Model Context Protocol server for AI agents
  dashboard/   Next.js operator interface
packages/
  contracts/   Input validation schemas (IavQuery)
  domain/      Deterministic IAV engine, zero runtime deps
  ingestion/   Fact builders from raw payloads
scripts/       Python collectors and PDF extraction
data/
  raw_payloads/  Immutable cached source bytes
  fixtures/real/ Normalized dated facts
  routes/        Corridor catalog (BR-319, Santarém/BR-163)
tests/         C01-C20 scenarios
docs/          PRD, SPEC, decisions, coverage audit, runbook
```

## Architecture decisions

The engine is deterministic arithmetic with zero LLM involvement, so the same input always produces the same answer and every step is auditable. Cost estimation is kept separate from viability. Routes are a fixed curated catalog instead of graph search, because the decision problem is comparing two known corridors, not finding paths. Raw payloads are persisted before normalization so evidence never depends on a source staying online. Full record in [docs/DECISIONS.md](docs/DECISIONS.md).

## Routes

Route 1, roughly 3,930 km: Manaus to Careiro by ferry, BR-319 through the forest to Porto Velho (unpaved stretches configurable at 200 to 300 km, seasonal weight window 17t/23t under Portaria 5.455/2022), BR-364 to Cuiabá, then the shared tail to São Paulo.

Route 2, roughly 3,970 km: Manaus to Santarém by barge (about 740 km on the Amazon), BR-163 fully paved to Cuiabá, then the same shared Cuiabá to São Paulo tail, computed identically on both routes so the comparison stays honest.

There is no coastal leg: Route 2 was re-meshed from an earlier Belém draft to the Santarém/BR-163 corridor, which is the alternative operators actually use.

## Security and governance

Bearer authentication with timing-safe comparison (SHA-256 fingerprint plus timingSafeEqual); authentication fail-open is disabled in production. Secrets exist only as environment variables; the full git history is scanned with gitleaks and is clean. Data is 100% public government data with no personal information, aligned with LGPD. Rate limits: 60 req/min per key on API and MCP, 10 req/min and 20 req/day per external source. Security headers enforced on every response. The demo key is read-only and revocable. Rotation procedure documented in [docs/RUNBOOK.md](docs/RUNBOOK.md).

## Tools and credits

Firecrawl for resilient scraping fallback of public pages. Vercel for hosting and serverless deployment. GitHub Actions for the daily automated refresh. MapLibre and deck.gl for the operational map. ANA, INMET, DNIT, CONTRAN and ARTESP for keeping public data public. Reference repositories consulted during design are marked as reference in docs.

## Roadmap

Weight calibration against historical outcomes once real operations data exists. Real freight quotations as a separate cost module. More ANTAQ sources for river logistics. Additional corridors beyond Manaus to São Paulo.

## License and contact

Apache License 2.0, see [LICENSE](LICENSE). Built by Lucas Melo for Hack Brasil 2026. Issues and pull requests welcome; keep the no-invented-data rule absolute.
