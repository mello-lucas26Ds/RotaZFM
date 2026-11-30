# RotaZFM (OS BOITATÁ) — Deterministic Logistics Viability Intelligence

Decision support for freight leaving the Manaus Industrial Pole (PIM/ZFM): for a shipping date, cargo type and weight, RotaZFM answers **whether each Manaus→São Paulo corridor can physically and legally operate** — viability, not cost — with an auditable, deterministic score per segment. No invented data: what cannot be evidenced is explicitly `NAO_AVALIAVEL`.

## 2. Badges

![Node](https://img.shields.io/badge/node-%3E%3D20-339933) ![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6) ![Next.js](https://img.shields.io/badge/Next.js-15-000000) ![Python](https://img.shields.io/badge/Python-3.10+-3776AB) ![License](https://img.shields.io/badge/license-MIT-green) ![Vercel](https://img.shields.io/badge/deploy-Vercel-000000)

## 3. Demonstration & Live App

<video src="docs/assets/poc.mp4" controls width="100%"></video>

*20s PoC: edit weight without recalculating → Consultar → green/red decision cards with percentiles, river level, ETA tooltip, operational map.*

- **Live dashboard:** https://rotazfm-dashboard.vercel.app
- Views: command center, route comparison, operational map, news radar, sources.

## Demo access

Live dashboard: https://rotazfm-dashboard.vercel.app

Demo key (read-only, rate-limited): `sk_tester_osboitata2911`

Paste it in the dashboard token field to explore the two corridors.
This is a public demo credential for evaluation — it can be revoked at any time. It only grants read/consultation access; there are no write, admin or ingestion endpoints exposed.

## 4. Problem & Scope

**In scope:** viability comparison of two corridors for a given date/cargo — IAV score per segment across five dimensions (river level, rain, traffic, road quality, weight restrictions), hard blockers (e.g. seasonal PBTC on BR-319), ETA estimate per leg, auditable evidence with source, date and vigência.

**Out of scope:** freight pricing/costing, carrier booking, traffic prediction, and any score invented without public evidence.

## 5. Architecture

```mermaid
flowchart LR
  A[Public sources<br/>INMET · ANA · ARTESP · DNIT · CONTRAN · G1] --> B[Collectors<br/>Python scripts + Firecrawl fallback]
  B --> C[data/raw_payloads<br/>immutable cached payloads]
  C --> D[data/fixtures/real<br/>normalized facts with dates]
  D --> E[Engine<br/>packages/domain — deterministic IAV]
  E --> F[API<br/>/api/v1/viabilidade]
  F --> G[Dashboard<br/>Next.js command center]
  E --> H[MCP server<br/>AI agents]
```

## 6. Technology Stack

| Layer | Tech |
|---|---|
| Engine/contracts | Node 20+, TypeScript, zero runtime deps in domain |
| Dashboard | Next.js 15, React 19, Tailwind, MapLibre/deck.gl |
| Ingestion | Python 3.10+, PyMuPDF, Firecrawl fallback |
| Deploy | Vercel (dashboard + serverless API), GitHub Actions daily refresh |
| Testing | node:test, C01–C20 scenario runner |

## 7. Environment Variables

See `.env.example`. All secrets are environment variables — never committed: `DASHBOARD_AUTH_TOKEN`, `IAV_MCP_API_KEYS`, `FIRECRAWL_API_KEY` (optional fallback scraping). Placeholders only in the example file.

## 8. Installation & Local Execution

```bash
npm install
python3 scripts/collect-real-sources.py   # cached-payload aware, rate-limited
python3 scripts/build-real-fixtures.py    # rebuilds normalized facts
npm test                                  # domain + ingestion + contracts
node scripts/run-scenarios.mjs            # C01–C20 end-to-end
npm run build --workspace @rotazfm/dashboard
```

## 9. API & Payload Example

`POST /api/v1/viabilidade` with `{"origem":"MANAUS","destino":"SAO_PAULO","data_embarque":"2026-11-29","carga":{"tipo":"SECA","peso_bruto_total_kg":50000,"quantidade_caminhoes":1}}` returns per route: status, IAV (or partial), per-segment dimensions with scored facts, hard blockers (e.g. `RESTRICAO_PESO` on BR-319 when cargo exceeds the seasonal 17 t limit), ETA per leg and per route, plus evidences with source URL, published/collected dates and vigência.

## 10. Testing & Quality

- [docs/TESTS.md](docs/TESTS.md) — suites, the PBTC simulation matrix (10k–30k kg × seasonal windows) and parity guarantees.
- [docs/COVERAGE_AUDIT.md](docs/COVERAGE_AUDIT.md) — dimension×segment coverage matrix and status of the 12 sources.
- PBTC precedence tested: specific portaria > federal baseline (CONTRAN 882/2021) > NAO_AVALIAVEL.

## 11. Deployment & Operation

- Production deploys automatically from `main` on Vercel.
- A daily GitHub Actions workflow (07:00 Manaus) re-collects public data, rebuilds fixtures and commits to `main` — triggering redeploy with fresh facts.
- Rate limits: max 10 req/min and 20 req/day per external source/Firecrawl; everything cached in `data/raw_payloads`.

## 12. Security & Governance

- Bearer authentication with timing-safe comparison (SHA-256 fingerprint + `timingSafeEqual`); authentication fail-open is disabled in production (503 when unconfigured).
- Secrets only via environment variables; `.env` never committed (`.gitignore` + gitleaks scan of full history).
- Data is 100% public (ANA, INMET, DNIT, RSS news) — no PII collected, stored or displayed, aligned with LGPD.
- Rate limits: 60 req/min per key/IP on dashboard API routes, 10 req/min and 20 req/day per external source (ANA, INMET, DNIT, Firecrawl), 60 req/min per MCP key.
- Security headers enforced on every response (nosniff, DENY frame, strict referrer, permissions policy, HSTS).
- Server-side input validation: weight (integer, bounded range), shipping date (ISO format), cargo type (whitelist) — off-contract values rejected with 400.
- The public demo key is read-only and revocable at any time.
- `NAO_AVALIAVEL` is a first-class honest answer — missing, stale or conflicting mandatory evidence is never replaced by invented values.
- Token rotation: edit the Vercel env vars and **redeploy** — without redeploy the previous token stays live.

## 13. Technical Decisions & Trade-offs

See [docs/DECISIONS.md](docs/DECISIONS.md) — DEC-030/031/032 cover the layered PBTC model, the Santarém/BR-163 mesh, ETA methodology and the weekday-only river bulletin rule.

## 14. Routes

- **Route 1 (~3,930 km):** Manaus→Careiro (Ceasa ferry) → BR-319 Careiro→Porto Velho (unpaved_km configurable ~200–300 km) → BR-364 Porto Velho→Cuiabá → shared tail to São Paulo.
- **Route 2 (~3,970 km):** Manaus→Santarém ferry (~740 km) → BR-163 Santarém→Cuiabá (100% paved) → **same shared Cuiabá→SP tail, computed identically on both routes** (BR-364/BR-163 → MS-306/BR-158 → SP-320/SP-310/SP-348).
- Note: Route 2 was re-meshed from the coastal corridor to Santarém/BR-163 — there is no Belém leg anymore.

## 15. Contribution

Issues and PRs welcome. Run the full test matrix before submitting; keep the no-invented-data rule absolute.
