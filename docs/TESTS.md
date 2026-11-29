# TESTS.md — registro de testes do RotaZFM

## Suítes existentes
- `npm test --workspace @rotazfm/domain` — 28 testes do motor IAV (status, blockers, freshness, vigência, conflitos, pesos, ETA implícito via snapshot).
- `npm test --workspace @rotazfm/ingestion` — 27 testes de ingestão real (INMET, ANA, ARTESP, PBTC, precedência baseline, simulação 12k–25k, paridade Cuiabá→SP).
- `npm test --workspace @rotazfm/contracts` — 8 testes de contrato de entrada.
- `node scripts/run-scenarios.mjs` — runner C01–C20 end-to-end (API + MCP + dashboard) com fixtures cacheados; 20/20 na malha Santarém/BR-163.

## Adicionados nesta correção integral (29/11/2026)
- ingestion: simulação PBTC 12k/14k/20k/25k kg × janelas sazonais (17t nov–mai, 23t jun–out) — bloqueio/liberação por data.
- ingestion: paridade do trecho Cuiabá→SP — mesmos fatos nas duas rotas para os 3 segmentos compartilhados.
- ingestion: baseline federal cobre todo trecho rodoviário sem portaria; precedência específica > baseline > NAO_AVALIAVEL.
- domain: quantidade de segmentos por rota passa a vir do catálogo (malha 6+5 trechos).

## Cobertura manual/E2E validada em produção
- Login por token, consulta 29/11/2026 com 50.000 kg, bloqueio PBTC 17t na BR-319, baseline federal 57t nos demais, mapa GeoJSON Santarém/BR-163.
